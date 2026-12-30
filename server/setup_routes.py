"""System check and guided setup. Only fixed, named actions: nothing here runs a command from the page."""

import glob
import importlib.util
import os
import platform
import re
import shutil
import sys
from functools import wraps
from typing import Any, Dict, List

from flask import Blueprint, jsonify, request

import assemblyai_cli as cli
from db import get_connection
from providers import store
from providers.base import ProviderError, send
from providers.registry import SPECS

bp = Blueprint("setup", __name__, url_prefix="/api/setup")

_STEPS = {"look", "assistant", "transcription", "study", "assemblyai_tool", "whisper"}


def clean_progress(raw: Dict[str, Any]) -> Dict[str, str]:
    """What the learner has finished or chosen to skip, so setup can pick up where it stopped."""
    return {k: v for k, v in raw.items() if k in _STEPS and v in ("done", "skipped")}


def _errors(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except ProviderError as exc:
            return jsonify(exc.to_dict()), 400

    return wrapped


def _has(module: str) -> bool:
    return importlib.util.find_spec(module) is not None


def _item(id: str, name: str, state: str, meaning: str, use: str, action: str = "", technical: str = "",
          runs: str = "") -> Dict[str, str]:
    """state: ready | attention | missing | off | skipped"""
    return {"id": id, "name": name, "state": state, "meaning": meaning, "use": use, "action": action,
            "technical": technical, "runs": runs}


def _whisper_item(skipped: bool) -> Dict[str, str]:
    use = "Turns audio into text on this computer. Nothing is uploaded."
    installed, ffmpeg = _has("whisper"), shutil.which("ffmpeg")
    cache = os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.expanduser("~/.cache"), "whisper")
    models = [os.path.basename(p)[:-3] for p in sorted(glob.glob(os.path.join(cache, "*.pt")))]
    technical = "\n".join([
        f"Python package openai-whisper: {'installed' if installed else 'not installed'}",
        f"ffmpeg: {ffmpeg or 'not found on PATH'}",
        f"Downloaded models: {', '.join(models) or 'none'}",
    ])
    if installed and ffmpeg:
        meaning = "Ready to transcribe offline." if models else (
            "Ready. The first use downloads a speech model, about 140 MB. After that it works offline.")
        return _item("whisper", "Whisper", "ready", meaning, use, technical=technical, runs="computer")
    if installed:
        return _item("whisper", "Whisper", "attention", "Installed, but it cannot open audio files without ffmpeg.",
                     use, "Install ffmpeg, then check again.", technical, "computer")
    return _item("whisper", "Whisper", "skipped" if skipped else "missing",
                 "You chose not to use this." if skipped else "Not installed.", use,
                 f'Run "{sys.executable}" -m pip install openai-whisper in a terminal, then restart the app.',
                 technical, "computer")


_CLI_TEXT = {
    "ready": ("ready", "The AssemblyAI tool is installed and signed in."),
    "signed_out": ("attention", "The AssemblyAI tool is installed but not signed in."),
    "key_rejected": ("attention", "AssemblyAI no longer accepts the key saved in its tool."),
    "offline": ("attention", "The AssemblyAI tool is installed, but AssemblyAI cannot be reached right now."),
    "incompatible": ("attention", "The AssemblyAI tool is too old for this app."),
    "broken": ("attention", "The AssemblyAI tool is installed but not working."),
    "unsupported_system": ("missing", "AssemblyAI does not offer its tool for Windows. An API key works instead."),
    "not_installed": ("missing", "Not set up."),
}


def _assemblyai_item(found: Dict[str, Any], key_source: str, skipped: bool) -> Dict[str, str]:
    use = "Turns audio into text on AssemblyAI's servers. Your audio is uploaded."
    technical = "\n".join(filter(None, [
        f"API key in this app: {key_source or 'not set'}",
        f"Tool: {found['path'] or 'assembly not found'}",
        found["path"] and f"On the app's PATH: {'yes' if found['on_path'] else 'no, found in a common folder'}",
        found["version"] and f"Version: {found['version']} (needs {found['minimum_version']} or newer)",
        found["signed_in"] is not None and f"Signed in: {'yes' if found['signed_in'] else 'no'}",
        found["reachable"] is not None and f"AssemblyAI reachable: {'yes' if found['reachable'] else 'no'}",
        found["detail"],
        *[f"Also found: {o['command']} at {o['path']}. {o['note']}" for o in found["others"]],
    ]))
    state, meaning = _CLI_TEXT[found["state"]]
    if key_source:
        where = "saved in this app" if key_source == "saved" else "in the ASSEMBLYAI_API_KEY environment variable"
        state, meaning = "ready", f"Set up, using the API key {where}."
    elif skipped and state == "missing":
        state, meaning = "skipped", "You chose not to use this."
    return _item("assemblyai", "AssemblyAI", state, meaning, use, technical=technical, runs="cloud")


