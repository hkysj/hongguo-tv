"""Verify a personal-fork APK locally, without apksigner, aapt or keytool.

Usage:
  python -I verify_fork_apk.py <apk> <SHA256SUMS.txt> [apk-verification.json]
                               [--package rocks.aston.hongguotv.mpv.fork]
                               [--label "红果短剧 · 定制版"] [--abi armeabi-v7a]

Checks, all parsed straight from the file:
  - zip integrity (every member's CRC-32)
  - package name and provider authorities as EXACT entries of the binary
    manifest's string pool (a substring test cannot tell ...mpv from ...mpv.fork)
  - application label present in resources.arsc (UTF-16 and UTF-8 pools)
  - launcher icon and TV banner carry the fork's blue, not upstream's red
  - native ABIs
  - SHA-256 against the bundle's SHA256SUMS.txt
  - signer certificate SHA-256 from BOTH the v1 (JAR, PKCS#7) signature and the
    v2 APK Signing Block, compared with the fork's own signing certificate;
    it also reports whether the upstream author's certificate is present.

Exit status is non-zero when any check fails.
"""
import hashlib
import json
import re
import struct
import sys
import zipfile
import zlib
from pathlib import Path

FORK_SIGNER = "790fe18759965aa3495a3074865a1905bb66ebfa75eb8926de05e685210d9ce2"
UPSTREAM_AUTHOR_SIGNER = "117dc57341c638a6f416ef256e0d9893bcdf7961acfc4c1b270b79bea8b6785f"
# android/app/src/fork/res replaces upstream's red (#DB411E) with this blue (#2563EB).
FORK_COLOR, UPSTREAM_COLOR = 0xFF2563EB, 0xFFDB411E

argv = sys.argv[1:]
opts = {"--package": "rocks.aston.hongguotv.mpv.fork", "--label": "红果短剧 · 定制版", "--abi": "armeabi-v7a"}
positional = []
while argv:
    if argv[0] in opts:
        opts[argv[0]] = argv[1]
        argv = argv[2:]
    else:
        positional.append(argv.pop(0))
if len(positional) < 2:
    sys.exit(__doc__)
apk, sums_txt = Path(positional[0]), Path(positional[1])
verification_json = Path(positional[2]) if len(positional) > 2 else None
data = apk.read_bytes()
report, failures = {}, []


def check(name, ok, detail=None):
    report[name] = ok if detail is None else {"ok": bool(ok), "detail": detail}
    if not ok:
        failures.append(name)


# ---------- zip ----------
with zipfile.ZipFile(apk) as z:
    check("zip_crc", z.testzip() is None, z.testzip())
    names = z.namelist()
    manifest = z.read("AndroidManifest.xml")
    arsc = z.read("resources.arsc")
    v1_sig_files = sorted(n for n in names if re.fullmatch(r"META-INF/[^/]+\.(RSA|DSA|EC)", n))
    v1_blobs = [z.read(n) for n in v1_sig_files]
    # Resource file names are obfuscated in a built APK (res/BJ.xml), so the launcher
    # art is recognised by content: the icons by the start of their path data, the
    # banner by its size.
    xml_blobs = [z.read(n) for n in names if n.startswith("res/") and n.endswith(".xml")]
    png_blobs = [z.read(n) for n in names if n.endswith(".png")]
report["size_bytes"] = len(data)

# ---------- binary manifest string pool ----------
def string_pool(buf):
    """Strings of an Android string-pool chunk (type 0x0001)."""
    # chunk header: type(u16) headerSize(u16) size(u32); pool header: count, styleCount, flags, stringsStart, stylesStart
    header_size, _chunk_size, count, _style_count, flags, strings_start, _styles_start = struct.unpack_from("<HIIIIII", buf, 2)
    utf8 = bool(flags & 0x100)
    offsets = struct.unpack_from("<%dI" % count, buf, header_size)
    out = []
    for off in offsets:
        p = strings_start + off
        if utf8:
            def len8(q):
                v = buf[q]
                return (((v & 0x7F) << 8) | buf[q + 1], q + 2) if v & 0x80 else (v, q + 1)
            n, p = len8(p)          # character count, not needed
            n, p = len8(p)          # byte count
            out.append(buf[p:p + n].decode("utf-8", "replace"))
        else:
            n = struct.unpack_from("<H", buf, p)[0]
            p += 2
            if n & 0x8000:
                n = ((n & 0x7FFF) << 16) | struct.unpack_from("<H", buf, p)[0]
                p += 2
            out.append(buf[p:p + 2 * n].decode("utf-16le", "replace"))
    return out


