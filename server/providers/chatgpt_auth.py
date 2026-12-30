"""Sign in with ChatGPT, following OpenAI's flow for open source, locally run apps.

https://developers.openai.com/siwc/token-sharing-open-source

The app registers as itself, never as Codex. Tokens stay in one owner-only file on this
computer and are never sent to the web page.
"""

import base64
import hashlib
import json
import os
import secrets
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any, Dict, Optional
from urllib.parse import parse_qs, urlencode, urlsplit

import requests

from .base import ProviderError, error_body, read_json, redact, send

APP_NAME = "My Learning Hub"
ISSUER = "https://auth.openai.com"
AUTHORIZE_URL = f"{ISSUER}/api/accounts/authorize"
TOKEN_URL = f"{ISSUER}/api/accounts/oauth/token"
DISCOVERY_URL = f"{ISSUER}/.well-known/openid-configuration"
RESOURCE = "https://api.openai.com/v1"
PLAN_SCOPE = "chatgpt.tokens.use.direct"
SCOPES = f"openid profile email offline_access resource.invoke {PLAN_SCOPE}"
FIRST_TIME_CLIENT = "dynamic_agent_client"
LOGIN_SECONDS = 600
# A refresh token that can never work again. Anything else may be temporary, so tokens are kept.
DEAD_REFRESH = {"invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired",
                "refresh_token_invalidated", "refresh_token_reused"}

_refresh_lock = threading.RLock()


# --- storage --------------------------------------------------------------

class TokenStore:
    def __init__(self, path: str):
        self.path = path

    def read(self) -> Dict[str, Any]:
        try:
            with open(self.path, encoding="utf-8") as handle:
                return json.load(handle)
        except (OSError, ValueError):
            return {}

    def write(self, data: Dict[str, Any]) -> None:
        folder = os.path.dirname(self.path)
        os.makedirs(folder, mode=0o700, exist_ok=True)
        fd, temp = tempfile.mkstemp(dir=folder, prefix=".tmp-")  # mkstemp is owner-only
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                json.dump(data, handle)
            os.replace(temp, self.path)
        except BaseException:
            if os.path.exists(temp):
                os.remove(temp)
            raise

    def host_id(self) -> str:
        data = self.read()
        if not data.get("ext_agent_host_id"):
            data["ext_agent_host_id"] = f"urn:uuid:{uuid.uuid4()}"
            self.write(data)
        return data["ext_agent_host_id"]


_store: Optional[TokenStore] = None


def configure(folder: str) -> None:
    global _store
    _store = TokenStore(os.path.join(folder, "chatgpt.json"))


def store() -> TokenStore:
    if _store is None:
        raise RuntimeError("chatgpt_auth.configure() has not been called")
    return _store


# --- identity -------------------------------------------------------------

def verify_id_token(token: str, client_id: str, nonce: str) -> Dict[str, Any]:
    try:
        import jwt
    except ImportError as exc:
        raise ProviderError("missing_library", "A library needed for ChatGPT sign-in is not installed yet.",
                            "Run: pip install -r requirements.txt, then restart the app.") from exc
    keys_url = _discovery()["jwks_uri"]
    if urlsplit(keys_url).scheme != "https" or not (urlsplit(keys_url).hostname or "").endswith("openai.com"):
        raise ProviderError("bad_identity", "ChatGPT sign-in could not be verified.", "Try again later.")
    keys = read_json(send("GET", keys_url, "OpenAI", timeout=(5, 15)), "OpenAI")
    try:
        kid = jwt.get_unverified_header(token).get("kid")
        key = next(k for k in jwt.PyJWKSet.from_dict(keys).keys if k.key_id == kid)
        claims = jwt.decode(token, key.key, algorithms=["RS256", "ES256"], audience=client_id, issuer=ISSUER,
                            leeway=30, options={"require": ["exp", "iat", "sub", "iss", "aud"]})
    except (jwt.PyJWTError, StopIteration) as exc:
        raise ProviderError("bad_identity", "ChatGPT sign-in could not be verified.", "Sign in again.",
                            type(exc).__name__) from exc
    if not nonce or not secrets.compare_digest(str(claims.get("nonce") or ""), nonce):
        raise ProviderError("bad_identity", "ChatGPT sign-in could not be verified.", "Sign in again.", "nonce")
    return claims


def _discovery() -> Dict[str, Any]:
    return read_json(send("GET", DISCOVERY_URL, "OpenAI", timeout=(5, 15)), "OpenAI")


# --- sign in ----------------------------------------------------------------

