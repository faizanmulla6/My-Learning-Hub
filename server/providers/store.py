"""Reading, merging and masking saved provider settings.

Rules kept here:
- Keys go in but never come out. The web page sees only whether a key is set and its last four characters.
- Keys from environment variables are used but never copied into the database.
- A saved key is only ever sent to the address it was saved for.
"""

import json
import os
from typing import Any, Dict, Optional

from db import utc_now

from . import bedrock, chatgpt_auth, endpoints
from .base import Check, Config, ProviderError
from .openrouter import FREE_ROUTER, is_free
from .registry import SPECS, ProviderSpec, all_specs, own_config

# Not an AI assistant, so not in the registry, but its key is kept in the same place.
ASSEMBLYAI: Config = {
    "label": "AssemblyAI", "api_key": "", "model": "universal-2", "base_url": "https://api.assemblyai.com/v2",
}
ASSEMBLYAI_ENV = "ASSEMBLYAI_API_KEY"
ASSEMBLYAI_URLS = ("https://api.assemblyai.com/v2", "https://api.eu.assemblyai.com/v2")

# This was the built-in free choice before OpenRouter's own free router.
OLD_FREE_DEFAULT = "meta-llama/llama-3.3-70b-instruct:free"


def read_setting(conn, key: str, fallback: Any) -> Any:
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    if not row:
        return fallback
    try:
        value = json.loads(row["value"])
    except (ValueError, TypeError):
        return fallback
    return value if isinstance(value, type(fallback)) else fallback


def write_setting(conn, key: str, value: Any) -> None:
    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, json.dumps(value)))


def saved_providers(conn) -> Dict[str, Config]:
    raw = read_setting(conn, "providers", {})
    return {k: v for k, v in raw.items() if isinstance(v, dict)}


def _env_key(env: str) -> str:
    return os.environ.get(env, "").strip() if env else ""


def with_defaults(saved: Dict[str, Config]) -> Dict[str, Config]:
    """Full working config for every provider, for use on the server only."""
    out: Dict[str, Config] = {k: dict(v) for k, v in saved.items()}
    for spec in all_specs():
        mine = saved.get(spec.id, {})
        cfg = own_config(spec, mine)
        cfg["label"] = spec.name
        cfg["api_key"] = (mine.get("api_key") or "").strip()
        if spec.id == "openrouter":
            if cfg["model"] == OLD_FREE_DEFAULT or not cfg["model"]:
                cfg["model"] = FREE_ROUTER
            if "free_only" not in mine:
                cfg["free_only"] = is_free(cfg["model"])
        env = _env_key(spec.env)
        # An environment key belongs to the provider's own address, not to one typed in later.
        if not cfg["api_key"] and env and _same_host(cfg.get("base_url"), spec.base_url):
            cfg["api_key"] = env
        out[spec.id] = cfg
    aai = {**ASSEMBLYAI, **saved.get("assemblyai", {})}
    if not (aai.get("api_key") or "").strip() and aai.get("base_url") in ASSEMBLYAI_URLS:
        aai["api_key"] = _env_key(ASSEMBLYAI_ENV)
    out["assemblyai"] = aai
    return out


def _same_host(a: Optional[str], b: Optional[str]) -> bool:
    return not a or not b or endpoints.host_of(endpoints.normalise(a)) == endpoints.host_of(endpoints.normalise(b))


def active_provider(conn) -> str:
    row = conn.execute("SELECT value FROM settings WHERE key = 'active_provider'").fetchone()
    return row["value"] if row else ""


def resolve(conn, provider_id: str) -> Config:
    return with_defaults(saved_providers(conn)).get(provider_id, {})


def resolve_active(conn):
    """The one place that decides which assistant answers. It never picks a substitute."""
    active = active_provider(conn)
    return active, resolve(conn, active)


# --- writing ----------------------------------------------------------------

def merge(current: Config, changes: Config, spec: Optional[ProviderSpec]) -> Config:
    """Apply changes from the page. An empty key means "leave it", never "delete it"."""
    allowed = spec.fields if spec else frozenset({"model", "base_url"})
    out = dict(current)
    for name in allowed:
        if name in changes and changes[name] is not None:
            value = changes[name]
            out[name] = value.strip() if isinstance(value, str) else value
    if out.get("base_url"):
        out["base_url"] = endpoints.normalise(out["base_url"])
    new_key = str(changes.get("api_key") or "").strip()
    default_url = spec.base_url if spec else ASSEMBLYAI["base_url"]
    if new_key:
        out["api_key"] = new_key
    elif out.get("api_key") and not _same_host(out.get("base_url") or default_url,
                                               current.get("base_url") or default_url):
        # Moving to another server must not hand it the old server's key.
        out["api_key"] = ""
    if "max_context" in out:
        try:
            out["max_context"] = max(2048, min(262144, int(out["max_context"])))
        except (TypeError, ValueError):
            out["max_context"] = 32768
    for flag in ("free_only", "allow_remote"):
        if flag in out:
            out[flag] = bool(out[flag])
    return out


def draft(conn, provider_id: str, changes: Config) -> Config:
    """Saved settings plus unsaved changes, for checking before saving."""
    spec = SPECS.get(provider_id)
    saved = saved_providers(conn)
    merged = merge(saved.get(provider_id, {}), changes, spec)
    return with_defaults({**saved, provider_id: merged})[provider_id]


