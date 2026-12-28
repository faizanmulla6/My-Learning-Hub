"""My Learning Hub — Native Windows Desktop App Launcher.

Starts the local Flask backend silently (no console window) and opens
the app in a clean standalone Edge/Chrome app window (no tabs / URL bar).
"""
import os
import shutil
import subprocess
import sys
import time
import urllib.request
import webbrowser

APP_URL = "http://127.0.0.1:5001"
HEALTH_URL = f"{APP_URL}/api/settings"


def get_app_dir() -> str:
    if getattr(sys, "frozen", False):
        exe_dir = os.path.dirname(os.path.abspath(sys.executable))
        # Support running from <root>\dist\MyLearningHub.exe OR <root>\MyLearningHub.exe
        if os.path.isfile(os.path.join(exe_dir, "server", "app.py")):
            return exe_dir
        parent = os.path.dirname(exe_dir)
        if os.path.isfile(os.path.join(parent, "server", "app.py")):
            return parent
        return exe_dir
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def server_is_up() -> bool:
    try:
        with urllib.request.urlopen(HEALTH_URL, timeout=1.5) as resp:
            return resp.status == 200
    except Exception:
        return False


def find_python(app_dir: str) -> str:
    venv_pyw = os.path.join(app_dir, ".venv", "Scripts", "pythonw.exe")
    if os.path.isfile(venv_pyw):
        return venv_pyw
    venv_py = os.path.join(app_dir, ".venv", "Scripts", "python.exe")
    if os.path.isfile(venv_py):
        return venv_py
    for name in ("pythonw", "python"):
        found = shutil.which(name)
        if found:
            return found
    return "python"


def start_backend(app_dir: str) -> None:
    app_py = os.path.join(app_dir, "server", "app.py")
    if not os.path.isfile(app_py):
        return
    py = find_python(app_dir)
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000) | getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
    subprocess.Popen(
        [py, app_py],
        cwd=app_dir,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        creationflags=creationflags,
    )


def open_app_window() -> None:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for browser in candidates:
        if os.path.isfile(browser):
            subprocess.Popen(
                [browser, f"--app={APP_URL}", "--window-size=1360,860"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
    webbrowser.open(APP_URL)


def main() -> None:
    app_dir = get_app_dir()
    if not server_is_up():
        start_backend(app_dir)
        for _ in range(40):
            if server_is_up():
                break
            time.sleep(0.35)
    open_app_window()


if __name__ == "__main__":
    main()
