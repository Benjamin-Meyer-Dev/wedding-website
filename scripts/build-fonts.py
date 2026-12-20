"""Build the self-hosted display font (src/assets/fonts/WeddingSerif-*.woff2).

It is Playfair Display, unchanged except for one thing: the crossbar of the
upright "e" is thickened from 19 to 36 font units. Playfair's bar is a hairline
set high in a small eye, so at card-heading sizes (22px) it all but vanishes
and every "e" reads as a "c". The bar keeps its top edge (so the eye keeps
its size) and gains thickness downward, at every weight.

Playfair Display's licence (SIL OFL 1.1) reserves the name "Playfair Display",
so a modified copy has to be published under another one: "Wedding Serif".
The italic is renamed with it, so both styles live in one CSS family.

Sources, from https://github.com/google/fonts/tree/main/ofl/playfairdisplay
  PlayfairDisplay[wght].ttf
  PlayfairDisplay-Italic[wght].ttf

Usage (needs fonttools and brotli):
  python scripts/build-fonts.py <PlayfairDisplay[wght].ttf> <PlayfairDisplay-Italic[wght].ttf>
"""

import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "src", "assets", "fonts")

# The bottom edge of the "e" crossbar: points 3 and 4 of its single contour,
# at y=309 in the regular master (top edge at y=328).
E_BAR_POINTS = (3, 4)
E_BAR_BOTTOM_OLD = 309
E_BAR_BOTTOM_NEW = 292

# Google Fonts' own latin / latin-ext unicode-range split, so a guest only
# downloads latin-ext if a name on the page needs it. Keep in step with the
# unicode-range descriptors in src/styles/Fonts.css.
SUBSETS = {
    "latin": "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,"
             "U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,"
             "U+2212,U+2215,U+FEFF,U+FFFD",
    "latin-ext": "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,"
                 "U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,"
                 "U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
}


def parse_ranges(spec):
    codes = []
    for part in spec.split(","):
        part = part.strip()[2:]
        lo, _, hi = part.partition("-")
        codes.extend(range(int(lo, 16), int(hi or lo, 16) + 1))
    return codes


def thicken_e(font):
    glyf = font["glyf"]
    e = glyf["e"]
    coords = e.coordinates
    for i in E_BAR_POINTS:
        x, y = coords[i]
        if y != E_BAR_BOTTOM_OLD:
            sys.exit(f"'e' point {i} is at y={y}, expected {E_BAR_BOTTOM_OLD}: "
                     "the source font has changed, re-check the outline")
        coords[i] = (x, E_BAR_BOTTOM_NEW)
    e.recalcBounds(glyf)
    # Accented e's are composites of "e", so they pick the change up as-is.


def rename(font):
    for rec in font["name"].names:
        if rec.nameID in (1, 3, 4, 6, 16, 17, 21, 25):
            s = rec.toUnicode()
            s = s.replace("Playfair Display", "Wedding Serif").replace("PlayfairDisplay", "WeddingSerif")
            rec.string = s
    font["name"].setName(
        "Wedding Serif is Playfair Display with a thicker crossbar on the upright e, "
        "renamed as the SIL Open Font License requires of a modified version.",
        10, 3, 1, 0x409,
    )


def build(src, style_suffix, patch):
    for subset_name, spec in SUBSETS.items():
        font = TTFont(src)
        if patch:
            thicken_e(font)
        rename(font)

        opts = subset.Options()
        opts.layout_features = ["*"]
        opts.name_IDs = ["*"]
        opts.name_languages = ["*"]
        opts.notdef_outline = True
        opts.flavor = "woff2"
        subsetter = subset.Subsetter(opts)
        subsetter.populate(unicodes=parse_ranges(spec))
        subsetter.subset(font)

        out = os.path.join(OUT_DIR, f"WeddingSerif{style_suffix}-{subset_name}.woff2")
        font.flavor = "woff2"
        font.save(out)
        print(f"{out}  {os.path.getsize(out) // 1024} KB")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    os.makedirs(OUT_DIR, exist_ok=True)
    build(sys.argv[1], "", patch=True)
    build(sys.argv[2], "-Italic", patch=False)
