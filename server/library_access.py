"""What someone needs to copy to let Claude read this library, with this computer's real paths."""

import importlib.util
import json
import os
import platform
import shlex
import subprocess
import sys
from typing import Any, Dict, List

from db import BASE_DIR, DATA_DIR

NAME = "learning-hub"
_CONFIG = {
    "Darwin": "~/Library/Application Support/Claude/claude_desktop_config.json",
    "Windows": r"%APPDATA%\Claude\claude_desktop_config.json",
}


def _python() -> str:
    """pythonw.exe runs the Windows app without a window, but it cannot talk over standard output."""
    folder, name = os.path.split(sys.executable)
    plain = os.path.join(folder, "python.exe")
    return plain if name.lower() == "pythonw.exe" and os.path.isfile(plain) else sys.executable


def _shown(parts: List[str]) -> str:
    return subprocess.list2cmdline(parts) if platform.system() == "Windows" else shlex.join(parts)


def connection_details(account: int) -> Dict[str, Any]:
    python = _python()
    args = [os.path.join(BASE_DIR, "server", "library_mcp.py"), "--library", DATA_DIR]
    if account != 1:
        args += ["--account", str(account)]
    requirements = os.path.join(BASE_DIR, "requirements-mcp.txt")
    if importlib.util.find_spec("pip"):
        install = [python, "-m", "pip", "install", "-r", requirements]
    else:  # Environments made by uv have no pip.
        install = ["uv", "pip", "install", "--python", python, "-r", requirements]
    return {
        "python_ok": sys.version_info >= (3, 11),
        "installed": importlib.util.find_spec("mcp") is not None,
        "install_command": _shown(install),
        "claude_code": _shown(["claude", "mcp", "add", "--transport", "stdio", "--scope", "user", NAME, "--", python, *args]),
        "claude_desktop": json.dumps({"mcpServers": {NAME: {"command": python, "args": args}}}, indent=2, ensure_ascii=False),
        "desktop_file": _CONFIG.get(platform.system(), ""),
    }
