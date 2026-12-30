"""Every AI provider the app knows. To add one, add a ProviderSpec here (see docs/providers.md)."""

from dataclasses import dataclass, field
from typing import Any, Dict, FrozenSet, Iterator, List, Tuple

from .anthropic import AnthropicAdapter
from .base import Adapter, ChatRequest, ChatResult, Config, ProviderError
from .bedrock import BedrockAdapter
from .chatgpt import ChatGPTAdapter
from .gemini import DEFAULT_URL as GEMINI_URL
from .gemini import GeminiAdapter
from .local_servers import OllamaAdapter, OpenAILocalAdapter
from .openai_compat import OpenAICompatAdapter
from .openrouter import FREE_ROUTER, OpenRouterAdapter

COMMON_FIELDS = frozenset({"model", "base_url"})


@dataclass(frozen=True)
class ProviderSpec:
    id: str
    name: str
    # How people think about it: subscription, key, aws, local or custom.
    group: str
    # oauth, api_key, aws, optional_key or none
    auth: str
    summary: str
    billing: str
    # Finishes the sentence "When you use it, ..."
    data: str
    adapter: Adapter
    model: str = ""
    base_url: str = ""
    env: str = ""
    key_url: str = ""
    docs_url: str = ""
    reads_pdf: bool = False
    # Settings this provider understands. Anything else is dropped, so nothing leaks between providers.
    fields: FrozenSet[str] = COMMON_FIELDS
    defaults: Dict[str, Any] = field(default_factory=dict)

    @property
    def local(self) -> bool:
        return self.group == "local"

    def public(self) -> Dict[str, Any]:
        return {
            "id": self.id, "name": self.name, "group": self.group, "auth": self.auth,
            "summary": self.summary, "billing": self.billing, "data": self.data,
            "key_url": self.key_url, "docs_url": self.docs_url, "reads_pdf": self.reads_pdf,
            "default_model": self.model, "default_base_url": self.base_url,
            "fields": sorted(self.fields),
        }


def _cloud(name: str) -> str:
    return f"your lecture text is sent to {name}."


_LOCAL_DATA = "your lectures stay on the computer running the model."
_LOCAL_BILLING = "Free. It uses your computer's memory and power."

