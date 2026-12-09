"""Preview helper (not part of the app): load the preview wrapper with a query and print what
it wrote into <pre id="dbg"> (--dump-dom through dump.ps1).

Usage:  python -I probe.py <port> "<query>" [tag]
  python -I probe.py 41234 "state=tvrail&debug=1"
  python -I probe.py 41234 "state=tvme&debug=1&walk=right,right,ok,back"

The DOM dump it reads is written under the repository's .git folder, never into the tree.
"""

import html
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPOSITORY = HERE.parents[3]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    port, query = sys.argv[1], sys.argv[2]
    tag = sys.argv[3] if len(sys.argv) > 3 else "probe"
    out = REPOSITORY / ".git" / f"fork-preview-{tag}.html"
    url = f"http://127.0.0.1:{port}/__preview?{query}"
    subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(HERE / "dump.ps1"),
                    "-Url", url, "-Out", str(out)], capture_output=True, timeout=120)
    raw = out.read_text(encoding="utf-8", errors="replace")
    found = re.search(r'<pre id="dbg">(.*?)</pre>', raw, re.S)
    text = html.unescape(found.group(1)) if found else ""
    if not text.strip():
        print(f"nothing written to #dbg for {query}; page bytes {len(raw)}")
        return
    print(f"== {query}")
    print(text.strip())


if __name__ == "__main__":
    main()