if manifest[:4] != b"\x03\x00\x08\x00":
    sys.exit("AndroidManifest.xml is not a binary XML file")
first_type, first_header = struct.unpack_from("<HH", manifest, 8)
if first_type != 0x0001:
    sys.exit("first chunk of the manifest is not a string pool")
strings = string_pool(manifest[8:])
package = opts["--package"]
check("package_exact", package in strings, {"expected": package, "official_id_present": package.replace(".fork", "") in strings})
check("authorities", f"{package}.updates" in strings, [s for s in strings if s.endswith(".updates") or s.endswith(".recommendedapps")])
check("official_id_absent", package.replace(".fork", "") not in strings)
report["version_names"] = sorted({s for s in strings if re.fullmatch(r"\d+\.\d+\.\d+", s)})

# ---------- label in resources.arsc ----------
label = opts["--label"]
check("label_in_resources", label.encode("utf-16le") in arsc or label.encode("utf-8") in arsc, label)

# ---------- launcher art ----------
blue, red = struct.pack("<I", FORK_COLOR), struct.pack("<I", UPSTREAM_COLOR)
# Each icon by the start of its path data. The splash mark repeats the round icon's
# path, so that one is told apart by the spinner arc it must not contain.
ICONS = {
    "ic_launcher": ("M24,0 H76 A24,24 0,0 1,100,24", None),
    "ic_launcher_round": ("M0,50 A50,50 0,1 0,100,50", "M36,5 A31,31"),
    "startup_mark": ("M36,5 A31,31", None),
}


def carries(blob, path_start):
    return any(path_start.encode(encoding) in blob for encoding in ("utf-8", "utf-16le"))


icons = {}
for name, (path_start, without) in ICONS.items():
    # Compiled drawables store a literal colour as a typed int, little-endian.
    blob = next((b for b in xml_blobs if carries(b, path_start) and not (without and carries(b, without))), None)
    icons[name] = {"present": blob is not None, "blue": blob.count(blue) if blob else 0, "red": blob.count(red) if blob else 0}
check("icon_is_fork_blue", all(i["present"] and i["blue"] >= 2 and i["red"] == 0 for i in icons.values()), icons)

