"""Inspect the fork app's page on the TV through the WebView debugging socket.

Needs a personal-fork build (it enables WebView debugging) and adb. The socket
lives in the TV's abstract namespace and is reached through `adb forward`, so
nothing is opened towards the LAN. Keys are still injected with `input keyevent`
from tv_drive.py; this tool only reads page state and takes screenshots.

Usage:
  python -I tv_probe.py [--pkg rocks.aston.hongguotv.mpv.fork] [--port N] <command> [args]

--port defaults to an OS-chosen free local port (Windows with Hyper-V reserves ranges).

Commands:
  pages                      list debuggable pages
  state                      mode, cinema/controls flags, visible pages, focus target, video
  eval "<js expression>"     evaluate in the page (promises are awaited), print JSON
  shot <file.png> [--scale 0.5]
                             screenshot taken by the page itself
  console [sec]              print console messages and uncaught exceptions for sec seconds
  keytime <KEY>[@n]          install a tracer, inject the key n times, report per-key latency
                             and main-thread time (milliseconds)

The tracer wraps window.HongguoTV.remoteKey (up/down arrive through that bridge,
not as DOM key events) and records DOM keydown and focusin with
performance.now(). Latency is measured inside the page: from the moment the key
reaches the page to the first focus change it causes.
"""
import base64
import json
import os
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.parse
import urllib.request

ADB = os.environ.get("ADB") or shutil.which("adb") or r"C:\Users\hkysj\platform-tools\adb.exe"
SERIAL = os.environ.get("TV_SERIAL", "192.168.31.123:5555")
KEYS = {"UP": 19, "DOWN": 20, "LEFT": 21, "RIGHT": 22, "OK": 23, "ENTER": 66, "BACK": 4, "MENU": 82}

STATE_JS = r"""(function () {
  function desc(el) {
    if (!el) return null;
    var r = el.getBoundingClientRect();
    var cls = typeof el.className === 'string' ? el.className : '';
    return {
      tag: el.tagName.toLowerCase(), id: el.id || undefined,
      cls: cls.split(/\s+/).filter(Boolean).slice(0, 6).join(' ') || undefined,
      action: el.getAttribute('data-action') || undefined, focus: el.getAttribute('data-focus') || undefined,
      text: (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30) || el.getAttribute('aria-label') || undefined,
      box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      shown: r.width > 0 && r.height > 0
    };
  }
  var shell = document.querySelector('.app-shell');
  var pages = Array.prototype.filter.call(document.querySelectorAll('.page-workspace'), function (p) {
    return !p.classList.contains('is-hidden');
  }).map(function (p) { return p.id; });
  var marked = Array.prototype.map.call(document.querySelectorAll('.is-focused'), function (el) {
    return (el.id || el.className || el.tagName).toString().slice(0, 50);
  });
  var video = document.getElementById('hero-video');
  return {
    mode: shell && shell.dataset.mode,
    cinema: !!(shell && shell.classList.contains('is-cinema')),
    controlsHidden: !!(shell && shell.classList.contains('is-controls-hidden')),
    shellClasses: shell && shell.className,
    visiblePages: pages,
    marked: marked,
    active: desc(document.activeElement),
    video: video ? {src: !!video.getAttribute('src'), paused: video.paused, t: Math.round(video.currentTime || 0),
                    d: Math.round(video.duration || 0), ready: video.readyState} : null,
    viewport: [innerWidth, innerHeight], dpr: devicePixelRatio
  };
})()"""

TRACER_JS = r"""(function () {
  if (!window.HongguoTV || typeof window.HongguoTV.remoteKey !== 'function') return 'page not ready';
  if (!window.__probeInstalled) {
    window.__probeInstalled = true;
    window.__probeEvents = [];
    var log = function (kind, detail) { window.__probeEvents.push({t: performance.now(), kind: kind, detail: detail}); };
    var orig = window.HongguoTV.remoteKey;
    window.HongguoTV.remoteKey = function (code, repeat) { log('remoteKey', code + (repeat ? 'r' : '')); return orig.apply(this, arguments); };
    document.addEventListener('keydown', function (e) { log('keydown', (e.key || '') + '/' + e.keyCode + (e.repeat ? 'r' : '')); }, true);
    document.addEventListener('focusin', function (e) {
      var el = e.target;
      log('focusin', (el.id || el.getAttribute('data-action') || el.getAttribute('data-focus') || (typeof el.className === 'string' ? el.className.split(/\s+/)[0] : '') || el.tagName) + '');
    }, true);
    document.addEventListener('click', function (e) { log('click', (e.target.id || e.target.getAttribute('data-action') || '') + ''); }, true);
  }
  window.__probeEvents.length = 0;
  return 'traced';
})()"""


