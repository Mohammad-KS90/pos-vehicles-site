#!/usr/bin/env python3
"""Build the home-page hero images from the sources in _design/hero/.

Sources (not published: GitHub Pages/Jekyll skips "_" folders):
  bearing.webp, wrench.webp, tyre.webp      product shots, used whole
  template-hero.webp, template-social.webp  template screenshots; only the
                                            photos inside them are cropped out
Output: assets/hero/<name>-<width>.webp

The cropped photos are small (about 270-950 px). Widths are capped at the
source width (never upscaled), and the page shows them as small strip tiles.

Usage: python3 -I tools/build_hero_images.py   (needs Pillow)
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "_design" / "hero"
OUT = ROOT / "assets" / "hero"
WIDTHS = (640, 1280)
QUALITY = 80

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


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for name, (stem, box) in IMAGES.items():
        im = Image.open(SRC / f"{stem}.webp").convert("RGB")
        if box:
            im = im.crop(box)
        # Never upscale: a width above the source becomes the source width.
        widths = sorted({min(w, im.width) for w in WIDTHS})
        for w in widths:
            out = OUT / f"{name}-{w}.webp"
            h = round(im.height * w / im.width)
            im.resize((w, h), Image.LANCZOS).save(out, "WEBP", quality=QUALITY, method=6)
            print(f"{out.relative_to(ROOT)}  {w}x{h}  {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
