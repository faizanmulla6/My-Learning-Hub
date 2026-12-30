"""Claude through the Anthropic API with an API key.

This is separate from a Claude subscription, which other apps may not use.
See docs/claude-subscription.md.
"""

import base64
from typing import Any, Dict, Iterator, List

from .base import Adapter, ChatRequest, ChatResult, Config, ModelInfo, ProviderError, iter_sse, read_json, redact, send

URL = "https://api.anthropic.com/v1"
LABEL = "Anthropic"
VERSION = "2023-06-01"


class AnthropicAdapter(Adapter):
    def _headers(self, cfg: Config) -> Dict[str, str]:
        key = (cfg.get("api_key") or "").strip()
        if not key:
            raise ProviderError("missing_credentials", f"{LABEL} needs an API key.", "Add it in Settings.")
        if key.startswith("sk-ant-oat"):
            raise ProviderError(
                "subscription_token", "This is a Claude subscription token, not an API key.",
                "Anthropic does not allow other apps to use it. Create an API key at platform.claude.com.")
        return {"x-api-key": key, "anthropic-version": VERSION}

    def _post(self, cfg: Config, req: ChatRequest, stream: bool):
        model = (cfg.get("model") or "").strip()
        if not model:
            raise ProviderError("missing_model", f"No model is chosen for {LABEL}.", "Choose one in Settings.")
        content: List[Dict[str, Any]] = [{"type": "text", "text": req.prompt}]
        if req.pdf_bytes:
            content.insert(0, {"type": "document", "source": {
                "type": "base64", "media_type": "application/pdf",
                "data": base64.b64encode(req.pdf_bytes).decode("ascii"),
            }})
        # No temperature: current Claude models refuse it.
        body = {
            "model": model,
            "max_tokens": req.max_tokens,
            "system": req.system,
            "messages": [{"role": "user", "content": content}],
            "stream": stream,
        }
        return send("POST", f"{URL}/messages", LABEL, cfg.get("api_key") or "", model,
                    headers=self._headers(cfg), json=body, stream=stream)

    @staticmethod
    def _stop(reason: str, result: ChatResult) -> None:
        if reason == "max_tokens":
            result.truncated = True
        elif reason == "refusal":
            raise ProviderError("content_blocked", "Claude declined to answer this.", "Try rephrasing.")

    def complete(self, cfg: Config, req: ChatRequest) -> ChatResult:
        data = read_json(self._post(cfg, req, False), LABEL)
        result = ChatResult(model=data.get("model") or cfg["model"])
        self._stop(data.get("stop_reason") or "", result)
        result.text = "".join(b.get("text", "") for b in data.get("content") or [] if b.get("type") == "text").strip()
        return result

    def stream(self, cfg: Config, req: ChatRequest, result: ChatResult) -> Iterator[str]:
        result.model = cfg.get("model") or ""
        for event in iter_sse(self._post(cfg, req, True), LABEL):
            kind = event.get("type")
            if kind == "error":
                raise ProviderError("interrupted", f"{LABEL} stopped part way through.", "Try again.",
                                    redact((event.get("error") or {}).get("message")), True)
            if kind == "message_delta":
                self._stop((event.get("delta") or {}).get("stop_reason") or "", result)
            if kind == "content_block_delta" and event["delta"].get("type") == "text_delta":
                yield event["delta"].get("text", "")

    def list_models(self, cfg: Config) -> List[ModelInfo]:
        resp = send("GET", f"{URL}/models", LABEL, cfg.get("api_key") or "",
                    headers=self._headers(cfg), params={"limit": 100}, timeout=(4, 20))
        return [ModelInfo(m["id"], m.get("display_name", "")) for m in read_json(resp, LABEL).get("data", [])]