class LoginAttempt:
    def __init__(self) -> None:
        self.state = secrets.token_urlsafe(32)
        self.nonce = secrets.token_urlsafe(32)
        self.verifier = secrets.token_urlsafe(64)
        self.started = time.monotonic()
        self.status = "waiting"  # waiting | done | failed | cancelled
        self.error: Optional[ProviderError] = None
        saved = store().read()
        self.client_id = saved.get("client_id") or ""
        self.subject = saved.get("subject") or ""
        self.id_token_hint = saved.get("id_token") or ""
        self.server = HTTPServer(("127.0.0.1", 0), self._handler())
        self.server.timeout = 1
        self.redirect_uri = f"http://127.0.0.1:{self.server.server_port}/auth/callback"
        self.auth_url = self._auth_url()

    def _auth_url(self) -> str:
        challenge = base64.urlsafe_b64encode(hashlib.sha256(self.verifier.encode()).digest()).rstrip(b"=").decode()
        params = {
            "client_id": self.client_id or FIRST_TIME_CLIENT,
            "ext_agent_host_id": store().host_id(),
            "response_type": "code",
            "redirect_uri": self.redirect_uri,
            "scope": SCOPES,
            "resource": RESOURCE,
            "state": self.state,
            "nonce": self.nonce,
            "code_challenge_method": "S256",
            "code_challenge": challenge,
        }
        if not self.client_id:
            params["agent_name_hint"] = APP_NAME
        elif self.id_token_hint:
            params["id_token_hint"] = self.id_token_hint
        return f"{AUTHORIZE_URL}?{urlencode(params)}"

    def _handler(self):
        attempt = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                parts = urlsplit(self.path)
                if parts.path != "/auth/callback" or attempt.status != "waiting":
                    self.send_error(404)
                    return
                query = {k: v[0] for k, v in parse_qs(parts.query).items()}
                if not secrets.compare_digest(query.get("state", ""), attempt.state):
                    self.send_error(400, "This sign-in link is not the one the app is waiting for.")
                    return
                try:
                    attempt.finish(query)
                    title, text = "You are signed in", "You can close this tab and go back to My Learning Hub."
                except ProviderError as exc:
                    attempt.fail(exc)
                    title, text = exc.message, "Go back to My Learning Hub to try again."
                except Exception as exc:  # The page must always say something.
                    attempt.fail(ProviderError("unknown", "Sign-in did not finish.", "Try again.", type(exc).__name__))
                    title, text = "Sign-in did not finish", "Go back to My Learning Hub to try again."
                body = (
                    "<!doctype html><html lang=en><meta charset=utf-8><title>My Learning Hub</title>"
                    "<style>body{font:18px/1.6 system-ui;max-width:32rem;margin:20vh auto;padding:0 1.5rem}</style>"
                    f"<h1>{title}</h1><p>{text}</p></html>"
                ).encode()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Referrer-Policy", "no-referrer")
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_args):
                """The request line holds the sign-in code, so it is never logged."""

        return Handler

    def run(self) -> None:
        try:
            while self.status == "waiting":
                if time.monotonic() - self.started > LOGIN_SECONDS:
                    self.fail(ProviderError("timeout", "Sign-in was not finished in time.", "Start again."))
                    break
                self.server.handle_request()
        finally:
            self.server.server_close()

    def fail(self, error: ProviderError) -> None:
        self.error, self.status = error, "failed"

    def finish(self, query: Dict[str, str]) -> None:
        if query.get("error"):
            if query["error"] == "access_denied":
                raise ProviderError("declined", "ChatGPT access was not allowed.",
                                    "Sign in again if you change your mind.")
            raise ProviderError("sign_in_failed", "ChatGPT sign-in failed.", "Try again.", redact(query["error"]))
        issued = query.get("client_id") or ""
        if self.client_id and issued and issued != self.client_id:
            raise ProviderError("bad_identity", "ChatGPT returned a different registration.", "Sign in again.")
        client_id = self.client_id or issued
        if not client_id or client_id == FIRST_TIME_CLIENT or not query.get("code"):
            raise ProviderError("sign_in_failed", "ChatGPT did not finish registering this app.", "Try again.")
        tokens = _token_request({
            "grant_type": "authorization_code", "client_id": client_id, "code": query["code"],
            "code_verifier": self.verifier, "redirect_uri": self.redirect_uri, "resource": RESOURCE,
        })
        claims = verify_id_token(tokens.get("id_token") or "", client_id, self.nonce)
        if self.subject and claims["sub"] != self.subject:
            raise ProviderError("different_account", "That is a different ChatGPT account from the one saved here.",
                                "Choose Use another account, then sign in again.")
        if self.status != "waiting":
            return  # Cancelled while the code was being exchanged.
        _save(tokens, client_id=client_id, subject=claims["sub"], email=claims.get("email") or "",
              name=claims.get("name") or "")
        self.status = "done"


_attempt: Optional[LoginAttempt] = None
_attempt_lock = threading.Lock()


