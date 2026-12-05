"""Fetch only the needed members of a GitHub Actions artifact zip, in parallel.

Usage: python -I fetch_artifact.py <owner/repo> <run-id> <artifact-name> <out-dir> <member-glob>[,<member-glob>...] [--jobs N]

GitHub serves artifacts (78 MB here, two APKs) at ~35 KB/s per connection from
this network. The storage host supports HTTP Range, so this reads the zip's
central directory first and then downloads just the selected members with
several connections. Every member is checked against the zip's own CRC-32.
The token from `gh auth token` stays in memory and is sent to api.github.com
only; the signed storage URL is requested without it.

Downloaded files are untrusted data: they are written into <out-dir>, which is
never used as a working directory.
"""
import concurrent.futures
import fnmatch
import json
import shutil
import struct
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from pathlib import Path

args = [a for a in sys.argv[1:] if not a.startswith("--")]
jobs = 8
for a in sys.argv[1:]:
    if a.startswith("--jobs="):
        jobs = max(1, int(a.split("=", 1)[1]))
if len(args) != 5:
    sys.exit(__doc__)
repo, run_id, artifact_name, out_dir, patterns = args
GH = shutil.which("gh") or r"C:\Program Files\GitHub CLI\gh.exe"
UA = {"User-Agent": "hkysj-fork-fetch"}
CHUNK = 1024 * 1024


def gh_json(path, token):
    req = urllib.request.Request("https://api.github.com" + path, headers={**UA, "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json"})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.load(r)
        except Exception as e:  # api.github.com drops connections now and then on this network
            last = e
            time.sleep(3)
    raise SystemExit(f"github api: {type(last).__name__}: {last}")


def signed_url(url, token):
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None
    opener = urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(url, headers={**UA, "Authorization": "Bearer " + token})
    for attempt in range(6):
        try:
            opener.open(req, timeout=30)
            raise SystemExit("artifact url did not redirect")
        except urllib.error.HTTPError as e:
            if 300 <= e.code < 400 and e.headers.get("Location"):
                return e.headers["Location"]
            last = e
        except Exception as e:
            last = e
        time.sleep(3)
    raise SystemExit(f"artifact url: {type(last).__name__}: {last}")


def fetch(url, start, end):
    """Bytes [start, end] inclusive, with fresh retries (the signed URL is re-signed on 403)."""
    for attempt in range(6):
        try:
            req = urllib.request.Request(url, headers={**UA, "Range": f"bytes={start}-{end}"})
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
            if len(data) == end - start + 1:
                return data
            last = "short read"
        except Exception as e:
            last = e
        time.sleep(2 + attempt)
    raise SystemExit(f"range {start}-{end} failed: {last}")


def read_members(cdir, base):
    """Parse the central directory; returns a list of dicts in file order."""
    out, i = [], 0
    while i + 46 <= len(cdir) and cdir[i:i + 4] == b"PK\x01\x02":
        (ver_made, ver_need, flags, method, mtime, mdate, crc, csize, usize, nlen, elen, clen,
         disk, iattr, eattr, lho) = struct.unpack_from("<HHHHHHIIIHHHHHII", cdir, i + 4)
        extra = cdir[i + 46 + nlen:i + 46 + nlen + elen]
        # ZIP64 extra field overrides the 32-bit sizes/offset when they are the max value.
        j = 0
        while j + 4 <= len(extra):
            tag, size = struct.unpack_from("<HH", extra, j)
            body, j = extra[j + 4:j + 4 + size], j + 4 + size
            if tag == 1:
                k = 0
                if usize == 0xFFFFFFFF and k + 8 <= len(body):
                    usize = struct.unpack_from("<Q", body, k)[0]; k += 8
                if csize == 0xFFFFFFFF and k + 8 <= len(body):
                    csize = struct.unpack_from("<Q", body, k)[0]; k += 8
                if lho == 0xFFFFFFFF and k + 8 <= len(body):
                    lho = struct.unpack_from("<Q", body, k)[0]; k += 8
        name = cdir[i + 46:i + 46 + nlen].decode("utf-8", "replace")
        out.append({"name": name, "method": method, "crc": crc, "csize": csize, "usize": usize, "lho": base + lho, "flags": flags})
        i += 46 + nlen + elen + clen
    return out


