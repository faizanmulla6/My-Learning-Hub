"""The official AssemblyAI command line tool (`assembly`): finding, installing and signing in.

https://github.com/AssemblyAI/cli

Everything run here is a fixed command built in this file. The web page can choose between them
but cannot supply a command, an argument or a path.
"""

import json
import os
import platform
import re
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from providers.base import ProviderError, redact

REPO = "https://github.com/AssemblyAI/cli"
PACKAGE = f"git+{REPO}.git"
# The oldest version this app has been written against.
MIN_VERSION = (0, 1, 8)
INSTALL_SECONDS = 20 * 60
LOGIN_SECONDS = 5 * 60

_KEEP_ENV = (
    "HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TMPDIR", "TEMP", "TMP", "SHELL", "DISPLAY", "WAYLAND_DISPLAY",
    "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "SSL_CERT_FILE",
    "SSL_CERT_DIR", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "http_proxy", "https_proxy", "no_proxy",
    "SYSTEMROOT", "APPDATA", "LOCALAPPDATA", "USERPROFILE", "PATHEXT", "COMSPEC", "ASSEMBLYAI_API_KEY",
)


def _extra_dirs() -> List[str]:
    home = os.path.expanduser("~")
    return [os.path.join(home, ".local", "bin"), "/opt/homebrew/bin", "/usr/local/bin",
            "/home/linuxbrew/.linuxbrew/bin"]


def _search_path() -> str:
    parts = os.environ.get("PATH", "").split(os.pathsep)
    return os.pathsep.join(parts + [d for d in _extra_dirs() if d not in parts])


def _env() -> Dict[str, str]:
    """A small environment, so the tool never sees this app's other keys."""
    env = {k: os.environ[k] for k in _KEEP_ENV if k in os.environ}
    env.update(PATH=_search_path(), NO_COLOR="1", AAI_TELEMETRY_DISABLED="1", AAI_NO_UPDATE_CHECK="1",
               HOMEBREW_NO_AUTO_UPDATE="1", HOMEBREW_NO_ENV_HINTS="1", GIT_TERMINAL_PROMPT="0")
    return env


def find(name: str) -> Tuple[str, bool]:
    """Where a program is, and whether it is on the app's own PATH."""
    path = shutil.which(name)
    if path:
        return path, True
    return shutil.which(name, path=_search_path()) or "", False


def _run(args: List[str], timeout: float = 20, stdin: Optional[str] = None) -> subprocess.CompletedProcess:
    kwargs: Dict[str, Any] = {"input": stdin} if stdin is not None else {"stdin": subprocess.DEVNULL}
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout, env=_env(), check=False, **kwargs)


# --- Detection ----------------------------------------------------------------

def _version(path: str) -> Optional[Tuple[int, ...]]:
    try:
        out = _run([path, "--version"]).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return None
    match = re.fullmatch(r"(?:assembly\s+)?v?(\d+)\.(\d+)\.(\d+)\S*", out)
    return tuple(int(n) for n in match.groups()) if match else None


def _whoami(path: str) -> Dict[str, Any]:
    """Sign-in state: signed_in, signed_out, rejected, offline or unknown."""
    try:
        done = _run([path, "whoami", "--json"], timeout=30)
    except subprocess.TimeoutExpired:
        return {"state": "offline"}
    except OSError as exc:
        return {"state": "unknown", "detail": type(exc).__name__}
    try:
        data = json.loads(done.stdout) if done.stdout.strip() else {}
    except ValueError:
        data = {}
    if done.returncode == 0 and data.get("reachable") is True:
        return {"state": "signed_in"}
    if done.returncode == 4:
        return {"state": "rejected" if data.get("reachable") is False else "signed_out"}
    if "reachable" in data and data["reachable"] is None:
        return {"state": "offline"}
    return {"state": "unknown", "detail": redact(done.stderr.strip()[-300:])}


def _others() -> List[Dict[str, str]]:
    """Programs with similar names that are not the official tool."""
    found = []
    path, _ = find("aai")
    if path:
        found.append({"command": "aai", "path": path,
                      "note": "A community client, not AssemblyAI's own. This app leaves it alone."})
    path, _ = find("assemblyai")
    if path:
        found.append({"command": "assemblyai", "path": path,
                      "note": "AssemblyAI's older tool, which they have retired."})
    return found


