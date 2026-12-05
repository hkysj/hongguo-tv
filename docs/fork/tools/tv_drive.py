"""Drive the TV over ADB for remote-control acceptance walks (keys + screenshots).

Usage:
  python -I tv_drive.py --out <dir> [--serial 192.168.31.123:5555] [--gap 0.4] <step> [<step> ...]

Steps:
  key:<NAME>[@<n>]     press a key n times (default 1).  Names as Android names
                       or codes: UP DOWN LEFT RIGHT OK(=DPAD_CENTER) ENTER BACK MENU
                       MEDIA_PLAY_PAUSE HOME ...
  hold:<NAME>          long press (down, repeat, up) via `input keyevent --longpress`
  sleep:<sec>          wait
  shot:<name>          screenshot -> <out>/<seq>-<name>.png
  tap:<x>,<y>          tap (touch input; the app is mostly non-touch, use keys)
  swipe:<x1>,<y1>,<x2>,<y2>,<ms>
  text:<str>           type text
  focus                print the focused window / resumed activity
  launch:<pkg>         start an installed package's launcher activity
  keys:<sec>           record raw remote events for <sec> seconds (getevent), decoded

Keys are injected with `input keyevent`, which produces the same KeyEvent codes a
Bluetooth remote produces. It does NOT reproduce the remote's own repeat rate.
Screenshots are taken with `screencap` over `exec-out`; nothing is written on the TV.
"""
import re
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ADB = os.environ.get("ADB") or shutil.which("adb") or r"C:\Users\hkysj\platform-tools\adb.exe"
NAMES = {
    "UP": 19, "DOWN": 20, "LEFT": 21, "RIGHT": 22, "OK": 23, "CENTER": 23, "ENTER": 66, "BACK": 4,
    "MENU": 82, "HOME": 3, "MEDIA_PLAY_PAUSE": 85, "MEDIA_PLAY": 126, "MEDIA_PAUSE": 127,
    "MEDIA_FAST_FORWARD": 90, "MEDIA_REWIND": 89, "VOLUME_UP": 24, "VOLUME_DOWN": 25,
}
LINUX_KEYS = {28: "ENTER/OK", 103: "UP", 108: "DOWN", 105: "LEFT", 106: "RIGHT", 158: "BACK", 139: "MENU",
              113: "MUTE", 114: "VOL-", 115: "VOL+", 116: "POWER", 102: "HOME", 172: "HOME",
              164: "PLAYPAUSE", 208: "FF", 168: "REW", 217: "SEARCH"}


def main():
    argv = sys.argv[1:]
    opts = {"--out": None, "--serial": "192.168.31.123:5555", "--gap": "0.4", "--scale": "1"}
    steps = []
    i = 0
    while i < len(argv):
        if argv[i] in opts:
            opts[argv[i]] = argv[i + 1]
            i += 2
        else:
            steps.append(argv[i])
            i += 1
    if not opts["--out"]:
        sys.exit(__doc__)
    out = Path(opts["--out"])
    out.mkdir(parents=True, exist_ok=True)
    gap = float(opts["--gap"])
    scale = float(opts["--scale"])
    serial = opts["--serial"]

    def adb(*args, timeout=60):
        return subprocess.run([ADB, "-s", serial, *args], capture_output=True, timeout=timeout)

    def key_code(name):
        if name.isdigit():
            return int(name)
        if name in NAMES:
            return NAMES[name]
        return name  # let `input keyevent` resolve other Android names

    print(adb("connect", serial).stdout.decode("utf-8", "replace").strip())
    seq = 0
    for step in steps:
        kind, _, arg = step.partition(":")
        t0 = time.time()
        if kind == "key":
            name, _, count = arg.partition("@")
            count = int(count) if count else 1
            for n in range(count):
                adb("shell", "input", "keyevent", str(key_code(name)))
                if n + 1 < count:
                    time.sleep(gap)
        elif kind == "hold":
            adb("shell", "input", "keyevent", "--longpress", str(key_code(arg)))
        elif kind == "sleep":
            time.sleep(float(arg))
        elif kind == "shot":
            seq += 1
            r = adb("exec-out", "screencap", "-p", timeout=90)
            target = out / f"{seq:02d}-{arg}.png"
            # This TV's screencap prints a startup banner line before the image.
            start = r.stdout.find(b"\x89PNG\r\n\x1a\n")
            if start >= 0 and r.stdout.rstrip().endswith(b"IEND\xaeB`\x82"):
                target.write_bytes(r.stdout[start:])
                if scale != 1:
                    # Downscale through .NET so the picture stays cheap to review.
                    import struct
                    width, height = struct.unpack(">II", r.stdout[start + 16:start + 24])
                    jpg = target.with_suffix(".jpg")
                    shrunk = subprocess.run(
                        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
                         str(Path(__file__).with_name("shrink.ps1")), "-Src", str(target), "-Dst", str(jpg),
                         "-W", str(round(width * scale)), "-H", str(round(height * scale))],
                        capture_output=True, timeout=90)
                    if shrunk.returncode == 0 and jpg.exists():
                        target.unlink()
                        target = jpg
                print(f"  shot -> {target} ({target.stat().st_size // 1024} KB)")
            else:
                print(f"  shot {arg} FAILED: {r.stdout[:80]!r} {r.stderr[:120]!r}")
        elif kind == "tap":
            x, y = arg.split(",")
            adb("shell", "input", "tap", x, y)
        elif kind == "swipe":
            adb("shell", "input", "swipe", *arg.split(","))
        elif kind == "text":
            adb("shell", "input", "text", arg)
        elif kind == "launch":
            r = adb("shell", "monkey", "-p", arg, "-c", "android.intent.category.LAUNCHER", "1")
            time.sleep(gap)
        elif kind == "focus":
            r = adb("shell", "dumpsys", "window", "|", "grep", "-E", "'mCurrentFocus|mFocusedApp'")
            text = r.stdout.decode("utf-8", "replace")
            print("  focus:", " | ".join(l.strip() for l in text.splitlines() if "Focus" in l or "FocusedApp" in l)[:300])
        elif kind == "keys":
            # Raw events from the Bluetooth remote; prints codes only, never content.
            try:
                r = subprocess.run([ADB, "-s", serial, "shell", "getevent", "-lt", "/dev/input/event2"],
                                   capture_output=True, timeout=float(arg) + 5)
                text = r.stdout.decode("utf-8", "replace")
            except subprocess.TimeoutExpired as e:
                text = (e.stdout or b"").decode("utf-8", "replace")
            seen = 0
            for line in text.splitlines():
                m = re.search(r"\[(.*?)\]\s+(\S+)\s+(\S+)\s+value\s+(\d+)", line)
                if m and "EV_KEY" in line:
                    seen += 1
                    code = int(m.group(3), 16)
                    state = "down" if m.group(4) == "1" else ("up" if m.group(4) == "0" else f"repeat({m.group(4)})")
                    print(f"  key {m.group(1).strip()} {LINUX_KEYS.get(code, str(code))} {state}")
            print(f"  ({seen} raw key events in {arg}s)")
        else:
            print(f"  unknown step {step!r}")
            continue
        if kind != "shot":
            print(f"  {step}  ({time.time() - t0:.1f}s)")




if __name__ == "__main__":
    main()
