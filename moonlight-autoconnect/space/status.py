import json
import os
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

LOGS = {
    "sunshine": "/tmp/sunshine.log",
    "desktop": "/tmp/xfce.log",
    "display": "/tmp/xvfb.log",
}

def running(name):
    result = subprocess.run(["pgrep", "-x", name], capture_output=True, text=True)
    return result.returncode == 0

def listeners():
    result = subprocess.run(["ss", "-lntup"], capture_output=True, text=True)
    return result.stdout

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/status":
            data = {
                "linux": "Ubuntu 24.04 container",
                "desktop": running("xfce4-session"),
                "xvfb": running("Xvfb"),
                "sunshine": running("sunshine"),
                "sunshine_admin_local": "47990" in listeners(),
                "listeners": listeners(),
                "moonlight_direct": "not_exposed_by_hugging_face_spaces",
                "note": "This test starts Sunshine inside the Space. Hugging Face Spaces exposes the web app port, not Sunshine's required raw UDP/TCP streaming ports."
            }
            body = json.dumps(data, indent=2).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/api/logs":
            body = {}
            for name, filename in LOGS.items():
                try:
                    body[name] = Path(filename).read_text(errors="replace")[-12000:]
                except Exception as exc:
                    body[name] = str(exc)
            raw = json.dumps(body, indent=2).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        self.send_error(404)

    def log_message(self, fmt, *args):
        print(fmt % args, flush=True)

ThreadingHTTPServer(("127.0.0.1", 7861), Handler).serve_forever()