def detect() -> Dict[str, Any]:
    """The full picture, worked out fresh each time so finished steps are never repeated."""
    path, on_path = find("assembly")
    out: Dict[str, Any] = {
        "state": "not_installed", "installed": False, "path": path, "on_path": on_path, "version": "",
        "compatible": None, "signed_in": None, "reachable": None, "detail": "",
        "minimum_version": ".".join(map(str, MIN_VERSION)), "others": _others(),
        "supported_system": platform.system() in ("Darwin", "Linux"),
    }
    if not path:
        if not out["supported_system"]:
            out["state"] = "unsupported_system"
        return out
    version = _version(path)
    if version is None:
        out.update(state="broken", detail="It did not report a version, so it may be a different program "
                                          "with the same name or a damaged install.")
        return out
    out.update(installed=True, version=".".join(map(str, version)), compatible=version >= MIN_VERSION)
    if not out["compatible"]:
        out["state"] = "incompatible"
        return out
    who = _whoami(path)
    out["detail"] = who.get("detail", "")
    out["state"] = {"signed_in": "ready", "signed_out": "signed_out", "rejected": "key_rejected",
                    "offline": "offline"}.get(who["state"], "broken")
    out["signed_in"] = {"signed_in": True, "signed_out": False, "rejected": False}.get(who["state"])
    out["reachable"] = {"signed_in": True, "rejected": True, "offline": False}.get(who["state"])
    return out


# --- Installing ---------------------------------------------------------------

def _pipx_holds_community_client() -> bool:
    """Both tools are published as "aai-cli", so pipx can only hold one of them."""
    path, _ = find("aai")
    return bool(path) and f"{os.sep}venvs{os.sep}aai-cli{os.sep}" in os.path.realpath(path)


def install_methods() -> List[Dict[str, Any]]:
    """Ways to install that would work here, best first, each with the exact commands."""
    tools = {name: find(name)[0] for name in ("uv", "pipx", "brew", "git")}
    updating = bool(find("assembly")[0])
    current = os.path.realpath(find("assembly")[0] or "")
    methods = [
        {
            "id": "uv", "name": "uv", "needs": ["uv", "git"], "blocked": "",
            "installs": "The AssemblyAI tool in its own folder, and Python 3.13 if you do not have it.",
            "steps": [["uv", "tool", "install", "--force", "--python", "3.13", PACKAGE]
                      if updating else ["uv", "tool", "install", "--python", "3.13", PACKAGE]],
        },
        {
            "id": "pipx", "name": "pipx", "needs": ["pipx", "git"],
            "blocked": "pipx already holds a community tool with the same package name, and using it here "
                       "would replace that." if _pipx_holds_community_client() else "",
            "installs": "The AssemblyAI tool in its own folder.",
            "steps": [["pipx", "upgrade", "aai-cli"] if updating and "pipx" in current
                      else ["pipx", "install", PACKAGE]],
        },
        {
            "id": "brew", "name": "Homebrew", "needs": ["brew"], "blocked": "",
            "installs": "The AssemblyAI tool and the audio libraries it uses.",
            "steps": [["brew", "tap", "assemblyai/cli", REPO],
                      ["brew", "upgrade" if updating and "Cellar" in current else "install", "assembly"]],
        },
    ]
    for m in methods:
        m["missing"] = [n for n in m["needs"] if not tools[n]]
        m["available"] = not m["missing"] and not m["blocked"]
        m["commands"] = [" ".join(step) for step in m["steps"]]
        m["source"] = REPO
    # Update with whatever installed it, so there are never two copies.
    if updating:
        owner = "brew" if "Cellar" in current else "pipx" if "pipx" in current else "uv" if f"{os.sep}uv{os.sep}" in current else ""
        methods.sort(key=lambda m: m["id"] != owner)
    return methods


def public_methods() -> List[Dict[str, Any]]:
    return [{k: v for k, v in m.items() if k != "steps"} for m in install_methods()]


# --- Jobs -----------------------------------------------------------------------

@dataclass
class Job:
    kind: str  # install or login
    steps: List[List[str]]
    limit: float
    id: str = field(default_factory=lambda: uuid.uuid4().hex)
    status: str = "running"  # running | done | failed | cancelled
    step: int = 0
    lines: List[str] = field(default_factory=list)
    error: Optional[ProviderError] = None
    process: Optional[subprocess.Popen] = None
    started: float = field(default_factory=time.monotonic)

    def public(self) -> Dict[str, Any]:
        out: Dict[str, Any] = {
            "id": self.id, "kind": self.kind, "status": self.status, "step": self.step,
            "steps": [" ".join(s) for s in self.steps], "seconds": int(time.monotonic() - self.started),
            "log": self.lines[-60:],
        }
        if self.error:
            out["error"] = self.error.to_dict()
        return out