class WebSocket:
    """Minimal RFC 6455 client for the DevTools protocol (text frames only)."""

    def __init__(self, url):
        u = urllib.parse.urlsplit(url)
        self.sock = socket.create_connection((u.hostname, u.port), timeout=60)
        key = base64.b64encode(os.urandom(16)).decode()
        path = u.path + ("?" + u.query if u.query else "")
        self.sock.sendall((f"GET {path} HTTP/1.1\r\nHost: {u.hostname}:{u.port}\r\nUpgrade: websocket\r\n"
                           f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        head = b""
        while b"\r\n\r\n" not in head:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise ConnectionError("closed during handshake")
            head += chunk
        first, _, rest = head.partition(b"\r\n\r\n")
        if b" 101 " not in first.split(b"\r\n")[0]:
            raise ConnectionError(first.decode("utf-8", "replace")[:200])
        self.buf = rest

    def _read(self, n):
        while len(self.buf) < n:
            chunk = self.sock.recv(min(1 << 20, max(65536, n - len(self.buf))))
            if not chunk:
                raise ConnectionError("closed")
            self.buf += chunk
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def send(self, text):
        data = text.encode()
        n = len(data)
        header = bytearray([0x81])
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", n)
        mask = os.urandom(4)
        header += mask
        self.sock.sendall(bytes(header) + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def recv(self):
        message = b""
        while True:
            b1, b2 = self._read(2)
            fin, opcode = b1 & 0x80, b1 & 0x0F
            n = b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            mask = self._read(4) if b2 & 0x80 else None
            payload = self._read(n)
            if mask:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if opcode == 0x9:  # ping
                continue
            if opcode == 0x8:
                raise ConnectionError("closed by peer")
            message += payload
            if fin:
                return message.decode("utf-8", "replace")


class Page:
    def __init__(self, pkg, port, base_url=None):
        if base_url:
            # Direct endpoint (self-test with a local echo server); skips adb.
            with urllib.request.urlopen(base_url + "/json", timeout=10) as r:
                self.targets, self.port, self.pid = json.load(r), None, None
            self.ws = WebSocket(next(t["webSocketDebuggerUrl"] for t in self.targets if t.get("type") == "page"))
            self.seq, self.events = 0, []
            return
        if port == 0:
            # Windows with Hyper-V reserves port ranges; let the OS pick one that is free.
            with socket.socket() as probe:
                probe.bind(("127.0.0.1", 0))
                self.port = port = probe.getsockname()[1]
        subprocess.run([ADB, "connect", SERIAL], capture_output=True, timeout=30)
        ps = subprocess.run([ADB, "-s", SERIAL, "shell", "ps -A | grep -E ' hongguo|aston' | awk '{print $1, $2, $9}'"],
                            capture_output=True, text=True, timeout=30).stdout
        rows = [l.split() for l in ps.replace("\r", "").splitlines() if l.strip()]
        # The core runs as the app's own uid: take the uid of the package process.
        app_uid = next((r[0] for r in rows if len(r) == 3 and r[2] == pkg), None)
        pids = [r[1] for r in rows if len(r) == 3 and app_uid and r[0] == app_uid] if app_uid else []
        if not pids:
            raise SystemExit(f"no process of {pkg} is running (found: {rows})")
        for pid in pids:
            subprocess.run([ADB, "-s", SERIAL, "forward", f"tcp:{port}", f"localabstract:webview_devtools_remote_{pid}"], capture_output=True, timeout=30)
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=10) as r:
                    targets = json.load(r)
                if targets:
                    self.pid, self.port, self.targets = pid, port, targets
                    break
            except Exception:
                continue
        else:
            raise SystemExit("no WebView debugging socket answered; is this a personal-fork build (FORK_BUILD)?")
        self.ws = WebSocket(next(t["webSocketDebuggerUrl"] for t in self.targets if t.get("type") == "page"))
        self.seq = 0
        self.events = []

    def close(self):
        try:
            self.ws.sock.close()
        except OSError:
            pass
        if self.port and self.pid is not None:
            subprocess.run([ADB, "-s", SERIAL, "forward", "--remove", f"tcp:{self.port}"], capture_output=True, timeout=30)

    def call(self, method, params=None):
        self.seq += 1
        self.ws.send(json.dumps({"id": self.seq, "method": method, "params": params or {}}))
        while True:
            message = json.loads(self.ws.recv())
            if message.get("id") == self.seq:
                if "error" in message:
                    raise RuntimeError(f"{method}: {message['error']}")
                return message.get("result", {})
            self.events.append(message)

    def evaluate(self, expression):
        result = self.call("Runtime.evaluate", {"expression": expression, "awaitPromise": True, "returnByValue": True})
        if "exceptionDetails" in result:
            raise RuntimeError(json.dumps(result["exceptionDetails"], ensure_ascii=False)[:600])
        return result.get("result", {}).get("value")

    def shot(self, path, scale):
        self.call("Page.enable")
        width, height = self.evaluate("[innerWidth, innerHeight]")
        result = self.call("Page.captureScreenshot", {"format": "png", "clip": {"x": 0, "y": 0, "width": width, "height": height, "scale": scale}})
        with open(path, "wb") as f:
            f.write(base64.b64decode(result["data"]))

    def metrics(self):
        self.call("Performance.enable")
        return {m["name"]: m["value"] for m in self.call("Performance.getMetrics")["metrics"]}


def fmt(value):
    return json.dumps(value, indent=1, ensure_ascii=False)


def state_line(s):
    """One readable line: where the page is and what has focus."""
    a, video, parts = s.get("active") or {}, s.get("video") or {}, [
        f"mode={s.get('mode')}", f"cinema={s.get('cinema')}", f"controlsHidden={s.get('controlsHidden')}",
        f"pages={s.get('visiblePages')}", f"marked={s.get('marked')}"]
    if a:
        parts.append("active=" + "#".join(x for x in (a.get("tag"), a.get("id")) if x)
                     + (("." + a["cls"]) if a.get("cls") else "")
                     + "".join(f" [{k}={a[k]}]" for k in ("action", "focus", "text") if a.get(k))
                     + f" box={a.get('box')} shown={a.get('shown')}")
    if video:
        parts.append(f"video=src:{video.get('src')} paused:{video.get('paused')} "
                     f"t={video.get('t')}/{video.get('d')} ready={video.get('ready')}")
    return " | ".join(str(p) for p in parts)


def main():
    argv = sys.argv[1:]
    pkg, port, base_url = "rocks.aston.hongguotv.mpv.fork", 0, None
    while argv and argv[0].startswith("--"):
        if argv[0] == "--pkg":
            pkg = argv[1]
        elif argv[0] == "--port":
            port = int(argv[1])
        elif argv[0] == "--url":
            base_url = argv[1].rstrip("/")
        argv = argv[2:]
    if not argv:
        sys.exit(__doc__)
    command, args = argv[0], argv[1:]
    if command == "pages":
        page = Page(pkg, port, base_url)
        try:
            for t in page.targets:
                print(f"{t.get('type'):8} {t.get('title', '')[:40]:40} {t.get('url', '')[:60]}")
        finally:
            page.close()
        return
    if command == "keytime":
        name, _, count = args[0].partition("@")
        count = int(count) if count else 1
        code = KEYS.get(name) or int(name)
        page = Page(pkg, port, base_url)
        try:
            print(page.evaluate(TRACER_JS))
            before = page.metrics()
            t0 = time.time()
            subprocess.run([ADB, "-s", SERIAL, "shell", "; ".join([f"input keyevent {code}"] * count)], capture_output=True, timeout=60)
            wall = time.time() - t0
            time.sleep(1.0)
            after = page.metrics()
            events = page.evaluate("window.__probeEvents.splice(0)")
        finally:
            page.close()
        keys = [e for e in events if e["kind"] in ("remoteKey", "keydown")]
        focuses = [e for e in events if e["kind"] == "focusin"]
        print(f"{count} x {name}: wall {wall:.2f}s ({wall / max(1, count) * 1000:.0f} ms per press incl. input spawn)")
        for k in keys:
            nxt = next((f for f in focuses if f["t"] > k["t"]), None)
            print(f"  {k['kind']:9} {k['detail']:10} -> first focus change +{(nxt['t'] - k['t']) if nxt else float('nan'):7.1f} ms  {nxt['detail'] if nxt else '(no focus change)'}")
        per = max(1, len(keys))
        for mname in ("TaskDuration", "ScriptDuration", "LayoutDuration", "RecalcStyleDuration"):
            if mname in before:
                print(f"  {mname:19} {(after[mname] - before[mname]) * 1000 / per:7.1f} ms per key")
        return
    if command == "console":
        page = Page(pkg, port, base_url)
        try:
            page.call("Runtime.enable")
            page.call("Log.enable")
            time.sleep(float(args[0]) if args else 5.0)
            for message in page.events:
                method, params = message.get("method", ""), message.get("params", {})
                if method == "Runtime.consoleAPICalled":
                    text = " ".join(str(a.get("value", a.get("description", "")))[:160] for a in params.get("args", []))
                    print(f"  console.{params.get('type')}: {text}")
                elif method == "Runtime.exceptionThrown":
                    details = params.get("exceptionDetails", {})
                    print(f"  EXCEPTION: {json.dumps(details.get('exception', details), ensure_ascii=False)[:300]}")
                elif method == "Log.entryAdded":
                    entry = params.get("entry", {})
                    print(f"  log.{entry.get('level')}: {entry.get('text', '')[:200]}")
        finally:
            page.close()
        return
    page = Page(pkg, port, base_url)
    try:
        if command == "state":
            value = page.evaluate(STATE_JS)
            print(state_line(value) if "--line" in args else fmt(value))
        elif command == "eval":
            print(fmt(page.evaluate(args[0])))
        elif command == "shot":
            scale = float(args[args.index("--scale") + 1]) if "--scale" in args else 0.5
            target = args[0]
            page.shot(target, scale)
            print(f"shot -> {target} ({os.path.getsize(target) // 1024} KB, scale {scale})")
        else:
            sys.exit(__doc__)
    finally:
        page.close()


if __name__ == "__main__":
    main()
