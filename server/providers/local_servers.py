"""Model servers on this computer or local network: Ollama, LM Studio, llama.cpp and vLLM.

The promise here is that "local" means local. An address on the internet is refused, and so is
an Ollama model that really runs on Ollama's own servers, unless the learner has allowed it.
"""

import json
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, Iterator, List, Optional, Tuple

import requests

from . import endpoints
from .base import (
    LOCAL_TIMEOUT,
    Adapter,
    ChatRequest,
    ChatResult,
    Check,
    Config,
    ModelInfo,
    ProviderError,
    read_json,
    redact,
    send,
)
from .openai_compat import OpenAICompatAdapter

PROBE_TIMEOUT = (1.5, 4)
_PLACE = {"computer": "this computer", "network": "your local network"}


def _root(url: str) -> str:
    """Server root, whether or not the saved address ends in /v1."""
    url = endpoints.normalise(url)
    return url[:-3].rstrip("/") if url.endswith("/v1") else url


def local_place(label: str, url: str) -> str:
    place = endpoints.classify(url)
    if place == "cloud":
        raise ProviderError(
            "not_local", f"This address is on the internet, so {label} would not be running locally.",
            "Enter an address on this computer or your network, or use Custom server for a hosted one.")
    return place


def _no_models(label: str, how: str) -> Check:
    return Check("attention", f"{label} is running but has no models yet.", how)