_job: Optional[Job] = None
_job_lock = threading.Lock()


def current_job() -> Optional[Dict[str, Any]]:
    return _job.public() if _job else None


def _start(job: Job) -> Dict[str, Any]:
    global _job
    with _job_lock:
        if _job and _job.status == "running":
            raise ProviderError("busy", "Something is already running.", "Wait for it to finish or cancel it.")
        _job = job
    threading.Thread(target=_work, args=(job,), name=f"assemblyai-{job.kind}", daemon=True).start()
    return job.public()


def _work(job: Job) -> None:
    timer = threading.Timer(job.limit, _stop, args=(job, "failed"))
    timer.daemon = True
    timer.start()
    try:
        for index, args in enumerate(job.steps):
            job.step = index
            program = find(args[0])[0]
            if not program:
                raise ProviderError("missing_tool", f"{args[0]} is not installed.", "Choose another way to install.")
            if job.status != "running":
                return
            job.process = subprocess.Popen(
                [program, *args[1:]], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, errors="replace", env=_env(), start_new_session=os.name != "nt",
            )
            if job.status != "running":  # Cancelled between the check above and the start.
                _kill(job.process)
            for line in job.process.stdout or ():
                clean = redact(re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", line).rstrip())
                # The sign-in address holds one-time values. The browser has it, the page does not need it.
                if job.kind == "login":
                    clean = re.sub(r"https?://\S+", "[sign-in link]", clean)
                if clean:
                    job.lines = [*job.lines[-199:], clean]
            code = job.process.wait()
            if job.status != "running":
                return
            if code != 0:
                raise explain_failure(job.kind, "\n".join(job.lines), code)
        job.status = "done"
    except ProviderError as exc:
        if job.status == "running":
            job.error, job.status = exc, "failed"
    except OSError as exc:
        job.error = ProviderError("permission" if isinstance(exc, PermissionError) else "failed",
                                  "The program could not be started.", "Try another way to install.", str(exc)[:200])
        job.status = "failed"
    finally:
        timer.cancel()


def _kill(process: subprocess.Popen) -> None:
    try:
        if os.name == "nt":
            process.terminate()
        else:
            os.killpg(process.pid, signal.SIGTERM)
    except (ProcessLookupError, PermissionError):
        pass


def _stop(job: Job, status: str) -> None:
    if job.status != "running":
        return
    if status == "failed":
        job.error = ProviderError("timeout", "This took too long, so it was stopped.", "Check your connection, then try again.")
    job.status = status
    if job.process and job.process.poll() is None:
        _kill(job.process)


def cancel() -> Optional[Dict[str, Any]]:
    if _job:
        _stop(_job, "cancelled")
    return current_job()


def explain_failure(kind: str, log: str, code: int) -> ProviderError:
    low = log.lower()
    detail = "\n".join(log.splitlines()[-6:])
    rules = [
        (("could not resolve host", "network is unreachable", "failed to connect", "connection refused",
          "timed out", "dns error", "connection reset", "temporary failure in name resolution"),
         "network", "The download could not reach the internet.", "Check your connection, then try again."),
        (("permission denied", "operation not permitted", "eacces", "not writable"),
         "permission", "Your account may not write to the install folder.",
         "Try another way to install. This app never asks for an administrator password."),
        (("no space left", "disk quota"), "disk_full", "Your disk is full.", "Free some space, then try again."),
        (("already seems to be installed", "already installed"), "already_installed",
         "A tool with this package name is already installed this way.", "Check again, or choose another way."),
        (("requires a different python", "requires-python", "no interpreter found"),
         "python_version", "It needs Python 3.12 or newer.", "Install with uv, which brings its own Python."),
        (("command line tools",), "missing_tool", "Apple's command line tools are missing.",
         "Run xcode-select --install in Terminal, then try again."),
    ]
    for words, name, message, hint in rules:
        if any(w in low for w in words):
            return ProviderError(name, message, hint, detail)
    if kind == "login":
        return ProviderError("sign_in_failed", "Sign-in did not finish.",
                             "Try again and complete it in the browser, or use an API key.", detail)
    return ProviderError("failed", "The install did not finish.", "Read the details, then try again or choose another way.",
                         detail or f"exit code {code}")


def start_install(method_id: str) -> Dict[str, Any]:
    method = next((m for m in install_methods() if m["id"] == method_id), None)
    if not method:
        raise ProviderError("bad_request", "That is not a way to install it.")
    if not method["available"]:
        raise ProviderError("unavailable", f"{method['name']} cannot be used here.",
                            method["blocked"] or f"Missing: {', '.join(method['missing'])}.")
    return _start(Job("install", method["steps"], INSTALL_SECONDS))


def _installed() -> str:
    path, _ = find("assembly")
    if not path:
        raise ProviderError("not_installed", "The AssemblyAI tool is not installed.", "Install it first.")
    return path


def start_login() -> Dict[str, Any]:
    _installed()
    return _start(Job("login", [["assembly", "login"]], LOGIN_SECONDS))


def login_with_key(key: str) -> None:
    """Hand a key to the tool on its input, so it is never visible in a process list."""
    if not re.fullmatch(r"[A-Za-z0-9_\-]{16,200}", key):
        raise ProviderError("bad_request", "That does not look like an AssemblyAI key.",
                            "Copy it again from the AssemblyAI dashboard.")
    try:
        done = _run([_installed(), "login", "--with-api-key"], timeout=60, stdin=key)
    except subprocess.TimeoutExpired as exc:
        raise ProviderError("timeout", "AssemblyAI took too long to check the key.", "Try again.") from exc
    if done.returncode != 0:
        detail = redact((done.stderr or done.stdout).strip()[-300:], key)
        if done.returncode == 4 or "reject" in detail.lower() or "invalid" in detail.lower():
            raise ProviderError("invalid_credentials", "AssemblyAI did not accept this key.",
                                "Check that it was copied in full and has not been deleted.", detail)
        raise explain_failure("login", detail, done.returncode)


def logout() -> None:
    done = _run([_installed(), "logout"], timeout=30)
    if done.returncode != 0:
        raise ProviderError("failed", "The AssemblyAI tool could not sign out.", "Run assembly logout in a terminal.",
                            redact(done.stderr.strip()[-300:]))


# --- Transcribing -----------------------------------------------------------------

_FEATURE_FLAGS = {
    "summarization": "--summarization", "sentimentAnalysis": "--sentiment-analysis",
    "entityDetection": "--entity-detection", "keyPhrases": "--auto-highlights",
    "contentModeration": "--content-safety", "topicDetection": "--topic-detection",
}


def transcribe_audio(file_bytes: Optional[bytes], audio_url: Optional[str], **options: Any) -> Dict[str, Any]:
    """Transcribe audio held in memory, or at a public web address."""
    if file_bytes is None:
        if not re.match(r"https?://", audio_url or ""):
            raise ProviderError("bad_request", "Choose an audio or video file first.")
        return transcribe(audio_url or "", **options)
    fd, path = tempfile.mkstemp(prefix="mlh-audio-")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(file_bytes)
        return transcribe(path, **options)
    finally:
        os.remove(path)


def transcribe(source: str, language: str = "auto", speaker_labels: bool = False,
               features: Optional[Dict[str, bool]] = None) -> Dict[str, Any]:
    """Run the signed-in tool. The audio is uploaded to AssemblyAI."""
    args = [_installed(), "transcribe", source, "--json"]
    args += [flag for name, flag in _FEATURE_FLAGS.items() if (features or {}).get(name)]
    if speaker_labels:
        args.append("--speaker-labels")
    if language and language != "auto":
        if not re.fullmatch(r"[a-z]{2,3}(_[a-z]{2})?", language):
            raise ProviderError("bad_request", "That language code is not valid.")
        args += ["--language-code", language]
    else:
        args.append("--language-detection")
    try:
        done = _run(args, timeout=60 * 60)
    except subprocess.TimeoutExpired as exc:
        raise ProviderError("timeout", "AssemblyAI took more than an hour, so it was stopped.", "Try again.") from exc
    if done.returncode == 4:
        raise ProviderError("invalid_credentials", "The AssemblyAI tool is no longer signed in.",
                            "Sign in again in Settings, under Transcription.")
    try:
        data = json.loads(done.stdout) if done.returncode == 0 else None
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ProviderError("failed", "AssemblyAI could not transcribe this file.", "Try again.",
                            redact(done.stderr.strip()[-400:]))
    return data
