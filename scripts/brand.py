#!/usr/bin/env python3
"""Make the Dock pictures of DAC from assets/brand/dock-face.png (placed on a tile and scaled down, nothing redrawn).

usage: python3 scripts/brand.py        needs Pillow; DAC itself does not use it
  apps/web/public/dock-tile.png   the face on a sky-blue tile: menu
  apps/web/public/dock.png        the face alone (transparent): guides, empty screens, sign-in, About
  apps/web/public/favicon-*.png   the face alone, for the browser tab
  assets/brand/dock.png           the round picture: README and the launcher of the desktop
The face is the cat of the HackNyang home page, cut from its picture: docs/verification/DOCK_DESIGN.md.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SKY = "#a9dcf7"
BIG = 1408          # work size: every picture below is a downscale of it


def on_canvas(face, width, bottom, back=(0, 0, 0, 0)):
    """The face, `width` of the canvas wide, centred; the chin reaches the lower edge unless there is a `bottom` gap."""
    w = round(BIG * width)
    im = face.resize((w, round(face.height * w / face.width)), Image.LANCZOS)
    c = Image.new("RGBA", (BIG, BIG), back)
    c.alpha_composite(im, ((BIG - w) // 2, BIG - im.height - bottom))
    return c


def main() -> None:
    face = Image.open(ROOT / "assets/brand/dock-face.png").convert("RGBA")
    tile = on_canvas(face, .9, 0, SKY)                          # .9: ears and box stay inside when a design cuts the tile round
    alone = on_canvas(face, 1, (BIG - round(BIG * face.height / face.width)) // 2)
    ring = Image.new("L", (BIG, BIG), 0)
    ImageDraw.Draw(ring).ellipse((2, 2, BIG - 3, BIG - 3), fill=255)
    round_tile = tile.copy()
    round_tile.putalpha(ring)
    web, h = ROOT / "apps/web/public", 270
    for im, size, path in ((tile.convert("RGB"), (128, 128), web / "dock-tile.png"), (face, (round(face.width * h / face.height), h), web / "dock.png"),
                           (alone, (32, 32), web / "favicon-32.png"), (alone, (64, 64), web / "favicon-64.png"),
                           (round_tile, (352, 352), ROOT / "assets/brand/dock.png")):
        im = im.resize(size, Image.LANCZOS)
        (im.quantize(256) if path.name == "dock.png" else im).save(path, optimize=True)      # 256 colours: a third of the size
        print(path.relative_to(ROOT), size)


if __name__ == "__main__":
    main()
