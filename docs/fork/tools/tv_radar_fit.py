"""One-off, read-only: does 榜单雷达 fit the TV in the running fork app?

Measures the radar section that is on screen: the table's width against its content,
every head cell's place, cells whose text is cut off, and where the head is. Nothing
is written to the page.

Usage:  python -I radar_fit.py
"""
import json
import sys

sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, r"D:\hkysj-forks\hongguo-tv\docs\fork\tools")
import tv_probe  # noqa: E402

JS = r"""(function () {
  function box(el) { var r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }
  var shell = document.querySelector('.app-shell');
  var page = document.getElementById('rank-page');
  var out = {mode: shell.getAttribute('data-mode'), fork: document.documentElement.classList.contains('is-fork-tv'),
    rankPageHidden: page.classList.contains('is-hidden'), radarHidden: document.getElementById('rank-radar-view').classList.contains('is-hidden'),
    scrollTop: page.scrollTop, sections: {}};
  Array.prototype.forEach.call(document.querySelectorAll('#rank-radar-view .radar-section'), function (section) {
    var table = section.querySelector('.radar-table'), head = table.querySelector('.radar-table-head'), rows = table.querySelectorAll('.radar-row');
    var headCells = Array.prototype.map.call(head.children, function (c) { return c.textContent.trim(); });
    var cut = {}; var widest = [];
    for (var i = 0; i < rows.length && i < 120; i++) {
      Array.prototype.forEach.call(rows[i].children, function (c, index) {
        var over = c.scrollWidth - c.clientWidth;
        if (over > 1) cut[headCells[index] || index] = (cut[headCells[index] || index] || 0) + 1;
      });
    }
    var cs = getComputedStyle(head);
    out.sections[section.id] = {hidden: section.classList.contains('is-hidden'), rows: rows.length,
      table: {box: box(table), clientWidth: table.clientWidth, scrollWidth: table.scrollWidth, overflow: getComputedStyle(table).overflowX},
      head: {box: box(head), position: cs.position, cells: Array.prototype.map.call(head.children, function (c) { return c.textContent.trim() + box(c).join(','); })},
      rowWidth: rows.length ? Math.round(rows[0].getBoundingClientRect().width) : null,
      firstRow: rows.length ? Array.prototype.map.call(rows[0].children, function (c) { return c.textContent.trim().slice(0, 16); }) : null,
      cutOffCells: cut};
  });
  out.toast = (function () { var t = document.querySelector('.fork-episode-toast'); return t ? {present: true, shown: t.classList.contains('is-shown'), text: t.textContent, font: getComputedStyle(t).fontSize} : {present: false}; })();
  out.forkApi = !!(window.HongguoTV && window.HongguoTV.fork && typeof window.HongguoTV.fork.hideControls === 'function');
  out.episodeHook = typeof window.HongguoForkEpisodeSwitch === 'function';
  return out;
})()"""

page = tv_probe.Page("rocks.aston.hongguotv.mpv.fork", 0)
try:
    data = page.evaluate(JS)
finally:
    page.close()
print(json.dumps({k: data[k] for k in ("mode", "fork", "rankPageHidden", "radarHidden", "scrollTop", "forkApi", "episodeHook", "toast")}, ensure_ascii=False))
for name, section in data["sections"].items():
    print(f"== {name}: hidden={section['hidden']} rows={section['rows']}")
    table = section["table"]
    fits = table["scrollWidth"] <= table["clientWidth"] + 1
    print(f"   table box={table['box']} clientWidth={table['clientWidth']} scrollWidth={table['scrollWidth']} overflow={table['overflow']} -> {'FITS' if fits else 'OVERFLOWS'}")
    print(f"   head position={section['head']['position']} box={section['head']['box']}")
    right = table["box"][2]
    for cell in section["head"]["cells"]:
        parts = cell.split(",")
        text = parts[0]
        cell_right = int(parts[-2])
        print(f"   {text:<8} right edge {cell_right:>4}  {'inside' if cell_right <= right else 'BEYOND THE TABLE'}")
    print(f"   cut-off cells: {section['cutOffCells'] or 'none'}")
    print(f"   first row: {section['firstRow']}")