def main():
    token = subprocess.run([GH, "auth", "token"], capture_output=True, text=True).stdout.strip()
    if not token:
        raise SystemExit("gh auth token returned nothing")
    run = gh_json(f"/repos/{repo}/actions/runs/{run_id}", token)
    if run.get("conclusion") != "success":
        raise SystemExit(f"run {run_id} conclusion is {run.get('conclusion')!r}, refusing to fetch")
    arts = gh_json(f"/repos/{repo}/actions/runs/{run_id}/artifacts", token)["artifacts"]
    art = next((a for a in arts if a["name"] == artifact_name), None)
    if not art or art["expired"]:
        raise SystemExit(f"artifact {artifact_name!r} not found or expired; have: {[a['name'] for a in arts]}")
    url = signed_url(art["archive_download_url"], token)
    host = urllib.parse.urlsplit(url).netloc

    tail = fetch(url, max(0, art["size_in_bytes"] - 65536), art["size_in_bytes"] - 1)
    eocd = tail.rfind(b"PK\x05\x06")
    if eocd < 0:
        raise SystemExit("no end-of-central-directory record")
    total_entries, cd_size, cd_offset = struct.unpack_from("<HII", tail, eocd + 10)
    base = 0
    if cd_offset == 0xFFFFFFFF:
        z64 = tail.rfind(b"PK\x06\x06", 0, eocd)
        total_entries = struct.unpack_from("<Q", tail, z64 + 32)[0]
        cd_size, cd_offset = struct.unpack_from("<QQ", tail, z64 + 40)
    cdir = fetch(url, cd_offset, cd_offset + cd_size - 1)
    members = read_members(cdir, base)
    print(f"{host}: artifact {art['size_in_bytes'] / 1048576:.1f} MB, {len(members)} members")
    for m in members:
        print(f"   {'*' if any(fnmatch.fnmatch(m['name'], p) for p in patterns.split(',')) else ' '} {m['csize'] / 1048576:7.1f} MB  {m['name']}")
    want = [m for m in members if any(fnmatch.fnmatch(m["name"], p) for p in patterns.split(","))]
    if not want:
        raise SystemExit("no member matched")

    # Local headers tell where each member's data really starts (the local extra field differs).
    tasks = []
    for m in want:
        head = fetch(url, m["lho"], m["lho"] + 29)
        if head[:4] != b"PK\x03\x04":
            raise SystemExit(f"bad local header for {m['name']}")
        nlen, elen = struct.unpack_from("<HH", head, 26)
        start = m["lho"] + 30 + nlen + elen
        m["data_start"] = start
        m["buffer"] = bytearray(m["csize"])
        for off in range(0, m["csize"], CHUNK):
            tasks.append((m, off, min(off + CHUNK, m["csize"]) - 1))
    lock, done, t0 = threading.Lock(), [0], time.time()

    def pull(task):
        m, off, end = task
        data = fetch(url, m["data_start"] + off, m["data_start"] + end)
        m["buffer"][off:end + 1] = data
        with lock:
            done[0] += len(data)
            print(f"\r  {done[0] / 1048576:6.1f} / {sum(x['csize'] for x in want) / 1048576:.1f} MB  {done[0] / max(0.1, time.time() - t0) / 1024:5.0f} KB/s", end="", flush=True)

    with concurrent.futures.ThreadPoolExecutor(jobs) as pool:
        for result in pool.map(pull, tasks):
            pass
    print()

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for m in want:
        raw = bytes(m["buffer"])
        data = zlib.decompress(raw, -15) if m["method"] == 8 else raw
        if len(data) != m["usize"] or zlib.crc32(data) != m["crc"]:
            raise SystemExit(f"crc/size mismatch for {m['name']}")
        target = out / Path(m["name"]).name
        target.write_bytes(data)
        print(f"ok  {len(data):>10} bytes  crc ok  {target.name}")


main()
