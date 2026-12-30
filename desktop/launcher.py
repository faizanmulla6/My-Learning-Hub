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

def read_app_port(app_dir: str) -> int:
    env_p = (os.environ.get("APP_PORT") or "").strip()
    if env_p.isdigit() and 1 <= int(env_p) <= 65535:
        return int(env_p)
    port_file = os.path.join(app_dir, "port.txt")
    if os.path.isfile(port_file):
        try:
            with open(port_file, encoding="utf-8-sig") as f:
                raw = f.read().strip()
                if raw.isdigit() and 1 <= int(raw) <= 65535:
                    return int(raw)
        except Exception:
            pass
    return 5001


def show_error(msg: str) -> None:
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, msg, "My Learning Hub", 0x10)
    except Exception:
        pass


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


def server_is_up(health_url: str) -> bool:
    try:
        with urllib.request.urlopen(health_url, timeout=1.5) as resp:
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
    return ""


def start_backend(app_dir: str, port: int) -> bool:
    app_py = os.path.join(app_dir, "server", "app.py")
    if not os.path.isfile(app_py):
        show_error(f"Backend file not found:\n{app_py}")
        return False
    py = find_python(app_dir)
    if not py:
        show_error(
            "Python 3 was not found on this computer.\n"
            "Install Python from https://www.python.org/downloads/ (check 'Add to PATH') and try again."
        )
        return False
    env = os.environ.copy()
    env["APP_PORT"] = str(port)
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000) | getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
    try:
        subprocess.Popen(
            [py, app_py],
            cwd=app_dir,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            creationflags=creationflags,
        )
        return True
    except Exception as exc:
        show_error(f"Failed to start My Learning Hub server:\n{exc}")
        return False


def open_app_window(app_url: str) -> None:
    candidates = [
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    ]
    for browser in candidates:
        if os.path.isfile(browser):
            subprocess.Popen(
                [browser, f"--app={app_url}", "--window-size=1360,860"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
    webbrowser.open(app_url)


def main() -> None:
    app_dir = get_app_dir()
    port = read_app_port(app_dir)
    app_url = f"http://127.0.0.1:{port}"
    health_url = f"{app_url}/api/health"
    if not server_is_up(health_url):
        if not start_backend(app_dir, port):
            return
        started = False
        for _ in range(40):
            if server_is_up(health_url):
                started = True
                break
            time.sleep(0.35)
        if not started:
            show_error(
                f"My Learning Hub server did not respond on {app_url}.\n"
                "Try running start.bat in the install folder to check for error messages."
            )
            return
    open_app_window(app_url)


if __name__ == "__main__":
    main()
