"""Recolour a two-tone PNG (brand colour + white) for the fork's launcher art.

Usage:
  python -I recolor_banner.py <in.png> <out.png> <from-hex> <to-hex>

Every pixel is read as a blend between the brand colour and white (anti-aliased
edges included) and written back as the same blend of the new colour, so shapes
and soft edges stay exactly as upstream drew them. Used to derive
android/app/src/fork/res/drawable-xhdpi/tv_banner.png from upstream's red banner;
run it again whenever upstream changes the picture.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import png_pixels  # noqa: E402


def rgb(hex_colour):
    value = hex_colour.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def blend_with_white(pixel, colour):
    """How far the pixel is from `colour` towards white (0..1), or None if it is not on that line."""
    t, error = 0.0, 0.0
    for p, c in zip(pixel[:3], colour):
        if 255 - c:
            t = (p - c) / (255 - c)
    for p, c in zip(pixel[:3], colour):
        error = max(error, abs(p - (c + t * (255 - c))))
    return (t, error)


def main():
    if len(sys.argv) != 5:
        sys.exit(__doc__)
    source, target, old, new = sys.argv[1:5]
    old, new = rgb(old), rgb(new)
    rows = png_pixels.read(source)
    worst, off_line = 0.0, 0
    out = []
    for row in rows:
        fresh = []
        for px in row:
            t, error = blend_with_white(px, old)
            worst, off_line = max(worst, error), off_line + (error > 3)
            t = min(max(t, 0.0), 1.0)
            fresh.append(tuple(round(c + t * (255 - c)) for c in new) + (px[3],))
        out.append(fresh)
    png_pixels.write(target, out)
    print(f"{target}: {len(out[0])}x{len(out)}, largest distance from the {sys.argv[3]}-white line: {worst:.1f}"
          f" ({off_line} pixels off by more than 3)")


if __name__ == "__main__":
    main()