class OllamaAdapter(Adapter):
    """Uses Ollama's own API: its OpenAI-style one cannot set the context size, so it would
    silently cut long transcripts down to a few thousand words."""

    label = "Ollama"
    default_url = "http://localhost:11434"
    MAX_CONTEXT = 32768

    def __init__(self) -> None:
        self._shown: Dict[Tuple[str, str], Tuple[float, Dict[str, Any]]] = {}

    def runs_on(self, cfg: Config) -> str:
        return local_place(self.label, self._url(cfg))

    def _url(self, cfg: Config) -> str:
        return _root(cfg.get("base_url") or self.default_url)

    def _get(self, cfg: Config, path: str) -> Any:
        self.runs_on(cfg)
        return read_json(send("GET", f"{self._url(cfg)}{path}", self.label, local=True,
                              timeout=PROBE_TIMEOUT), self.label)

    def _show(self, cfg: Config, model: str) -> Dict[str, Any]:
        key = (self._url(cfg), model)
        hit = self._shown.get(key)
        if hit and time.monotonic() - hit[0] < 60:
            return hit[1]
        try:
            info = read_json(send("POST", f"{self._url(cfg)}/api/show", self.label, model=model, local=True,
                                  json={"model": model}, timeout=(2, 15)), self.label)
        except ProviderError as exc:
            if exc.code == "model_not_found":
                raise ProviderError("model_not_found", f"{model} is not installed in Ollama.",
                                    f"Run: ollama pull {model}, or choose an installed model.", exc.detail) from exc
            raise
        self._shown[key] = (time.monotonic(), info)
        return info

    @staticmethod
    def _is_remote(name: str, info: Dict[str, Any]) -> bool:
        return bool(info.get("remote_host") or info.get("remote_model")) or name.endswith(("-cloud", ":cloud"))

    def _prepare(self, cfg: Config, req: ChatRequest) -> Dict[str, Any]:
        self.runs_on(cfg)
        model = (cfg.get("model") or "").strip()
        if not model:
            raise ProviderError("missing_model", "No Ollama model is chosen.", "Choose one in Settings.")
        info = self._show(cfg, model)
        if self._is_remote(model, info) and not cfg.get("allow_remote"):
            raise ProviderError(
                "not_local", f"{model} runs on Ollama's servers, not on this computer, so nothing was sent.",
                "Choose a model installed here, or allow cloud models for Ollama in Settings.")
        limit = next((v for k, v in (info.get("model_info") or {}).items()
                      if k.endswith(".context_length") and isinstance(v, int)), None) or 8192
        limit = min(limit, int(cfg.get("max_context") or self.MAX_CONTEXT))
        chars = len(req.system) + len(req.prompt)
        output = min(req.max_tokens, limit // 2)
        # Even the most compact text needs about one token for five characters.
        if chars / 5 + 256 > limit:
            raise ProviderError("context_too_long", f"This is too long for {model} to read at once.",
                                "Choose a model with a larger context, or raise the context limit for Ollama.")
        needed = int(chars / 2.5) + output + 256
        return {
            "model": model,
            "messages": [{"role": "system", "content": req.system}, {"role": "user", "content": req.prompt}],
            "options": {
                "temperature": req.temperature,
                "num_predict": output,
                "num_ctx": min(limit, max(4096, -(-needed // 2048) * 2048)),
            },
        }

    def stream(self, cfg: Config, req: ChatRequest, result: ChatResult) -> Iterator[str]:
        body = {**self._prepare(cfg, req), "stream": True}
        resp = send("POST", f"{self._url(cfg)}/api/chat", self.label, model=body["model"], local=True,
                    json=body, stream=True, timeout=LOCAL_TIMEOUT)
        result.model = body["model"]
        for event in _json_lines(resp, self.label):
            if event.get("error"):
                raise ProviderError("provider_down", "Ollama could not finish this answer.",
                                    "The model may need more memory than is free. Try a smaller one.",
                                    redact(event["error"]))
            text = (event.get("message") or {}).get("content")
            if text:
                yield text
            if event.get("done") and event.get("done_reason") == "length":
                result.truncated = True

    def list_models(self, cfg: Config) -> List[ModelInfo]:
        place = self.runs_on(cfg)
        loaded = set()
        rows = self._get(cfg, "/api/tags").get("models") or []
        try:
            loaded = {m.get("name") for m in self._get(cfg, "/api/ps").get("models") or []}
        except ProviderError:
            pass
        models = []
        for row in rows:
            name = row.get("name") or row.get("model") or ""
            details = row.get("details") or {}
            remote = self._is_remote(name, row)
            note = " ".join(filter(None, [details.get("parameter_size"), details.get("quantization_level")]))
            if row.get("size") and not remote:
                note = f"{note}, {row['size'] / 1e9:.1f} GB".strip(", ")
            models.append(ModelInfo(name, note="Runs on Ollama's servers" if remote else note,
                                    runs_on="cloud" if remote else place, loaded=name in loaded))
        return sorted(models, key=lambda m: m.runs_on == "cloud")

    def check(self, cfg: Config) -> Check:
        version = self._get(cfg, "/api/version").get("version", "")
        facts = [{"label": "Version", "value": version}] if version else []
        models = self.list_models(cfg)
        if not models:
            result = _no_models("Ollama", "Download one by running: ollama pull llama3.2")
        else:
            result = _check_local("Ollama", cfg, models, bool(cfg.get("allow_remote")))
        result.facts = facts + result.facts
        return result


class OpenAILocalAdapter(OpenAICompatAdapter):
    """LM Studio, llama.cpp and vLLM: OpenAI-style chat, each with its own way to report readiness."""

    def __init__(self, label: str, default_url: str, kind: str):
        super().__init__(label, default_url, needs_key=False)
        self.kind = kind

    def base_url(self, cfg: Config) -> str:
        return f"{_root(cfg.get('base_url') or self.default_url)}/v1"

    def runs_on(self, cfg: Config) -> str:
        return local_place(self.label, self.base_url(cfg))

    def _probe(self, cfg: Config, path: str) -> Optional[Any]:
        """A server-specific extra. Missing on older versions, which is fine."""
        try:
            resp = send("GET", f"{_root(self.base_url(cfg))}{path}", self.label, local=True,
                        headers=self.headers(cfg), timeout=PROBE_TIMEOUT)
            return resp.json()
        except (ProviderError, ValueError):
            return None

    def list_models(self, cfg: Config) -> List[ModelInfo]:
        models = super().list_models(cfg)
        if self.kind == "lmstudio":
            rows = (self._probe(cfg, "/api/v0/models") or {}).get("data") or []
            info = {r.get("id"): r for r in rows}
            models = [m for m in models if (info.get(m.id) or {}).get("type") != "embeddings"
                      and "embed" not in m.id.lower()]
            for m in models:
                row = info.get(m.id)
                if row:
                    m.loaded = row.get("state") == "loaded"
                    m.context = row.get("loaded_context_length") or row.get("max_context_length")
        elif self.kind == "llamacpp":
            for m in models:
                m.loaded = True
                m.label = m.id.replace("\\", "/").split("/")[-1]
        return models

    def check(self, cfg: Config) -> Check:
        self.runs_on(cfg)
        if self.kind == "llamacpp":
            try:
                send("GET", f"{_root(self.base_url(cfg))}/health", self.label, local=True, timeout=PROBE_TIMEOUT)
            except ProviderError as exc:
                if exc.status == 503:
                    return Check("attention", "llama.cpp is running and still loading its model.",
                                 "Check again in a moment.")
                if exc.status is None:
                    raise
        models = self.list_models(cfg)
        if not models:
            return _no_models(self.label, "Download or load a model in it, then check again.")
        return _check_local(self.label, cfg, models)


def _check_local(label: str, cfg: Config, models: List[ModelInfo], allow_remote: bool = False) -> Check:
    wanted = (cfg.get("model") or "").strip()
    count = f"{len(models)} model{'s' if len(models) != 1 else ''}"
    if not wanted:
        return Check("attention", f"{label} is running with {count}.", "Choose one to finish.")
    found = next((m for m in models if m.id in (wanted, f"{wanted}:latest")), None)
    if not found:
        return Check("attention", f"{label} is running, but {wanted} is not installed.",
                     "Choose an installed model.")
    if found.runs_on == "cloud":
        if not allow_remote:
            return Check("attention", f"{wanted} runs on Ollama's servers, not on this computer.",
                         "Choose a model installed here, or allow cloud models below.")
        return Check("ready", f"Ready. {wanted} runs on Ollama's servers, so lectures leave this computer.")
    place = _PLACE[found.runs_on]
    if found.loaded is False:
        return Check("ready", f"Ready on {place}. The first answer will be slow while {wanted} loads.")
    return Check("ready", f"Ready on {place}.")


def _json_lines(resp, label: str) -> Iterator[Dict[str, Any]]:
    try:
        for line in resp.iter_lines():
            if line:
                yield json.loads(line)
    except (requests.RequestException, ValueError) as exc:
        raise ProviderError("interrupted", f"The connection to {label} dropped part way through.",
                            "Try again.", redact(exc), True) from exc
    finally:
        resp.close()


# --- Finding servers ------------------------------------------------------

# llama.cpp moved its default port, so both are tried. Port 8080 is common, hence the fingerprint.
_CANDIDATES = [
    ("ollama", "http://127.0.0.1:11434", "/api/version", lambda d: "version" in d),
    ("lmstudio", "http://127.0.0.1:1234", "/api/v0/models", lambda d: "data" in d),
    ("llamacpp", "http://127.0.0.1:9931", "/props", lambda d: "default_generation_settings" in d),
    ("llamacpp", "http://127.0.0.1:8080", "/props", lambda d: "default_generation_settings" in d),
    ("vllm", "http://127.0.0.1:8000", "/version", lambda d: "version" in d),
]


def scan() -> List[Dict[str, str]]:
    """Look for known servers on this computer only, at fixed addresses."""
    def probe(item) -> Optional[Dict[str, str]]:
        provider, url, path, matches = item
        try:
            data = send("GET", f"{url}{path}", provider, local=True, timeout=(0.6, 2)).json()
            return {"provider": provider, "base_url": url} if isinstance(data, dict) and matches(data) else None
        except (ProviderError, ValueError):
            return None

    with ThreadPoolExecutor(len(_CANDIDATES)) as pool:
        return [hit for hit in pool.map(probe, _CANDIDATES) if hit]
