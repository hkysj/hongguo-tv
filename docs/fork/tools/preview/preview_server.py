"""Preview helper (not part of the repo): serve the fork's UI folder for headless Edge.

Serves the UI directory as the Go core would (absolute /app.css, /app.js ...), plus
  /__preview?state=<name>&focus=<n>&focus2=<n>&debug=1
      a same-origin wrapper (wrapper.html, read for every request, so it can be edited
      while this runs) that puts the page into a state so a static screenshot or a DOM
      dump has something to look at. Every parameter is passed on to the wrapper.
  /api/v1/account
      answered with a stand-in status while the wrapper asked for is one of the 我的
      states (state starting with tvme or me: logged in, logged out with meout, logged
      out with the QR login offered with meqr). The page asks for its account as soon
      as it starts, before any script of the wrapper can get a word in, so the answer
      has to come from here.

Usage:  python -I preview_server.py <ui-dir>        (prints PORT=<n>, serves forever)
"""
import functools
import json
import sys
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent

# What the Go core would answer to GET /api/v1/account, in the shape the page reads
# ({ok: true, data: ...} is put around it below).
ACCOUNT = {
    "me": {"logged_in": True, "phase": "phone", "profile": {"name": "红果用户", "phone": "138****0000"},
           "sync": {"state": "idle", "pending": 0}, "guest_history": {"total": 11, "available": 3}, "qr_login_available": False},
    "meout": {"logged_in": False, "phase": "phone", "profile": None, "sync": {"state": "local"},
              "guest_history": {"total": 0, "available": 0}, "qr_login_available": False},
    "meqr": {"logged_in": False, "phase": "phone", "profile": None, "sync": {"state": "local"},
             "guest_history": {"total": 0, "available": 0}, "qr_login_available": True},
}


class Handler(SimpleHTTPRequestHandler):
    # The status /api/v1/account answers with, or None when the page is on its own.
    account = None

    def do_GET(self):
        if self.path.startswith("/__preview"):
            # Every query parameter reaches the wrapper: numbers stay numbers.
            options = {"state": "home", "focus": -1, "focus2": -1, "debug": 0}
            for part in self.path.split("?")[-1].split("&"):
                key, _, value = part.partition("=")
                if value:
                    options[key] = int(value) if value.isdigit() else urllib.parse.unquote_plus(value)
            state = str(options["state"])
            kind = ("meqr" if "meqr" in state else "meout" if "meout" in state else "me") if state.startswith("tvme") or state.startswith("me") else ""
            Handler.account = ACCOUNT.get(kind)
            template = (HERE / "wrapper.html").read_text(encoding="utf-8")
            filled = template % {"params": json.dumps(options), "debug": options["debug"]}
            body = filled.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.split("?")[0] == "/api/v1/account" and Handler.account is not None:
            body = json.dumps({"ok": True, "data": Handler.account}, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

    def log_message(self, *args):
        pass


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    ui = Path(sys.argv[1]).resolve()
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ui)))
    print(f"PORT={server.server_address[1]}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
