"""Shared types for AI providers: requests, results, errors and the adapter contract."""

import json
import re
from dataclasses import dataclass, field
from typing import Any, Dict, Iterator, List, Optional

import requests

Config = Dict[str, Any]


class ProviderError(ValueError):
    """A provider failure in plain language.

    `code` is stable and drives the interface; `detail` is the redacted technical text.
    Subclasses ValueError because every existing AI feature already reports that.
    """

    def __init__(
        self,
        code: str,
        message: str,
        hint: str = "",
        detail: str = "",
        retryable: bool = False,
        status: Optional[int] = None,
    ):
        super().__init__(f"{message} {hint}".strip())
        self.code = code
        self.message = message
        self.hint = hint
        self.detail = detail
        self.retryable = retryable
        self.status = status

    def to_dict(self) -> Dict[str, Any]:
        return {
            "code": self.code,
            "error": self.message,
            "hint": self.hint,
            "detail": self.detail,
            "retryable": self.retryable,
        }


@dataclass
class ChatRequest:
    system: str
    prompt: str
    temperature: float = 0.2
    max_tokens: int = 8192
    pdf_bytes: Optional[bytes] = None


@dataclass
class ChatResult:
    text: str = ""
    truncated: bool = False
    # What actually answered. Differs from the request for routers such as openrouter/free.
    model: str = ""


@dataclass
class ModelInfo:
    id: str
    label: str = ""
    note: str = ""
    # "computer", "network" or "cloud"
    runs_on: str = "cloud"
    free: bool = False
    loaded: Optional[bool] = None
    context: Optional[int] = None

    def to_dict(self) -> Dict[str, Any]:
        out = {"id": self.id, "label": self.label or self.id, "runs_on": self.runs_on}
        for key in ("note", "free", "loaded", "context"):
            value = getattr(self, key)
            if value not in (None, "", False) or (key == "loaded" and value is False):
                out[key] = value
        return out


@dataclass
class Check:
    """Result of checking a connection without generating any text."""

    state: str  # ready | attention | unreachable | unverified
    message: str
    hint: str = ""
    facts: List[Dict[str, str]] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {"state": self.state, "message": self.message, "hint": self.hint, "facts": self.facts}


class Adapter:
    """One way of talking to a model service. Adapters are stateless and get only their own config."""

    def complete(self, cfg: Config, req: ChatRequest) -> ChatResult:
        result = ChatResult()
        result.text = "".join(self.stream(cfg, req, result)).strip()
        return result

    def stream(self, cfg: Config, req: ChatRequest, result: ChatResult) -> Iterator[str]:
        """Yield text as it arrives, then fill in result.truncated and result.model."""
        raise NotImplementedError

    def list_models(self, cfg: Config) -> List[ModelInfo]:
        raise NotImplementedError

    def check(self, cfg: Config) -> Check:
        """Free check: is it reachable, accepted, and is the chosen model available?"""
        models = self.list_models(cfg)
        return check_model_listed(cfg, models)


def check_model_listed(cfg: Config, models: List[ModelInfo]) -> Check:
    wanted = (cfg.get("model") or "").removeprefix("models/")
    if not wanted:
        return Check("attention", "Connected. Choose a model to finish.")
    if models and wanted not in {m.id for m in models}:
        return Check(
            "attention",
            f"Connected, but {wanted} is not in the list of models you can use.",
            "Choose another model.",
        )
    return Check("ready", f"Connected. {wanted} is available.")


# --- HTTP ---------------------------------------------------------------

CLOUD_TIMEOUT = (10, 120)
# Local models can take minutes to load and read a long lecture.
LOCAL_TIMEOUT = (4, 900)

_SECRET_PATTERNS = re.compile(
    r"(sk-[A-Za-z0-9_\-]{6,}|AIza[A-Za-z0-9_\-]{10,}|gsk_[A-Za-z0-9]{6,}|hf_[A-Za-z0-9]{6,}"
    r"|ABSK[A-Za-z0-9+/=]{10,}|(?:AKIA|ASIA)[A-Z0-9]{12,}|eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-.]+"
    r"|(?<=[?&]key=)[^&\s]+)"
)


def redact(text: Any, *secrets: str) -> str:
    out = str(text or "")
    for secret in secrets:
        if secret and len(secret) >= 6:
            out = out.replace(secret, "[hidden]")
    return _SECRET_PATTERNS.sub("[hidden]", out)[:600]


