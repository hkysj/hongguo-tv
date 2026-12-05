"""Walk the fork app on the TV: press keys, then capture a picture and the page state.

Usage:
  python -I tv_walk.py --out <dir> [--settle 0.6] [--no-shot] [--pkg rocks.aston.hongguotv.mpv.fork] <step> [<step> ...]

Each step is  name:KEY,KEY@n,+seconds
  - keys are pressed left to right (names as in tv_drive.py: UP DOWN LEFT RIGHT OK BACK MENU;
    a bare number is an Android key code)
  - KEY@n presses that key n times
  - +N waits N extra seconds before the capture (page loads, playback start)
For every step it writes <dir>/NN-name.jpg (960x540, whole screen incl. video) and
prints one line with the page mode, the focused element and the video state, read
at the same moment as the picture through the WebView debugging socket.

Two facts about this app and this TV shape the timing:
  - the app hides its playback controls 4 s after the last key press and throws
    focus back to the video, so consecutive steps must stay under ~3.5 s or the
    walk measures the auto-hide instead of the key that was meant to be tested;
  - the TV's `screencap` blocks for ~3.5 s but grabs its frame at the start of
    the call (the page's own screenshot command never answers on this WebView).
So keys go out first, the state is read ~0.3 s after the capture starts, and the
slow rest of the capture plus the downscaling run in a background thread while
the next step's keys are already being sent.

Before the first step it checks that the fork app is the foreground window, so the
keys cannot land in some other app.
"""
import re
import struct
import subprocess
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tv_probe  # noqa: E402  (same directory; safe to import since main() is guarded)

HERE = Path(__file__).resolve().parent
PKG = "rocks.aston.hongguotv.mpv.fork"
ADB = tv_probe.ADB
SERIAL = tv_probe.SERIAL

argv = sys.argv[1:]
opts = {"--out": None, "--settle": "0.6", "--pkg": PKG}
want_shot = "--no-shot" not in argv
argv = [a for a in argv if a != "--no-shot"]
steps = []
i = 0
while i < len(argv):
    if argv[i] in opts:
        opts[argv[i]] = argv[i + 1]
        i += 2
    else:
        steps.append(argv[i])
        i += 1
if not opts["--out"] or not steps:
    sys.exit(__doc__)
out = Path(opts["--out"])
out.mkdir(parents=True, exist_ok=True)


def adb(*args, timeout=90):
    return subprocess.run([ADB, "-s", SERIAL, *args], capture_output=True, timeout=timeout)


def code(name):
    return name if name.isdigit() else str(tv_probe.KEYS[name])


def capture(target, state):
    """Whole-screen picture (frame is grabbed at the start), then downscale."""
    raw = adb("exec-out", "screencap", "-p").stdout
    start = raw.find(b"\x89PNG\r\n\x1a\n")
    if start < 0 or not raw.rstrip().endswith(b"IEND\xaeB`\x82"):
        state["shot"] = "screencap failed"
        return
    png = target.with_suffix(".png")
    png.write_bytes(raw[start:])
    width, height = struct.unpack(">II", raw[start + 16:start + 24])
    shrunk = subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HERE / "shrink.ps1"),
         "-Src", str(png), "-Dst", str(target), "-W", str(width // 2), "-H", str(height // 2)],
        capture_output=True, timeout=90)
    png.unlink()
    if shrunk.returncode != 0 or not target.exists():
        state["shot"] = "downscale failed"


focus = adb("shell", "dumpsys window | grep -E 'mCurrentFocus'").stdout.decode("utf-8", "replace")
if opts["--pkg"] + "/" not in focus:
    sys.exit(f"the fork app is not in the foreground; refusing to send keys:\n{focus.strip()[:300]}")
adb("connect", SERIAL)
page = tv_probe.Page(opts["--pkg"], 0)
existing = len(list(out.glob("[0-9][0-9]-*.jpg")))
previous = None
workers = []
try:
    for n, step in enumerate(steps, start=existing + 1):
        name, _, spec = step.partition(":")
        name = re.sub(r"[^A-Za-z0-9_-]+", "-", name) or "step"
        extra, settle = 0.0, float(opts["--settle"])
        pressed = []
        for token in (spec or "").split(","):
            if not token:
                continue
            if token.startswith("+"):
                extra = float(token[1:])
            else:
                key, _, count = token.partition("@")
                pressed += [key] * (int(count) if count else 1)
        t0 = time.time()
        for key in pressed:
            adb("shell", "input", "keyevent", code(key))
            time.sleep(0.2)
        time.sleep(settle + extra)
        if want_shot:
            if previous is not None and previous.is_alive():
                previous.join()      # the TV captures one picture at a time; after the keys, never before
            shared = {}
            previous = threading.Thread(target=capture, args=(out / f"{n:02d}-{name}.jpg", shared))
            previous.start()
            workers.append(previous)
            time.sleep(0.3)
        try:
            state = tv_probe.state_line(page.evaluate(tv_probe.STATE_JS))
        except (ConnectionError, OSError, RuntimeError) as e:
            state = f"(page not reachable: {type(e).__name__})"
        if want_shot:
            time.sleep(0.7)
            state += f"  | shot: {shared.get('shot', 'ok')}"
        print(f"{n:02d} {name}: {' '.join(pressed) or '(no keys)'}  [{time.time() - t0:.1f}s]")
        print(f"   {state[:1000]}")
finally:
    page.close()
    for w in workers:
        w.join()