def _assistant_item(conn) -> Dict[str, str]:
    use = "Writes notes, flashcards, quizzes and answers from your lectures."
    active = store.active_provider(conn)
    spec = SPECS.get(active)
    info = next((p for p in store.public_providers(conn)["providers"] if p["id"] == active), None)
    if not spec or not info or not info["configured"]:
        return _item("assistant", "AI assistant", "off",
                     "None connected. You can still import, read, take notes and revise.", use)
    status = info["status"]
    technical = f"Provider: {spec.name}\nModel: {info['config'].get('model') or 'not chosen'}"
    if not status:
        return _item("assistant", "AI assistant", "off", f"{spec.name} is chosen but has not been checked yet.",
                     use, technical=technical, runs=info["runs_on"])
    state = {"ready": "ready", "unverified": "ready"}.get(status["state"], "attention")
    return _item("assistant", "AI assistant", state, f"{spec.name}: {status['message']}", use, status["hint"],
                 technical, info["runs_on"])


@bp.get("/status")
def status():
    conn = get_connection()
    try:
        progress = store.read_setting(conn, "setup_progress", {})
        key = store.key_facts(store.saved_providers(conn).get("assemblyai", {}).get("api_key", ""),
                              store.resolve(conn, "assemblyai").get("api_key", ""))
        found = cli.detect()
        ffmpeg = shutil.which("ffmpeg")
        checks: List[Dict[str, str]] = [
            _assistant_item(conn),
            _whisper_item(progress.get("whisper") == "skipped"),
            _assemblyai_item(found, key["key_source"], progress.get("assemblyai_tool") == "skipped"),
            _item("ffmpeg", "ffmpeg", "ready" if ffmpeg else "missing",
                  "Installed." if ffmpeg else "Not installed.",
                  "Opens audio and video files. Whisper needs it.",
                  "" if ffmpeg else "Install it from ffmpeg.org, or with your package manager.",
                  ffmpeg or "ffmpeg not found on PATH", "computer"),
            _item("pypdf", "PDF reading", "ready" if _has("pypdf") else "missing",
                  "Installed." if _has("pypdf") else "Not installed.",
                  "Gets the text out of PDF handouts and books.",
                  "" if _has("pypdf") else "Run pip install -r requirements.txt, then restart the app.",
                  "Python package pypdf", "computer"),
            _item("yt_dlp", "YouTube audio", "ready" if _has("yt_dlp") else "missing",
                  "Installed." if _has("yt_dlp") else "Not installed.",
                  "Fetches the audio of a video that has no captions.",
                  "" if _has("yt_dlp") else "Run pip install -r requirements.txt, then restart the app.",
                  "Python package yt-dlp", "computer"),
        ]
        return jsonify({"checks": checks, "progress": progress, "system": platform.system()})
    finally:
        conn.close()


@bp.get("/assemblyai")
def assemblyai():
    conn = get_connection()
    try:
        cfg = store.saved_providers(conn).get("assemblyai", {})
        used = store.resolve(conn, "assemblyai").get("api_key", "")
        return jsonify({"tool": cli.detect(), "methods": cli.public_methods(), "job": cli.current_job(),
                        **store.key_facts(cfg.get("api_key", ""), used)})
    finally:
        conn.close()


@bp.get("/assemblyai/job")
def assemblyai_job():
    return jsonify({"job": cli.current_job()})


@bp.delete("/assemblyai/job")
def assemblyai_cancel():
    return jsonify({"job": cli.cancel()})


@bp.post("/assemblyai/install")
@_errors
def assemblyai_install():
    data = request.get_json(silent=True) or {}
    if data.get("agreed") is not True:
        raise ProviderError("not_agreed", "Nothing was installed.", "Agree to the install first.")
    return jsonify({"job": cli.start_install(str(data.get("method") or ""))})


@bp.post("/assemblyai/login")
@_errors
def assemblyai_login():
    data = request.get_json(silent=True) or {}
    if data.get("api_key"):
        cli.login_with_key(str(data["api_key"]).strip())
        return jsonify({"job": None, "tool": cli.detect()})
    return jsonify({"job": cli.start_login()})


@bp.post("/assemblyai/logout")
@_errors
def assemblyai_logout():
    cli.logout()
    return jsonify({"tool": cli.detect()})


@bp.post("/assemblyai/check-key")
@_errors
def assemblyai_check_key():
    """Free check of a key typed here, or of the saved one. Reads no transcripts."""
    data = request.get_json(silent=True) or {}
    conn = get_connection()
    try:
        cfg = store.draft(conn, "assemblyai", data)
    finally:
        conn.close()
    key = (cfg.get("api_key") or "").strip()
    if not key:
        raise ProviderError("missing_credentials", "Enter an AssemblyAI key first.")
    if re.search(r"\s", key):
        raise ProviderError("invalid_credentials", "This key has a space in it.", "Copy it again.")
    send("GET", f"{cfg['base_url'].rstrip('/')}/transcript", "AssemblyAI", key,
         headers={"authorization": key}, params={"limit": 1}, timeout=(5, 20))
    return jsonify({"ok": True})