def error_body(resp: requests.Response) -> Dict[str, str]:
    """Pull a message and code out of the error shapes the services use."""
    try:
        data = resp.json()
    except ValueError:
        return {"message": resp.text[:400], "code": ""}
    if isinstance(data, list) and data:
        data = data[0]
    err = data.get("error", data) if isinstance(data, dict) else data
    if isinstance(err, dict):
        message = err.get("message") or err.get("detail") or json.dumps(err)[:400]
        code = err.get("code") or err.get("type") or err.get("status") or ""
        return {"message": str(message), "code": str(code), "param": str(err.get("param") or "")}
    return {"message": str(err), "code": ""}


def http_error(label: str, resp: requests.Response, secret: str = "", model: str = "") -> ProviderError:
    """Turn an HTTP failure into a ProviderError that says what to do next."""
    status = resp.status_code
    body = error_body(resp)
    text = f"{body['message']} {body['code']}".lower()
    detail = redact(f"HTTP {status} {body['code']}: {body['message']}", secret)
    name = model or "This model"

    def make(code, message, hint="", retryable=False):
        return ProviderError(code, message, hint, detail, retryable, status)

    if status == 401 or "api key not valid" in text or "api_key_invalid" in text or "invalid api key" in text:
        return make("invalid_credentials", f"{label} did not accept this key.",
                    "Check that it was copied in full and has not been revoked, then save it again.")
    if status == 402 or "insufficient_quota" in text or "credit balance" in text or "insufficient credits" in text:
        return make("quota_exhausted", f"Your {label} account has no credit left.",
                    f"Add credit with {label}, or choose another assistant in Settings.")
    if "context_length" in text or "context length" in text or "too many tokens" in text or "maximum context" in text:
        return make("context_too_long", f"This is too long for {name} to read at once.",
                    "Choose a model with a larger context.")
    if status == 403:
        return make("forbidden", f"{label} recognised you but refused this request.",
                    "Your account may not have access to this model or region.")
    if status == 404:
        return make("model_not_found", f"{label} could not find {model or 'that model'}.",
                    "Choose a model from the list in Settings.")
    if status == 429:
        return make("rate_limited", f"{label} is limiting how often you can ask.",
                    "Wait a minute and try again. Free plans also have a daily limit.", True)
    if status >= 500:
        return make("provider_down", f"{label} is having trouble right now.", "Try again in a few minutes.", True)
    if 300 <= status < 400:
        return make("bad_endpoint", f"{label} tried to send this request to a different address.",
                    "Enter the final address in Settings. Redirects are not followed, to protect your key.")
    return make("bad_request", f"{label} rejected the request.", redact(body["message"], secret)[:240])


def send(method: str, url: str, label: str, secret: str = "", model: str = "",
         local: bool = False, **kwargs) -> requests.Response:
    """requests with timeouts, no redirects, and normalised failures."""
    kwargs.setdefault("timeout", LOCAL_TIMEOUT if local else CLOUD_TIMEOUT)
    try:
        resp = requests.request(method, url, allow_redirects=False, **kwargs)
    except requests.Timeout as exc:
        raise ProviderError("timeout", f"{label} took too long to answer.",
                            "Try again, or choose a faster model.", redact(exc, secret), True) from exc
    except requests.RequestException as exc:
        if local:
            raise ProviderError("not_running", f"{label} is not answering at this address.",
                                "Start it, then check again. Nothing was sent to a cloud service.",
                                redact(exc, secret)) from exc
        raise ProviderError("unreachable", f"Could not reach {label}.",
                            "Check your internet connection and try again.", redact(exc, secret), True) from exc
    if not 200 <= resp.status_code < 300:
        raise http_error(label, resp, secret, model)
    return resp


def read_json(resp: requests.Response, label: str) -> Any:
    try:
        return resp.json()
    except ValueError as exc:
        raise ProviderError("bad_endpoint", f"{label} answered, but not in a form this app understands.",
                            "Check the address in Settings.", redact(resp.text[:200])) from exc


def iter_sse(resp: requests.Response, label: str) -> Iterator[Dict[str, Any]]:
    """Yield JSON events from a server-sent event stream, skipping comments and [DONE]."""
    resp.encoding = "utf-8"
    try:
        for line in resp.iter_lines(decode_unicode=True):
            if not line or not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                return
            try:
                yield json.loads(data)
            except ValueError:
                continue
    except requests.RequestException as exc:
        raise ProviderError("interrupted", f"The connection to {label} dropped part way through.",
                            "Try again.", redact(exc), True) from exc
    finally:
        resp.close()