def save_changes(conn, provider_id: str, changes: Config) -> None:
    if provider_id not in SPECS and provider_id != "assemblyai":
        raise ProviderError("no_provider", "That provider does not exist.")
    saved = saved_providers(conn)
    merged = merge(saved.get(provider_id, {}), changes, SPECS.get(provider_id))
    if provider_id == "assemblyai" and merged.get("base_url") and merged["base_url"] not in ASSEMBLYAI_URLS:
        endpoints.classify(merged["base_url"])
    saved[provider_id] = merged
    write_setting(conn, "providers", saved)
    clear_status(conn, provider_id)


def forget_key(conn, provider_id: str) -> None:
    saved = saved_providers(conn)
    if provider_id in saved:
        saved[provider_id]["api_key"] = ""
        write_setting(conn, "providers", saved)
    clear_status(conn, provider_id)


# --- status -----------------------------------------------------------------

def save_status(conn, provider_id: str, check: Check) -> Dict[str, Any]:
    status = {**check.to_dict(), "checked_at": utc_now()}
    everything = read_setting(conn, "provider_status", {})
    everything[provider_id] = status
    write_setting(conn, "provider_status", everything)
    return status


def clear_status(conn, provider_id: str) -> None:
    everything = read_setting(conn, "provider_status", {})
    if everything.pop(provider_id, None) is not None:
        write_setting(conn, "provider_status", everything)


# --- what the page sees -------------------------------------------------------

def mask(key: str) -> str:
    return key[-4:] if len(key) >= 12 else ""


def key_facts(saved_key: str, used_key: str) -> Dict[str, Any]:
    saved_key, used_key = (saved_key or "").strip(), (used_key or "").strip()
    return {
        "key_set": bool(used_key),
        "key_hint": mask(used_key),
        "key_source": "saved" if saved_key else "environment" if used_key else "",
    }


def _configured(spec: ProviderSpec, cfg: Config) -> bool:
    if spec.auth == "oauth":
        return chatgpt_auth.account()["signed_in"]
    if spec.auth == "api_key":
        return bool(cfg.get("api_key"))
    if spec.auth == "aws":
        if cfg.get("auth") == "api_key":
            return bool(cfg.get("api_key"))
        if cfg.get("auth") == "temporary":
            return bedrock.has_temporary_credentials()
        return bool(cfg.get("model"))
    return bool(cfg.get("base_url"))


def _runs_on(spec: ProviderSpec, cfg: Config) -> str:
    """Where the saved address points, without a network lookup."""
    if not (spec.local or spec.group == "custom"):
        return "cloud"
    host = endpoints.host_of(cfg.get("base_url") or "").rsplit(":", 1)[0]
    if host in ("localhost", "127.0.0.1", "::1"):
        return "cloud" if str(cfg.get("model", "")).endswith(("-cloud", ":cloud")) else "computer"
    return "network" if spec.local else "" if not host else "unknown"


def public_provider(conn, spec: ProviderSpec, saved: Dict[str, Config], cfg: Config,
                    statuses: Dict[str, Any]) -> Dict[str, Any]:
    config = {k: v for k, v in cfg.items() if k in spec.fields}
    out = {**spec.public(), "config": config, "configured": _configured(spec, cfg),
           "runs_on": _runs_on(spec, cfg), "status": statuses.get(spec.id),
           **key_facts(saved.get(spec.id, {}).get("api_key", ""), cfg.get("api_key", ""))}
    # Local servers need no sign-in, so being set up means having been checked at least once.
    if spec.auth in ("none", "optional_key"):
        out["configured"] = out["configured"] and bool(out["status"] or saved.get(spec.id, {}).get("model"))
    if spec.id == "chatgpt":
        out["account"] = chatgpt_auth.account()
    if spec.id == "bedrock":
        out["temporary_keys"] = bedrock.has_temporary_credentials()
    return out


def public_providers(conn) -> Dict[str, Any]:
    saved = saved_providers(conn)
    full = with_defaults(saved)
    statuses = read_setting(conn, "provider_status", {})
    providers = [public_provider(conn, s, saved, full[s.id], statuses) for s in all_specs()]
    active = active_provider(conn)
    # A new library names Gemini as active before anyone has added a key. That is not a choice.
    if any(p["id"] == active and p["auth"] == "api_key" and not p["configured"] for p in providers):
        active = ""
    return {"active": active, "providers": providers}


def without_secrets(settings: Dict[str, Any], saved: Dict[str, Config]) -> Dict[str, Any]:
    """The /api/settings payload with every key replaced by facts about it."""
    out = dict(settings)
    out["providers"] = {
        name: {**{k: v for k, v in cfg.items() if k != "api_key"},
               **key_facts((saved.get(name) or {}).get("api_key", ""), cfg.get("api_key", ""))}
        for name, cfg in (settings.get("providers") or {}).items() if isinstance(cfg, dict)
    }
    out["mcp_servers"] = [
        {**{k: v for k, v in s.items() if k != "api_key"}, **key_facts(s.get("api_key", ""), s.get("api_key", ""))}
        for s in settings.get("mcp_servers") or []
    ]
    main = settings.get("mcp_api_key") or ""
    out.pop("mcp_api_key", None)
    out["mcp_api_key_set"] = bool(main)
    return out