_SPECS: Tuple[ProviderSpec, ...] = (
    ProviderSpec(
        "chatgpt", "ChatGPT plan", "subscription", "oauth",
        "Use the ChatGPT plan you already have. No API key.",
        "Counts towards your ChatGPT plan's limits. No separate bill from this app.",
        _cloud("OpenAI"), ChatGPTAdapter(),
        docs_url="https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites",
        fields=frozenset({"model"}),
    ),
    ProviderSpec(
        "openrouter", "OpenRouter", "key", "api_key",
        "One key for many models, including free ones.",
        "Free models cost nothing but have daily limits. Paid models use your OpenRouter credit.",
        "your lecture text goes to OpenRouter, then to the company running the model. "
        "Some free models may keep it for training.",
        OpenRouterAdapter("OpenRouter", "https://openrouter.ai/api/v1"),
        model=FREE_ROUTER, base_url="https://openrouter.ai/api/v1", env="OPENROUTER_API_KEY",
        key_url="https://openrouter.ai/settings/keys",
        docs_url="https://openrouter.ai/docs/guides/routing/routers/free-models-router",
        fields=COMMON_FIELDS | {"free_only"}, defaults={"free_only": True},
    ),
    ProviderSpec(
        "gemini", "Google Gemini", "key", "api_key",
        "Has a free tier. Also reads PDFs and can transcribe audio.",
        "Free tier with limits, then pay for what you use.",
        "your lecture text is sent to Google. Google may use free tier content to improve its products.",
        GeminiAdapter(), model="gemini-2.5-flash", base_url=GEMINI_URL, env="GEMINI_API_KEY",
        key_url="https://aistudio.google.com/apikey", docs_url="https://ai.google.dev/gemini-api/docs/pricing",
        reads_pdf=True,
    ),
    ProviderSpec(
        "anthropic", "Claude API", "key", "api_key",
        "Claude models with an Anthropic API key.",
        "Pay for what you use. Separate from a Claude Pro or Max subscription.",
        _cloud("Anthropic"), AnthropicAdapter(), model="claude-sonnet-5-6", env="ANTHROPIC_API_KEY",
        key_url="https://platform.claude.com/settings/keys", docs_url="https://platform.claude.com/docs",
        reads_pdf=True, fields=frozenset({"model"}),
    ),
    ProviderSpec(
        "openai", "OpenAI API", "key", "api_key",
        "GPT models with an OpenAI API key.",
        "Pay for what you use. Separate from a ChatGPT plan.",
        _cloud("OpenAI"),
        OpenAICompatAdapter("OpenAI", "https://api.openai.com/v1", max_tokens_field="max_completion_tokens"),
        model="gpt-4o-mini", base_url="https://api.openai.com/v1", env="OPENAI_API_KEY",
        key_url="https://platform.openai.com/api-keys", docs_url="https://platform.openai.com/docs/models",
    ),
    ProviderSpec(
        "groq", "Groq", "key", "api_key",
        "Very fast open models. Has a free tier.",
        "Free tier with limits, then pay for what you use.",
        _cloud("Groq"), OpenAICompatAdapter("Groq", "https://api.groq.com/openai/v1"),
        model="llama-3.3-70b-versatile", base_url="https://api.groq.com/openai/v1", env="GROQ_API_KEY",
        key_url="https://console.groq.com/keys", docs_url="https://console.groq.com/docs/rate-limits",
    ),
    ProviderSpec(
        "huggingface", "Hugging Face", "key", "api_key",
        "Open models from many hosts, with one token.",
        "A small monthly allowance, then pay for what you use.",
        "your lecture text goes to Hugging Face, then to the company running the model.",
        OpenAICompatAdapter("Hugging Face", "https://router.huggingface.co/v1",
                            key_check_url="https://huggingface.co/api/whoami-v2"),
        model="meta-llama/Llama-3.3-70B-Instruct", base_url="https://router.huggingface.co/v1",
        env="HUGGINGFACE_API_KEY", key_url="https://huggingface.co/settings/tokens",
        docs_url="https://huggingface.co/docs/inference-providers",
    ),
    ProviderSpec(
        "ollama_cloud", "Ollama Cloud", "key", "api_key",
        "Large open models on Ollama's servers.",
        "Free allowance, then a paid Ollama plan.",
        _cloud("Ollama"),
        OpenAICompatAdapter("Ollama Cloud", "https://ollama.com/v1"),
        model="glm-5.3-flash", base_url="https://ollama.com/v1", env="OLLAMA_API_KEY",
        key_url="https://ollama.com/settings/keys", docs_url="https://docs.ollama.com/cloud",
    ),
    ProviderSpec(
        "bedrock", "Amazon Bedrock", "aws", "aws",
        "Claude, Llama, Mistral and others through your AWS account.",
        "AWS bills your account for every request.",
        "your lecture text is sent to AWS in the region you choose.",
        BedrockAdapter(), docs_url="https://docs.aws.amazon.com/bedrock/latest/userguide/model-access.html",
        key_url="https://console.aws.amazon.com/bedrock/home#/api-keys", reads_pdf=True,
        fields=frozenset({"model", "region", "auth", "profile"}),
        defaults={"region": "us-east-1", "auth": "default", "profile": ""},
    ),
    ProviderSpec(
        "ollama", "Ollama", "local", "none", "The simplest way to run a model yourself.",
        _LOCAL_BILLING, _LOCAL_DATA, OllamaAdapter(), model="llama3.1", base_url="http://localhost:11434/v1",
        docs_url="https://ollama.com/download", fields=COMMON_FIELDS | {"allow_remote", "max_context"},
        defaults={"allow_remote": False, "max_context": OllamaAdapter.MAX_CONTEXT},
    ),
    ProviderSpec(
        "lmstudio", "LM Studio", "local", "optional_key", "A desktop app for running models.",
        _LOCAL_BILLING, _LOCAL_DATA, OpenAILocalAdapter("LM Studio", "http://localhost:1234/v1", "lmstudio"),
        base_url="http://localhost:1234/v1", docs_url="https://lmstudio.ai/docs/developer",
    ),
    ProviderSpec(
        "llamacpp", "llama.cpp", "local", "optional_key", "A small server for a single model file.",
        _LOCAL_BILLING, _LOCAL_DATA, OpenAILocalAdapter("llama.cpp", "http://localhost:9931/v1", "llamacpp"),
        base_url="http://localhost:9931/v1", docs_url="https://github.com/ggml-org/llama.cpp/tree/master/tools/server",
    ),
    ProviderSpec(
        "vllm", "vLLM", "local", "optional_key", "For a computer with a strong graphics card.",
        _LOCAL_BILLING, _LOCAL_DATA, OpenAILocalAdapter("vLLM", "http://localhost:8000/v1", "vllm"),
        base_url="http://localhost:8000/v1", docs_url="https://docs.vllm.ai/en/latest/serving/openai_compatible_server.html",
    ),
    ProviderSpec(
        "custom", "Custom server", "custom", "optional_key", "Any server that speaks the OpenAI chat format.",
        "Depends on who runs the server.", "your lecture text is sent to the address you enter.",
        OpenAICompatAdapter("Your server", needs_key=False),
    ),
)

SPECS: Dict[str, ProviderSpec] = {spec.id: spec for spec in _SPECS}


def get_spec(provider_id: str) -> ProviderSpec:
    if not provider_id:
        raise ProviderError("no_provider", "No AI assistant is connected.",
                            "Connect one in Settings. Everything else in the app works without it.")
    spec = SPECS.get(provider_id)
    if not spec:
        raise ProviderError("no_provider", "The saved AI assistant is not one this app knows.",
                            "Choose another in Settings.", provider_id)
    return spec


def own_config(spec: ProviderSpec, cfg: Config) -> Config:
    """Only the settings that belong to this provider, over its defaults."""
    allowed = spec.fields | {"api_key"}
    out: Config = {"model": spec.model, "base_url": spec.base_url, **spec.defaults}
    out.update({k: v for k, v in (cfg or {}).items() if k in allowed and v is not None})
    return out


def complete(provider_id: str, cfg: Config, req: ChatRequest) -> ChatResult:
    spec = get_spec(provider_id)
    if req.pdf_bytes and not spec.reads_pdf:
        raise ProviderError("unsupported", f"{spec.name} cannot read PDF pages as images.",
                            "Use Gemini, Claude or Bedrock for this.")
    return spec.adapter.complete(own_config(spec, cfg), req)


def stream(provider_id: str, cfg: Config, req: ChatRequest, result: ChatResult) -> Iterator[str]:
    spec = get_spec(provider_id)
    return spec.adapter.stream(own_config(spec, cfg), req, result)


def all_specs() -> List[ProviderSpec]:
    return list(_SPECS)
