#!/usr/bin/env python3
"""Build the home-page hero images from the sources in _design/hero/.

Sources (not published: GitHub Pages/Jekyll skips "_" folders):
  bearing.webp, wrench.webp, tyre.webp      product shots, used whole
  template-hero.webp, template-social.webp  template screenshots; only the
                                            photos inside them are cropped out
Output: assets/hero/<name>-b-<width>.webp   ("-b" = brand-graded)

Every image gets the brand colour grade (brand_grade): neutral greyscale,
deeper blacks, clean white backgrounds and Electric Blue tint in the metal, so
the photos match the black + Electric Blue vehicle renders. Tune the look with
GRADE_STRENGTH / GRADE_STOPS / GRADE_CONTRAST and rebuild.

The cropped photos are small (about 270-950 px). Widths are capped at the
source width (never upscaled), and the page shows them as small strip tiles.

Usage: python3 -I tools/build_hero_images.py   (needs Pillow)
"""
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "_design" / "hero"
OUT = ROOT / "assets" / "hero"
WIDTHS = (640, 1280)
QUALITY = 80

# Brand grade: luminance -> colour stops (position 0-255, hex), blended over the
# tone-curved greyscale at GRADE_STRENGTH (0 = plain greyscale, 1 = full tint).
GRADE_STOPS = (
    (0, "#0a0a0b"),     # ink-900: shadows
    (90, "#0b2a80"),    # deep brand blue
    (170, "#2f6bff"),   # Electric Blue: metal highlights
    (235, "#ffffff"),   # clean white backgrounds
    (255, "#ffffff"),
)
GRADE_STRENGTH = 0.35
GRADE_GAMMA = 1.2        # > 1 deepens shadows and mid-tones (1 = unchanged)
GRADE_WHITE = 0.93       # luminance at or above this becomes pure white

# name -> (source file stem, crop box (left, top, right, bottom) or None)
IMAGES = {
    "bearing": ("bearing", None),
    "wrench": ("wrench", None),
    "tyre": ("tyre", None),
    "flatlay": ("template-hero", (32, 148, 745, 1098)),
    "wrenches": ("template-social", (4, 539, 351, 862)),
    "flatlay-2": ("template-social", (528, 539, 915, 1089)),
    "parts": ("template-social", (1092, 595, 1560, 862)),
}


def _hex(c: str) -> tuple:
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5))


def _tone_curve(x: int) -> int:
    """Deeper shadows (gamma), near-white backgrounds lifted to pure white.
    Bright metal keeps its detail: nothing below GRADE_WHITE is clipped."""
    t = (x / 255) ** GRADE_GAMMA
    return round(min(1.0, t / GRADE_WHITE) * 255)


def _gradient_lut() -> list:
    stops = [(pos, _hex(col)) for pos, col in GRADE_STOPS]
    lut = []
    for x in range(256):
        for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
            if p0 <= x <= p1:
                f = (x - p0) / (p1 - p0) if p1 > p0 else 0
                lut.append(tuple(round(a + (b - a) * f) for a, b in zip(c0, c1)))
                break
    return lut


def brand_grade(im: Image.Image) -> Image.Image:
    grey = ImageOps.grayscale(im).point(_tone_curve)
    lut = _gradient_lut()
    tinted = Image.merge("RGB", [grey.point([c[i] for c in lut]) for i in range(3)])
    return Image.blend(grey.convert("RGB"), tinted, GRADE_STRENGTH)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for name, (stem, box) in IMAGES.items():
        im = Image.open(SRC / f"{stem}.webp").convert("RGB")
        if box:
            im = im.crop(box)
        im = brand_grade(im)
        # Never upscale: a width above the source becomes the source width.
        widths = sorted({min(w, im.width) for w in WIDTHS})
        for w in widths:
            out = OUT / f"{name}-b-{w}.webp"
            h = round(im.height * w / im.width)
            im.resize((w, h), Image.LANCZOS).save(out, "WEBP", quality=QUALITY, method=6)
            print(f"{out.relative_to(ROOT)}  {w}x{h}  {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