def start_login(new_account: bool = False) -> str:
    """Begin a sign-in and return the OpenAI address to open in the browser."""
    global _attempt
    with _attempt_lock:
        if _attempt and _attempt.status == "waiting":
            _attempt.status = "cancelled"
        if new_account:
            sign_out(forget=True)
        _attempt = LoginAttempt()
        threading.Thread(target=_attempt.run, name="chatgpt-login", daemon=True).start()
        return _attempt.auth_url


def cancel_login() -> None:
    if _attempt and _attempt.status == "waiting":
        _attempt.status = "cancelled"


def login_status() -> Dict[str, Any]:
    if not _attempt:
        return {"status": "idle"}
    out: Dict[str, Any] = {"status": _attempt.status}
    if _attempt.error:
        out.update(_attempt.error.to_dict())
    return out


# --- tokens -----------------------------------------------------------------

def _token_request(form: Dict[str, str]) -> Dict[str, Any]:
    try:
        resp = requests.post(TOKEN_URL, data=form, timeout=(10, 30), allow_redirects=False)
    except requests.RequestException as exc:
        raise ProviderError("unreachable", "Could not reach OpenAI.", "Check your connection and try again.",
                            type(exc).__name__, True) from exc
    if resp.status_code != 200:
        body = error_body(resp)
        try:
            code = resp.json().get("error")
            code = code if isinstance(code, str) else body["code"]
        except ValueError:
            code = body["code"]
        if code in DEAD_REFRESH:
            raise ProviderError("expired_credentials", "Your ChatGPT sign-in has ended.",
                                "Sign in again in Settings.", redact(code))
        raise ProviderError("sign_in_failed", "OpenAI did not complete the sign-in.", "Try again in a moment.",
                            redact(f"HTTP {resp.status_code} {code}"), resp.status_code >= 500)
    return read_json(resp, "OpenAI")


def _save(tokens: Dict[str, Any], **identity: str) -> None:
    data = store().read()
    data.update(identity)
    for name in ("access_token", "refresh_token", "id_token"):
        if tokens.get(name):
            data[name] = tokens[name]
    if tokens.get("scope"):
        data["scopes"] = tokens["scope"].split()
    data["expires_at"] = time.time() + int(tokens.get("expires_in") or 3600)
    store().write(data)


def access_token() -> str:
    """A usable access token, refreshed if it is about to expire."""
    with _refresh_lock:  # Refresh tokens are single use, so refreshes must not overlap.
        data = store().read()
        if not data.get("access_token"):
            raise ProviderError("missing_credentials", "You are not signed in to ChatGPT.", "Sign in in Settings.")
        if PLAN_SCOPE not in data.get("scopes", []):
            raise ProviderError("plan_not_shared", "You are signed in, but did not allow this app to use your plan.",
                                "Sign in again and allow it, or use another assistant.")
        if data.get("expires_at", 0) - time.time() > 120:
            return data["access_token"]
        if not data.get("refresh_token"):
            raise ProviderError("expired_credentials", "Your ChatGPT sign-in has ended.", "Sign in again in Settings.")
        try:
            tokens = _token_request({"grant_type": "refresh_token", "client_id": data["client_id"],
                                     "refresh_token": data["refresh_token"], "resource": RESOURCE})
        except ProviderError as exc:
            if exc.code == "expired_credentials":
                _clear_tokens()
            raise
        _save(tokens)
        return store().read()["access_token"]


def _clear_tokens(forget: bool = False) -> None:
    data = store().read()
    if forget:
        data = {"ext_agent_host_id": data["ext_agent_host_id"]} if data.get("ext_agent_host_id") else {}
    else:
        for name in ("access_token", "refresh_token", "id_token", "expires_at", "scopes"):
            data.pop(name, None)
    store().write(data)


def sign_out(forget: bool = False) -> bool:
    """Revoke and delete the tokens. Returns whether OpenAI confirmed the revocation."""
    with _refresh_lock:
        data = store().read()
        token, confirmed = data.get("refresh_token"), True
        if token:
            confirmed = False
            for attempt in range(2):
                try:
                    url = _discovery()["revocation_endpoint"]
                    if urlsplit(url).scheme != "https" or not (urlsplit(url).hostname or "").endswith("openai.com"):
                        break
                    resp = requests.post(url, data={"token": token, "token_type_hint": "refresh_token",
                                                    "client_id": data.get("client_id", "")},
                                         timeout=(5, 15), allow_redirects=False)
                    confirmed = resp.status_code == 200
                    if confirmed or resp.status_code < 500:
                        break
                except (requests.RequestException, ProviderError, KeyError):
                    pass
                time.sleep(0.5 * (attempt + 1))
        _clear_tokens(forget)
        return confirmed


def account() -> Dict[str, Any]:
    """What the interface may know. No tokens."""
    data = store().read()
    return {
        "signed_in": bool(data.get("access_token")),
        "email": data.get("email") or "",
        "name": data.get("name") or "",
        "plan_shared": PLAN_SCOPE in data.get("scopes", []),
    }
