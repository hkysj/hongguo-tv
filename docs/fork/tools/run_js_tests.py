"""Run one tests/*.test.cjs file on a machine without Node, in headless Edge.

The cloud build runs every test with Node before it builds anything, but a test
that fails there costs a build. This runs a single test file the same way on a
Windows machine that has Edge: the test is loaded into a plain page with stand-ins
for the four modules the fork's test needs (node:test, node:assert/strict, node:fs,
node:vm) and prints the same "ok / FAIL" lines the Node runner would.

The node:vm stand-in matters: like Node, the script under test sees the context
object as its whole world. A name the context does not have is undefined there
(in Node it is a ReferenceError), never one of the browser's globals. Without that
isolation a test sandbox that lacks, say, clearTimeout passes here and fails in
the cloud (it did, on 2026-12-06).

Usage:
  python -I docs/fork/tools/run_js_tests.py <repo> <test file>        e.g. fork-tv.test.cjs

Limits: only the four modules above are provided; deepEqual compares JSON; tests
that need other Node modules or async behaviour are for the cloud run.
"""
import html
import json
import re
import subprocess
import sys
from pathlib import Path

EDGE_ROOT = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application")

PAGE = """<!doctype html><html><head><meta charset="utf-8"></head><body><script>
var OUT = [];
function fmt(v) { try { return JSON.stringify(v); } catch (e) { return String(v); } }
var assert = {
  ok: function (v, msg) { if (!v) throw new Error('not ok: ' + (msg || '')); },
  equal: function (a, b, msg) { if (a !== b) throw new Error(fmt(a) + ' !== ' + fmt(b) + (msg ? ' (' + fmt(msg) + ')' : '')); },
  notEqual: function (a, b, msg) { if (a === b) throw new Error('both ' + fmt(a) + (msg ? ' (' + fmt(msg) + ')' : '')); },
  deepEqual: function (a, b, msg) { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(fmt(a) + ' !== ' + fmt(b) + (msg ? ' (' + fmt(msg) + ')' : '')); },
  match: function (s, re) { if (!re.test(s)) throw new Error(String(re) + ' not in ' + String(s).slice(0, 160)); }
};
var FILES = %(files)s;
function require(name) {
  if (name === 'node:test') return { test: function (name, fn) {
    try { fn(); OUT.push('ok   ' + name); } catch (e) { OUT.push('FAIL ' + name + ' :: ' + (e && e.message || e)); } } };
  if (name === 'node:assert/strict') return assert;
  if (name === 'node:fs') return { readFileSync: function (p) { if (!(p in FILES)) throw new Error('not preloaded: ' + p); return FILES[p]; } };
  if (name === 'node:vm') return {
    createContext: function (o) { return o; },
    runInContext: function (src, ctx) {
      var NL = String.fromCharCode(10);
      var BUILTINS = /^(Object|Function|Error|TypeError|RangeError|SyntaxError|EvalError|ReferenceError|AggregateError|Array|Boolean|Number|String|Symbol|BigInt|Math|JSON|RegExp|Date|Map|Set|WeakMap|WeakSet|ArrayBuffer|SharedArrayBuffer|DataView|Int8Array|Uint8Array|Uint8ClampedArray|Int16Array|Uint16Array|Int32Array|Uint32Array|Float32Array|Float64Array|BigInt64Array|BigUint64Array|Promise|Reflect|Proxy|Intl|globalThis|undefined|NaN|Infinity)$/;
      var world = new Proxy(ctx, {
        has: function () { return true; },
        get: function (target, name) { return name in target ? target[name] : typeof name === 'string' && BUILTINS.test(name) ? window[name] : undefined; }
      });
      // Called on the world itself: at the top level of a script, `this` is the global there too.
      return new Function('world', 'with (world) {' + NL + src + NL + '}').call(world, world);
    }
  };
  throw new Error('unexpected require: ' + name);
}
require.resolve = function (p) { return p; };
var TEST = %(test)s;
try { (0, eval)(TEST); } catch (e) { OUT.push('FAIL (whole file) :: ' + (e && e.stack || e)); }
var pre = document.createElement('pre'); pre.id = 'out'; pre.textContent = OUT.join(String.fromCharCode(10)); document.body.appendChild(pre);
</script></body></html>"""


def js_string(text):
    # Safe inside <script>: no raw "<" and no line terminators to trip over.
    return json.dumps(text, ensure_ascii=False).replace("<", "\\u003c")


def edge_binary():
    # Application\\msedge.exe is a stub that only starts the real browser; the versioned
    # binary is the one that stays until the dump is written.
    candidates = sorted((p for p in EDGE_ROOT.glob("[0-9]*/msedge.exe") if p.is_file()), key=lambda p: [int(x) if x.isdigit() else x for x in re.split(r"[.]", p.parent.name)], reverse=True)
    if not candidates:
        sys.exit(f"no versioned msedge.exe under {EDGE_ROOT}")
    return candidates[0]


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    tests = Path(sys.argv[1]).resolve() / "tests"
    test_file = Path(sys.argv[2])
    test_file = test_file if test_file.is_absolute() else tests / test_file
    test_source = test_file.read_text(encoding="utf-8")
    files = {}
    for rel in set(re.findall(r"\bread\('([^']+)'\)", test_source)):
        files[rel] = (tests / rel).resolve().read_text(encoding="utf-8")

    work = Path(__import__("tempfile").mkdtemp(prefix="fork-tests-"))
    page, out, script = work / "tests.html", work / "tests.out.html", work / "run.ps1"
    profile = work / "profile"      # fresh every run: a cached app.js would be measured otherwise
    page.write_text(PAGE % {"files": js_string(files), "test": js_string(test_source)}, encoding="utf-8")

    # Started through Start-Process (PowerShell): a direct CreateProcess from Python or a
    # shell makes the browser exit at once without writing anything.
    quote = lambda value: "'" + str(value).replace("'", "''") + "'"
    arguments = ["--headless=new", "--disable-gpu", "--no-first-run", "--window-size=990,640",
                 "--virtual-time-budget=8000", f"--user-data-dir={profile}", "--dump-dom", page.as_uri()]
    script.write_text("\n".join([
        "$ErrorActionPreference = 'Stop'",
        "if (Test-Path " + quote(out) + ") { Remove-Item " + quote(out) + " }",
        "$arguments = @(" + ", ".join(quote(a) for a in arguments) + ")",
        "$p = Start-Process -FilePath " + quote(edge_binary()) + " -ArgumentList $arguments -Wait -PassThru -NoNewWindow -RedirectStandardOutput " + quote(out),
        "'exit ' + $p.ExitCode"]), encoding="utf-8")
    done = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(script)], capture_output=True, timeout=240)
    if not out.exists() or not out.stat().st_size:
        sys.exit("Edge produced nothing: " + done.stdout.decode("utf-8", "replace")[-400:] + done.stderr.decode("utf-8", "replace")[-400:])
    dom = out.read_text(encoding="utf-8", errors="replace")
    found = re.search(r'<pre id="out">(.*?)</pre>', dom, re.S)
    lines = html.unescape(found.group(1)).split("\n") if found else ["(no result block in the DOM; the test file itself did not load)"]
    for line in lines:
        print(line)
    passed = sum(line.startswith("ok   ") for line in lines)
    failed = sum(line.startswith("FAIL") for line in lines)
    print(f"\n{passed} passed, {failed} failed")
    __import__("shutil").rmtree(work, ignore_errors=True)
    sys.exit(1 if failed or not found else 0)


if __name__ == "__main__":
    main()