banner = {"present": False}
try:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import png_pixels  # same directory; -I keeps it off the import path by default
    for blob in png_blobs:
        if blob[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" or struct.unpack(">II", blob[16:24]) != (320, 180):
            continue
        counts = {}
        for row in png_pixels.read(blob):
            for r, g, b, _a in row:
                counts[(r << 16) | (g << 8) | b] = counts.get((r << 16) | (g << 8) | b, 0) + 1
        dominant = max(counts, key=counts.get) if counts else None
        if dominant not in (FORK_COLOR & 0xFFFFFF, UPSTREAM_COLOR & 0xFFFFFF):
            continue
        banner = {"present": True, "dominant": "%06X" % dominant,
                  "blue_pixels": counts.get(FORK_COLOR & 0xFFFFFF, 0), "red_pixels": counts.get(UPSTREAM_COLOR & 0xFFFFFF, 0)}
        break
    check("banner_is_fork_blue", banner["present"] and banner["dominant"] == "%06X" % (FORK_COLOR & 0xFFFFFF) and not banner["red_pixels"], banner)
except Exception as error:  # the PNG reader is small on purpose: report, do not crash the report
    check("banner_is_fork_blue", False, {"error": f"{type(error).__name__}: {error}"})

# ---------- ABIs ----------
abis = sorted({n.split("/")[1] for n in names if n.startswith("lib/") and n.endswith(".so")})
report["abis"] = abis
check("abi_present", opts["--abi"] in abis, opts["--abi"])

# ---------- SHA-256 against the bundle ----------
sha = hashlib.sha256(data).hexdigest()
sums = {}
for line in sums_txt.read_text(encoding="utf-8").splitlines():
    h, _, n = line.strip().partition(" ")
    if h:
        sums[n.lstrip("*").strip()] = h.lower()
report["sha256"] = sha
check("sha256_matches_bundle", sums.get(apk.name) == sha, {"listed_for_this_file": sums.get(apk.name)})


# ---------- certificates ----------
def lp32(buf, p):
    (n,) = struct.unpack_from("<I", buf, p)
    return buf[p + 4:p + 4 + n], p + 4 + n


def certificates_lp32(buf):
    """Certificates from a length-prefixed sequence of signers (APK Signature Scheme v2/v3)."""
    out = []
    signers, _ = lp32(buf, 0)
    p = 0
    while p < len(signers):
        signer, p = lp32(signers, p)
        signed_data, _ = lp32(signer, 0)
        _digests, q = lp32(signed_data, 0)
        certs, q = lp32(signed_data, q)
        r = 0
        while r < len(certs):
            cert, r = lp32(certs, r)
            out.append(cert)
    return out


def certificates_der(buf, s, e, depth=0):
    """X.509 certificates (as DER) found anywhere inside a PKCS#7/CMS blob."""
    found = []
    if depth > 24:
        return found
    i = s
    while i + 2 <= e:
        tag, j = buf[i], i + 1
        if tag & 0x1F == 0x1F:
            while j < e and buf[j] & 0x80:
                j += 1
            j += 1
        if j >= e:
            break
        ln = buf[j]
        j += 1
        if ln & 0x80:
            n = ln & 0x7F
            if j + n > e:
                break
            ln = int.from_bytes(buf[j:j + n], "big")
            j += n
        if j + ln > e:
            break
        if tag == 0x30:  # SEQUENCE whose first child is a SEQUENCE holding [0] version + INTEGER serial
            try:
                t2, c2 = buf[j], j + 1
                if t2 == 0x30:
                    l2 = buf[c2]
                    c2 += 1
                    if l2 & 0x80:
                        n2 = l2 & 0x7F
                        l2 = int.from_bytes(buf[c2:c2 + n2], "big")
                        c2 += n2
                    if buf[c2] == 0xA0 and buf[c2 + 2] == 0x02:
                        found.append(buf[i:j + ln])
                        i = j + ln
                        continue
            except IndexError:
                pass
        if tag in (0x30, 0x31) or 0xA0 <= tag <= 0xBF:
            found.extend(certificates_der(buf, j, j + ln, depth + 1))
        i = j + ln
    return found


v1_certs = sorted({hashlib.sha256(c).hexdigest() for blob in v1_blobs for c in certificates_der(blob, 0, len(blob))})

# APK Signing Block sits right before the central directory.
v2_certs, block_id_found = [], None
eocd = data.rfind(b"PK\x05\x06")
if eocd >= 0:
    cd_offset = struct.unpack_from("<I", data, eocd + 16)[0]
    if cd_offset >= 32 and data[cd_offset - 16:cd_offset] == b"APK Sig Block 42":
        (size,) = struct.unpack_from("<Q", data, cd_offset - 24)
        start, p = cd_offset - size - 8, cd_offset - size
        while p < cd_offset - 24:
            (length,) = struct.unpack_from("<Q", data, p)
            pair_id = struct.unpack_from("<I", data, p + 8)[0]
            if pair_id in (0x7109871A, 0xF05368C0):
                block_id_found = pair_id
                v2_certs = sorted({hashlib.sha256(c).hexdigest() for c in certificates_lp32(data[p + 12:p + 8 + length])})
            p += 8 + length
report.update({
    "signing": {
        "v1_files": v1_sig_files,
        "v1_signer_sha256": v1_certs,
        "signing_block_id": {0x7109871A: "v2", 0xF05368C0: "v3"}.get(block_id_found),
        "v2_v3_signer_sha256": v2_certs,
    }
})
check("v1_signer_is_fork_key", v1_certs == [FORK_SIGNER])
check("v2_signer_is_fork_key", v2_certs == [FORK_SIGNER])
report["upstream_author_cert_present"] = UPSTREAM_AUTHOR_SIGNER in v1_certs or UPSTREAM_AUTHOR_SIGNER in v2_certs
check("upstream_author_cert_absent", not report["upstream_author_cert_present"])

if verification_json and verification_json.exists():
    entries = json.loads(verification_json.read_text(encoding="utf-8"))
    entry = next((e for e in entries if e.get("package") == package), None)
    report["workflow_reported"] = entry
    if entry:
        check("workflow_package_matches", entry.get("package") == package)
        check("workflow_size_matches", entry.get("size") == len(data), {"recorded": entry.get("size"), "file": len(data)})
        check("workflow_version_matches", entry.get("version") in report["version_names"], entry.get("version"))
        if entry.get("signers"):
            check("signer_equals_workflow_report", sorted(entry["signers"]) == v1_certs == v2_certs)

report["FAILURES"] = failures
print(json.dumps(report, indent=1, ensure_ascii=False))
sys.exit(1 if failures else 0)
