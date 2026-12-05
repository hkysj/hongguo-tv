"""Preview helper (not part of the repo): measure the 榜单雷达 table in headless Edge.

Loads the preview wrapper, lets it fill and focus the table, then reads the measurements
the wrapper wrote into the page (--dump-dom) and prints them.

Usage:  python -I measure.py <port> <state> <focus> [tag] [focus2]   (focus2 = a second row focused one tick later)
"""
import html
import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    port, state, focus = sys.argv[1], sys.argv[2], int(sys.argv[3])
    tag = sys.argv[4] if len(sys.argv) > 4 else "m"
    focus2 = sys.argv[5] if len(sys.argv) > 5 else "-1"
    out = HERE / f"{tag}.html"
    url = f"http://127.0.0.1:{port}/__preview?state={state}&focus={focus}&focus2={focus2}&debug=1"
    subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HERE / "dump.ps1"),
                    "-Url", url, "-Out", str(out)], capture_output=True, timeout=120)
    raw = out.read_text(encoding="utf-8", errors="replace")
    found = re.search(r'<pre id="dbg">(.*?)</pre>', raw, re.S)
    if not found:
        print("no measurements; page bytes", len(raw))
        return
    data = json.loads(html.unescape(found.group(1)))
    print(f"== {state} focus={focus} then={focus2}")
    print("html: " + str(data.get("html")) + " | fork export " + str(data.get("fork")) + " | fork styles "
          + str(data.get("forkStyles")) + " | sidebar " + str(data.get("sidebar")) + " | styles with radar rules " + str(data.get("headStyle")))
    for key in ("page", "table", "head"):
        info = dict(data[key])
        cells = info.pop("cells", None)
        print(f"{key}: " + ", ".join(f"{k}={v}" for k, v in info.items()))
        if cells and key == "head":
            print("  head cells: " + " | ".join(cells))
    active = data["active"]
    if active:
        print(f"active row {active['index']}: box={active['box']} width={active['width']} scrollWidth={active['scrollWidth']}")
        print("  row cells: " + " | ".join(active["cells"]))
    else:
        print("active: none")


if __name__ == "__main__":
    main()
