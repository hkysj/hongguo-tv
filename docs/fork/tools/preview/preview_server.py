"""Preview helper (not part of the repo): serve the fork's UI folder for headless Edge.

Serves the UI directory as the Go core would (absolute /app.css, /app.js ...), plus
  /__preview?state=<name>&focus=<n>&focus2=<n>&debug=1
      a same-origin wrapper (wrapper.html, read for every request, so it can be edited
      while this runs) that puts the page into a state so a static screenshot or a DOM
      dump has something to look at. Every parameter is passed on to the wrapper.

Usage:  python -I preview_server.py <ui-dir>        (prints PORT=<n>, serves forever)
"""
import functools
import json
import sys
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/__preview"):
            # Every query parameter reaches the wrapper: numbers stay numbers.
            options = {"state": "home", "focus": -1, "focus2": -1, "debug": 0}
            for part in self.path.split("?")[-1].split("&"):
                key, _, value = part.partition("=")
                if value:
                    options[key] = int(value) if value.isdigit() else urllib.parse.unquote_plus(value)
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
