"""Shared test setup. Import this first: it points the app at a throwaway library."""

import json
import os
import stat
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SERVER_DIR = os.path.join(ROOT, "server")
if SERVER_DIR not in sys.path:
    sys.path.insert(0, SERVER_DIR)

if "LEARNING_HUB_DATA_DIR" not in os.environ:
    _folder = tempfile.TemporaryDirectory(prefix="mlh-tests-")
    os.environ["LEARNING_HUB_DATA_DIR"] = _folder.name

# Keys on the developer's machine must never be used by a test.
for _name in list(os.environ):
    if _name.endswith("_API_KEY") or _name.startswith("AWS_"):
        os.environ.pop(_name)
os.environ["AWS_EC2_METADATA_DISABLED"] = "true"
os.environ["AWS_CONFIG_FILE"] = os.environ["AWS_SHARED_CREDENTIALS_FILE"] = os.devnull


class FakeServer:
    """A real HTTP server on this computer that plays back canned answers."""

    def __init__(self, routes):
        self.routes, self.seen = routes, []
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def _answer(self):
                size = int(self.headers.get("Content-Length") or 0)
                raw = self.rfile.read(size)
                fake.seen.append({
                    "method": self.command, "path": self.path, "headers": dict(self.headers),
                    "json": json.loads(raw) if raw else None,
                })
                status, body, *extra = fake.routes.get(self.path.split("?")[0], (404, {"error": "no route"}))
                data = body.encode() if isinstance(body, str) else json.dumps(body).encode()
                self.send_response(status)
                for name, value in (extra[0] if extra else {}).items():
                    self.send_header(name, value)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            do_GET = do_POST = _answer

            def log_message(self, *_args):
                pass

        self.http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.http.server_port}"

    def __enter__(self):
        threading.Thread(target=self.http.serve_forever, args=(0.02,), daemon=True).start()
        return self

    def __exit__(self, *_exc):
        self.http.shutdown()
        self.http.server_close()


def sse(*events):
    return "".join(f"data: {e if isinstance(e, str) else json.dumps(e)}\n\n" for e in events)


def write_program(folder, name, script):
    path = os.path.join(folder, name)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("#!/bin/sh\n" + script)
    os.chmod(path, os.stat(path).st_mode | stat.S_IXUSR)
    return path
