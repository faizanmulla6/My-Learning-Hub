"""OpenRouter, with a free mode that can never send a request to a paid model."""

from typing import Any, Dict, List

from .base import ChatRequest, Check, Config, ModelInfo, ProviderError, read_json, send
from .openai_compat import OpenAICompatAdapter

FREE_ROUTER = "openrouter/free"


def is_free(model: str) -> bool:
    return model == FREE_ROUTER or model.endswith(":free")


class OpenRouterAdapter(OpenAICompatAdapter):
    def model(self, cfg: Config) -> str:
        """In free-only mode, refuse anything that could be charged for, before sending it."""
        model = super().model(cfg)
        if cfg.get("free_only", True) and not is_free(model):
            raise ProviderError(
                "paid_blocked",
                f"{model} is a paid model and free-only mode is on, so nothing was sent.",
                "Choose the free option, or turn off free-only mode in Settings.",
            )
        return model

    def headers(self, cfg: Config) -> Dict[str, str]:
        return {**super().headers(cfg), "X-OpenRouter-Title": "My Learning Hub"}

    def payload(self, cfg: Config, req: ChatRequest, stream: bool) -> Dict[str, Any]:
        # One model only: no `models` or `route` list, so OpenRouter has nothing to fall back to.
        return super().payload(cfg, req, stream)

    def describe(self, row: Dict[str, Any], runs_on: str) -> ModelInfo:
        info = super().describe(row, runs_on)
        info.label = row.get("name") or info.id
        info.free = is_free(info.id)
        return info

    def list_models(self, cfg: Config) -> List[ModelInfo]:
        models = [m for m in super().list_models(cfg) if m.id != FREE_ROUTER]
        router = ModelInfo(FREE_ROUTER, "Free models (OpenRouter picks one)", free=True)
        if cfg.get("free_only", True):
            models = [m for m in models if m.free]
        return [router, *sorted(models, key=lambda m: not m.free)]

    def check(self, cfg: Config) -> Check:
        resp = send("GET", f"{self.base_url(cfg)}/key", self.label, cfg.get("api_key") or "",
                    headers=self.headers(cfg), timeout=(4, 20))
        info = read_json(resp, self.label).get("data") or {}
        facts = []
        daily = info.get("free_model_daily_requests")
        if isinstance(daily, dict):
            daily = daily.get("limit")
        if daily:
            facts.append({"label": "Free requests per day", "value": str(daily)})
        if info.get("limit_remaining") is not None:
            facts.append({"label": "Credit left on this key", "value": f"${info['limit_remaining']:.2f}"})
        model = self.model(cfg)
        if model == FREE_ROUTER:
            return Check("ready", "Connected. OpenRouter will pick a free model for each request.", facts=facts)
        found = super(OpenRouterAdapter, self).list_models(cfg)
        if model not in {m.id for m in found}:
            return Check("attention", f"Connected, but {model} is no longer offered.", "Choose another model.", facts)
        return Check("ready", f"Connected. {model} is available.", facts=facts)
