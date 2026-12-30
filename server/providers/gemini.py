"""Google Gemini through its own API, which also reads PDFs."""

import base64
from typing import Any, Dict, Iterator, List

from . import endpoints
from .base import Adapter, ChatRequest, ChatResult, Config, ModelInfo, ProviderError, iter_sse, read_json, send

DEFAULT_URL = "https://generativelanguage.googleapis.com/v1beta"
LABEL = "Google Gemini"


def _rank(name: str):
    low = name.lower()
    for order, words in enumerate((("flash", "lite"), ("flash",), ("gemma",), ("pro",))):
        if all(w in low for w in words):
            return (order, low)
    return (9, low)


class GeminiAdapter(Adapter):
    def _base(self, cfg: Config) -> str:
        url = endpoints.normalise(cfg.get("base_url") or DEFAULT_URL)
        endpoints.classify(url, trusted=DEFAULT_URL)
        return url

    def _headers(self, cfg: Config) -> Dict[str, str]:
        key = (cfg.get("api_key") or "").strip()
        if not key:
            raise ProviderError("missing_credentials", f"{LABEL} needs an API key.", "Add it in Settings.")
        # Sent as a header, not in the address, so it cannot end up in a log.
        return {"x-goog-api-key": key}

    def _post(self, cfg: Config, req: ChatRequest, action: str, **kwargs):
        model = (cfg.get("model") or "").strip().removeprefix("models/")
        if not model:
            raise ProviderError("missing_model", f"No model is chosen for {LABEL}.", "Choose one in Settings.")
        parts: List[Dict[str, Any]] = [{"text": req.prompt}]
        if req.pdf_bytes:
            parts.insert(0, {"inline_data": {
                "mime_type": "application/pdf",
                "data": base64.b64encode(req.pdf_bytes).decode("ascii"),
            }})
        body = {
            "system_instruction": {"parts": [{"text": req.system}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"temperature": req.temperature, "maxOutputTokens": req.max_tokens},
        }
        return model, send("POST", f"{self._base(cfg)}/models/{model}:{action}", LABEL,
                           cfg.get("api_key") or "", model, headers=self._headers(cfg), json=body, **kwargs)

    @staticmethod
    def _read(data: Dict[str, Any], result: ChatResult) -> str:
        blocked = (data.get("promptFeedback") or {}).get("blockReason")
        if blocked:
            raise ProviderError("content_blocked", f"{LABEL} declined to answer this.",
                                "Try rephrasing, or use another assistant.", str(blocked))
        out = []
        for candidate in (data.get("candidates") or [])[:1]:
            if candidate.get("finishReason") == "MAX_TOKENS":
                result.truncated = True
            for part in (candidate.get("content") or {}).get("parts") or []:
                if not part.get("thought"):
                    out.append(part.get("text", ""))
        return "".join(out)

    def complete(self, cfg: Config, req: ChatRequest) -> ChatResult:
        model, resp = self._post(cfg, req, "generateContent")
        data = read_json(resp, LABEL)
        result = ChatResult(model=model)
        result.text = self._read(data, result).strip()
        if not data.get("candidates"):
            raise ProviderError("empty", f"{LABEL} sent back an empty answer.", "Try again.")
        return result

    def stream(self, cfg: Config, req: ChatRequest, result: ChatResult) -> Iterator[str]:
        result.model, resp = self._post(cfg, req, "streamGenerateContent", params={"alt": "sse"}, stream=True)
        for event in iter_sse(resp, LABEL):
            if event.get("error"):
                raise ProviderError("interrupted", f"{LABEL} stopped part way through.", "Try again.", retryable=True)
            text = self._read(event, result)
            if text:
                yield text

    def list_models(self, cfg: Config) -> List[ModelInfo]:
        resp = send("GET", f"{self._base(cfg)}/models", LABEL, cfg.get("api_key") or "",
                    headers=self._headers(cfg), params={"pageSize": 1000}, timeout=(4, 20))
        rows = [m for m in read_json(resp, LABEL).get("models", [])
                if "generateContent" in m.get("supportedGenerationMethods", [])]
        models = [ModelInfo(m["name"].removeprefix("models/"), m.get("displayName", ""),
                            context=m.get("inputTokenLimit")) for m in rows]
        return sorted(models, key=lambda m: _rank(m.id))
