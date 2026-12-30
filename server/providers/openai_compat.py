"""OpenAI-style chat completions, used by OpenAI, Groq, Hugging Face, Ollama Cloud,
custom servers and (through local_servers.py) LM Studio, llama.cpp and vLLM."""

from typing import Any, Dict, Iterator, List, Set, Tuple

from . import endpoints
from .base import (
    Adapter,
    ChatRequest,
    ChatResult,
    Check,
    Config,
    ModelInfo,
    ProviderError,
    check_model_listed,
    iter_sse,
    read_json,
    redact,
    send,
)


class OpenAICompatAdapter(Adapter):
    def __init__(self, label: str, default_url: str = "", needs_key: bool = True,
                 max_tokens_field: str = "max_tokens", key_check_url: str = ""):
        self.label = label
        self.default_url = default_url
        self.needs_key = needs_key
        self.max_tokens_field = max_tokens_field
        # Used when the model list is public and so does not prove that a key works.
        self.key_check_url = key_check_url
        # Parameters a model has refused, so each is only tried once.
        self._refused: Dict[Tuple[str, str], Set[str]] = {}

    # --- configuration ---
    def base_url(self, cfg: Config) -> str:
        url = endpoints.normalise(cfg.get("base_url") or self.default_url)
        if not url:
            raise ProviderError("missing_endpoint", f"{self.label} needs a server address.", "Add it in Settings.")
        return url

    def runs_on(self, cfg: Config) -> str:
        return endpoints.classify(self.base_url(cfg), trusted=self.default_url)

    def key(self, cfg: Config) -> str:
        key = (cfg.get("api_key") or "").strip()
        if self.needs_key and not key:
            raise ProviderError("missing_credentials", f"{self.label} needs an API key.", "Add it in Settings.")
        return key

    def model(self, cfg: Config) -> str:
        model = (cfg.get("model") or "").strip()
        if not model:
            raise ProviderError("missing_model", f"No model is chosen for {self.label}.", "Choose one in Settings.")
        return model

    def headers(self, cfg: Config) -> Dict[str, str]:
        key = self.key(cfg)
        return {"Authorization": f"Bearer {key}"} if key else {}

    # --- requests ---
    def payload(self, cfg: Config, req: ChatRequest, stream: bool) -> Dict[str, Any]:
        body: Dict[str, Any] = {
            "model": self.model(cfg),
            "messages": [
                {"role": "system", "content": req.system},
                {"role": "user", "content": req.prompt},
            ],
            "temperature": req.temperature,
            self.max_tokens_field: req.max_tokens,
        }
        if stream:
            body["stream"] = True
        for name in self._refused.get((self.base_url(cfg), body["model"]), ()):
            self._drop(body, name)
        return body

    @staticmethod
    def _drop(body: Dict[str, Any], name: str) -> None:
        value = body.pop(name, None)
        if name == "max_tokens" and value:
            body["max_completion_tokens"] = value

    def _post(self, cfg: Config, req: ChatRequest, stream: bool):
        local = self.runs_on(cfg) != "cloud"
        url, model = self.base_url(cfg), self.model(cfg)
        headers = self.headers(cfg)
        for _ in range(3):
            body = self.payload(cfg, req, stream)
            try:
                return send("POST", f"{url}/chat/completions", self.label, cfg.get("api_key") or "", model,
                            local=local, headers=headers, json=body, stream=stream)
            except ProviderError as exc:
                refused = self._refused_parameter(exc, body)
                if not refused:
                    raise
                self._refused.setdefault((url, model), set()).add(refused)
        raise ProviderError("bad_request", f"{self.label} rejected the request.")

    @staticmethod
    def _refused_parameter(exc: ProviderError, body: Dict[str, Any]) -> str:
        """Newer models refuse a custom temperature or the old max_tokens name."""
        text = exc.detail.lower()
        if exc.status != 400 or not any(w in text for w in ("unsupported", "not support", "only the default")):
            return ""
        return next((n for n in ("max_tokens", "temperature") if n in body and n in text), "")

    def complete(self, cfg: Config, req: ChatRequest) -> ChatResult:
        data = read_json(self._post(cfg, req, False), self.label)
        choices = data.get("choices") or []
        if not choices:
            raise self._stream_error(data) if data.get("error") else ProviderError(
                "empty", f"{self.label} sent back an empty answer.", "Try again.")
        content = (choices[0].get("message") or {}).get("content") or ""
        if isinstance(content, list):
            content = "".join(p.get("text", "") for p in content if isinstance(p, dict))
        return ChatResult(content.strip(), choices[0].get("finish_reason") == "length",
                          data.get("model") or self.model(cfg))

    def stream(self, cfg: Config, req: ChatRequest, result: ChatResult) -> Iterator[str]:
        result.model = self.model(cfg)
        for event in iter_sse(self._post(cfg, req, True), self.label):
            if event.get("error"):
                raise self._stream_error(event)
            result.model = event.get("model") or result.model
            for choice in event.get("choices") or []:
                if choice.get("finish_reason") == "length":
                    result.truncated = True
                text = (choice.get("delta") or {}).get("content")
                if text:
                    yield text

    def _stream_error(self, event: Dict[str, Any]) -> ProviderError:
        err = event.get("error")
        message = err.get("message") if isinstance(err, dict) else str(err)
        return ProviderError("interrupted", f"{self.label} stopped part way through.", "Try again.",
                             redact(message), True)

    # --- models and status ---
    def list_models(self, cfg: Config) -> List[ModelInfo]:
        runs_on = self.runs_on(cfg)
        resp = send("GET", f"{self.base_url(cfg)}/models", self.label, cfg.get("api_key") or "",
                    local=runs_on != "cloud", headers=self.headers(cfg), timeout=(4, 20))
        data = read_json(resp, self.label)
        rows = data.get("data", []) if isinstance(data, dict) else data
        return [self.describe(m, runs_on) for m in rows if isinstance(m, dict) and m.get("id")]

    def describe(self, row: Dict[str, Any], runs_on: str) -> ModelInfo:
        context = row.get("max_model_len") or row.get("context_window") or row.get("context_length")
        return ModelInfo(row["id"], runs_on=runs_on, context=context if isinstance(context, int) else None)

    def check(self, cfg: Config) -> Check:
        if self.key_check_url:
            send("GET", self.key_check_url, self.label, cfg.get("api_key") or "",
                 headers=self.headers(cfg), timeout=(4, 20))
        try:
            return check_model_listed(cfg, self.list_models(cfg))
        except ProviderError as exc:
            # A few compatible servers have no model list. That is not a broken connection.
            if exc.code in ("model_not_found", "bad_endpoint") and cfg.get("model") and not self.default_url:
                return Check("unverified", "The server answered but does not list its models.",
                             "Send a test message to be sure.")
            raise
