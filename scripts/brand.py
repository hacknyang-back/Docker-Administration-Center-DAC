#!/usr/bin/env python3
"""Make the Dock pictures of DAC from assets/brand/dock-card.webp, the picture in Dock's card on the HackNyang home page.

usage: python3 scripts/brand.py        needs Pillow; DAC itself does not use it
  apps/web/public/dock.png        the card, Dock at the desk in a blue ring: menu, guides, empty screens, sign-in, About
  apps/web/public/favicon-*.png   the same picture, closer to the face, for the browser tab
  assets/brand/dock.png           the card of the README and of the launcher on the desktop
The ring has the measures of the home page (css/site.css, .ring). Where the picture comes from: docs/verification/DOCK_DESIGN.md.
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
RING, INK = "#12dbe6", "#3b2519"        # --c of .c-dock and --ink of the home page
FACE = (55, 6, 275, 226)                # the whole head with the ears and the box, centred, inside a circle
BIG = 1408                              # work size: every picture below is a downscale of it


def disc(margin):
    m = Image.new("L", (BIG, BIG), 0)
    ImageDraw.Draw(m).ellipse((margin, margin, BIG - 1 - margin, BIG - 1 - margin), fill=255)
    return m


def card(picture, ink=2.5 / 124, ring=.045):
    """The picture in a ring; ink and ring are widths as a share of the whole."""
    ink, edge = BIG * ink, BIG * (ink + ring)
    side = round(BIG - 2 * edge)
    c = Image.new("RGBA", (BIG, BIG), RING)
    c.paste(picture.resize((side, side), Image.LANCZOS), (round(edge), round(edge)), disc(edge).crop((round(edge), round(edge), round(edge) + side, round(edge) + side)))
    out = Image.new("RGBA", (BIG, BIG), INK)
    out.paste(c, (0, 0), disc(ink))
    out.putalpha(disc(0))
    return out


def main() -> None:
    picture = Image.open(ROOT / "assets/brand/dock-card.webp").convert("RGB")
    whole, tab = card(picture), card(picture.crop(FACE), ink=0, ring=.06)
    web = ROOT / "apps/web/public"
    for im, size, path in ((whole, 288, web / "dock.png"), (tab, 64, web / "favicon-64.png"), (tab, 32, web / "favicon-32.png"),
                           (whole, 352, ROOT / "assets/brand/dock.png")):
        im.resize((size, size), Image.LANCZOS).save(path, optimize=True)
        print(path.relative_to(ROOT), size)


if __name__ == "__main__":
    main()
