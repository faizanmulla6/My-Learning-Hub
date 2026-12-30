"""Answers paid for by the learner's own ChatGPT plan, through the public Responses API."""

from typing import Any, Dict, Iterator, List

from . import chatgpt_auth as auth
from .base import Adapter, ChatRequest, ChatResult, Check, Config, ModelInfo, ProviderError, iter_sse, read_json, redact, send

LABEL = "ChatGPT"
URL = auth.RESOURCE
USAGE_URL = "https://chatgpt.com/settings/usage"

_PLAN_ERRORS: Dict[str, Any] = {
    "subscription_sharing_usage_limit_exceeded": (
        "quota_exhausted", "You have reached a ChatGPT usage limit.",
        "It may be your plan's limit or one set for this app. Check it in your ChatGPT usage settings.", False),
    "subscription_sharing_user_not_eligible": (
        "forbidden", "Your ChatGPT account or workspace cannot be used with other apps.",
        "Use another assistant instead.", False),
    "subscription_sharing_usage_unavailable": (
        "provider_down", "OpenAI could not check your plan just now.", "Try again in a few minutes.", True),
    "subscription_sharing_user_unavailable": (
        "provider_down", "OpenAI could not look up your account just now.", "Try again in a few minutes.", True),
    "subscription_sharing_invalid_user": (
        "expired_credentials", "OpenAI did not accept your ChatGPT sign-in.", "Sign in again in Settings.", False),
    "subscription_sharing_unsupported_capability": (
        "bad_request", "Your ChatGPT plan cannot be used for this kind of request.",
        "Choose another model, or use another assistant.", False),
    "subscription_sharing_route_not_supported": (
        "forbidden", "OpenAI does not allow this request through a ChatGPT plan.",
        "Use another assistant for this.", False),
}


def plan_error(code: str, message: str = "") -> ProviderError:
    kind, text, hint, retry = _PLAN_ERRORS.get(
        code, ("provider_down", "ChatGPT could not finish this answer.", "Try again.", False))
    return ProviderError(kind, text, hint, redact(f"{code}: {message}"), retry)


class ChatGPTAdapter(Adapter):
    def _send(self, method: str, path: str, model: str = "", **kwargs):
        try:
            return send(method, f"{URL}{path}", LABEL, model=model,
                        headers={"Authorization": f"Bearer {auth.access_token()}"}, **kwargs)
        except ProviderError as exc:
            code = next((c for c in _PLAN_ERRORS if c in exc.detail), "")
            if code:
                raise plan_error(code, exc.detail) from exc
            if exc.code == "invalid_credentials":
                raise ProviderError("expired_credentials", "OpenAI did not accept your ChatGPT sign-in.",
                                    "Sign in again in Settings.", exc.detail) from exc
            raise

    def stream(self, cfg: Config, req: ChatRequest, result: ChatResult) -> Iterator[str]:
        model = (cfg.get("model") or "").strip()
        if not model:
            raise ProviderError("missing_model", "No ChatGPT model is chosen.", "Choose one in Settings.")
        if req.pdf_bytes:
            raise ProviderError("unsupported", "Page images cannot be sent through a ChatGPT plan here.",
                                "Turn off visual reading, or use Gemini, Claude or Bedrock for this.")
        result.model = model
        # Plan requests must stream and must not be stored. Temperature and token limits are refused.
        resp = self._send("POST", "/responses", model, stream=True, json={
            "model": model,
            "instructions": req.system,
            "input": [{"role": "user", "content": req.prompt}],
            "store": False,
            "stream": True,
        })
        finished = False
        for event in iter_sse(resp, LABEL):
            kind = event.get("type")
            if kind == "response.output_text.delta":
                yield event.get("delta", "")
            elif kind in ("response.failed", "error"):
                err = (event.get("response") or {}).get("error") or event.get("error") or event
                raise plan_error(str(err.get("code") or ""), str(err.get("message") or ""))
            elif kind == "response.incomplete":
                reason = ((event.get("response") or {}).get("incomplete_details") or {}).get("reason")
                if reason == "content_filter":
                    raise ProviderError("content_blocked", "ChatGPT declined to answer this.", "Try rephrasing.")
                result.truncated = finished = True
            elif kind == "response.completed":
                finished = True
        if not finished:
            raise ProviderError("interrupted", "The connection to ChatGPT dropped part way through.", "Try again.",
                                retryable=True)

    def list_models(self, cfg: Config) -> List[ModelInfo]:
        rows = read_json(self._send("GET", "/models", timeout=(5, 20)), LABEL).get("models") or []
        return [ModelInfo(m["slug"], m.get("display_name", "")) for m in rows
                if m.get("slug") and m.get("visibility") == "list"]

    def check(self, cfg: Config) -> Check:
        result = super().check(cfg)
        who = auth.account()
        if who["email"]:
            result.facts.append({"label": "Signed in as", "value": who["email"]})
        return result
