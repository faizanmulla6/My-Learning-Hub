"""HTTP endpoints for connecting, checking and switching AI providers."""

from functools import wraps

from flask import Blueprint, jsonify, request

from db import get_connection

from . import bedrock, chatgpt_auth, local_servers, store
from .base import ChatRequest, Check, ProviderError
from .registry import SPECS, complete, get_spec, own_config

bp = Blueprint("providers", __name__, url_prefix="/api/providers")


def _errors(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        conn = get_connection()
        try:
            return fn(conn, *args, **kwargs)
        except ProviderError as exc:
            return jsonify(exc.to_dict()), 400
        finally:
            conn.close()

    return wrapped


def _body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@bp.get("")
@_errors
def list_all(conn):
    return jsonify(store.public_providers(conn))


@bp.put("/<provider_id>")
@_errors
def save(conn, provider_id):
    store.save_changes(conn, provider_id, _body())
    conn.commit()
    return jsonify(store.public_providers(conn))


@bp.post("/<provider_id>/check")
@_errors
def check(conn, provider_id):
    """Check a connection without generating text, so it is free with every provider."""
    spec = get_spec(provider_id)
    cfg = store.draft(conn, provider_id, _body())
    try:
        result = spec.adapter.check(own_config(spec, cfg))
        extra = {}
    except ProviderError as exc:
        offline = exc.code in ("not_running", "unreachable", "timeout", "provider_down")
        result = Check("unreachable" if offline else "attention", exc.message, exc.hint)
        extra = {"code": exc.code, "detail": exc.detail}
    if not _body():  # Only a check of the saved settings says anything about the saved settings.
        store.save_status(conn, provider_id, result)
        conn.commit()
    return jsonify({**result.to_dict(), **extra})


@bp.post("/<provider_id>/models")
@_errors
def models(conn, provider_id):
    spec = get_spec(provider_id)
    cfg = store.draft(conn, provider_id, _body())
    return jsonify({"models": [m.to_dict() for m in spec.adapter.list_models(own_config(spec, cfg))]})


@bp.post("/<provider_id>/try")
@_errors
def try_message(conn, provider_id):
    """Send one very short real message. The page warns first when this may cost money."""
    cfg = store.resolve(conn, provider_id)
    result = complete(provider_id, cfg, ChatRequest(
        "You are a helpful assistant.", "Reply with one short friendly sentence confirming you can read this.",
        max_tokens=400))
    status = store.save_status(conn, provider_id, Check("ready", "Connected. A test message was answered."))
    conn.commit()
    return jsonify({"reply": result.text, "model": result.model, "status": status})


@bp.post("/active")
@_errors
def activate(conn):
    provider_id = str(_body().get("provider") or "")
    if provider_id:
        get_spec(provider_id)
    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('active_provider', ?)", (provider_id,))
    conn.commit()
    return jsonify(store.public_providers(conn))


@bp.delete("/<provider_id>/credentials")
@_errors
def disconnect(conn, provider_id):
    """Forget the key. If this was the assistant in use, none is: another is never chosen for you."""
    note = ""
    if provider_id == "chatgpt" and not chatgpt_auth.sign_out(forget=request.args.get("forget") == "1"):
        note = ("You are signed out here, but OpenAI could not be told. "
                "You can also remove My Learning Hub in your ChatGPT settings.")
    elif provider_id == "bedrock":
        bedrock.set_temporary_credentials("", "", "")
    store.forget_key(conn, provider_id)
    if store.active_provider(conn) == provider_id:
        conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('active_provider', '')")
    conn.commit()
    still = provider_id in SPECS and store.resolve(conn, provider_id).get("api_key")
    if still:
        note = f"A key is also set in the {SPECS[provider_id].env} environment variable. Remove it there too."
    return jsonify({**store.public_providers(conn), "note": note})


@bp.get("/local/scan")
@_errors
def scan(conn):
    return jsonify({"found": local_servers.scan()})


@bp.post("/chatgpt/login")
@_errors
def chatgpt_login(conn):
    return jsonify({"auth_url": chatgpt_auth.start_login(bool(_body().get("new_account")))})


@bp.get("/chatgpt/login")
@_errors
def chatgpt_login_status(conn):
    return jsonify({**chatgpt_auth.login_status(), "account": chatgpt_auth.account()})


@bp.delete("/chatgpt/login")
@_errors
def chatgpt_login_cancel(conn):
    chatgpt_auth.cancel_login()
    return jsonify({"status": "cancelled"})


@bp.get("/bedrock/options")
@_errors
def bedrock_options(conn):
    return jsonify({"profiles": bedrock.profiles(), "regions": bedrock.regions()})


@bp.post("/bedrock/temporary")
@_errors
def bedrock_temporary(conn):
    """Hold temporary AWS keys in memory. They are never written to disk or logged."""
    data = _body()
    access, secret, token = (str(data.get(k) or "").strip() for k in ("access_key", "secret_key", "session_token"))
    if not (access and secret and token):
        raise ProviderError("missing_credentials", "All three values are needed.",
                            "Temporary keys always come with a session token. For permanent keys, use an AWS profile.")
    bedrock.set_temporary_credentials(access, secret, token)
    store.save_changes(conn, "bedrock", {"auth": "temporary"})
    conn.commit()
    return jsonify(store.public_providers(conn))
