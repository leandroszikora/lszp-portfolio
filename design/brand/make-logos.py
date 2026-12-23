"""Generate the outlined logo SVGs in public/brand/ and public/favicon.svg.

The letterforms are outlines of Jost (SIL Open Font License 1.1,
https://github.com/indestructible-type/Jost), a geometric sans close to the
site's Avenir Next display face. Outlining them here means no SVG depends on
a font being installed, and the OFL allows using the outlines in a logo.

    python3 -m pip install fonttools skia-pathops
    curl -L -o Jost.ttf "https://github.com/google/fonts/raw/main/ofl/jost/Jost%5Bwght%5D.ttf"
    python3 design/brand/make-logos.py Jost.ttf

Run it from the repository root. Colours and geometry are defined below and
documented in design/brand.html; change them here, never in the SVG output.
"""
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

INK = "#141414"      # tile and text on light surfaces
BLACK = "#0E0E0E"    # dark surfaces (slides, dark tile background)
PAPER = "#FBFAF8"    # letters on the ink tile, tile on dark surfaces
CRIMSON = "#C8102E"  # the one red element

TILE = 64            # the mark is drawn in a 64 x 64 box
RADIUS = 14
BASELINE = 47.5      # puts "ls" plus the point at the optical centre of the tile
MARK_SIZE = 42       # font size of "ls" inside the tile, in tile units
POINT_R = 4.6        # the red data point, a little heavier than a full stop
POINT_GAP = 2.2

OUT = Path("public/brand")


def load(path, weight):
    font = TTFont(path)
    # overlap removal needs skia-pathops; without it Jost's variable outlines
    # keep overlapping contours that show as seams in some renderers.
    return instancer.instantiateVariableFont(
        font, {"wght": weight}, overlap=instancer.OverlapMode.REMOVE)


def fmt(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


def text_path(font, text, size, x, baseline, tracking=0.0):
    """Outline `text` at `size` units with its baseline at `baseline`.
    Returns (path data, left ink edge, right ink edge, top ink edge)."""
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    hmtx = font["hmtx"]
    upm = font["head"].unitsPerEm
    k = size / upm
    pen = SVGPathPen(glyphs, fmt)
    left = right = top = None
    cursor = x
    for ch in text:
        name = cmap[ord(ch)]
        adv, lsb = hmtx[name]
        if ch != " ":
            glyphs[name].draw(TransformPen(pen, (k, 0, 0, -k, cursor, baseline)))
            g = font["glyf"][name]
            g.recalcBounds(font["glyf"])
            l, r, t = cursor + g.xMin * k, cursor + g.xMax * k, baseline - g.yMax * k
            left = l if left is None else min(left, l)
            right = r if right is None else max(right, r)
            top = t if top is None else min(top, t)
        cursor += adv * k + tracking
    return pen.getCommands(), left, right, top


def mark_parts(bold):
    """'ls' and the point, centred in the tile. Returns (letters d, cx, cy)."""
    d, left, right, top = text_path(bold, "ls", MARK_SIZE, 0, BASELINE)
    width = (right - left) + POINT_GAP + 2 * POINT_R
    dx = (TILE - width) / 2 - left
    d, left, right, top = text_path(bold, "ls", MARK_SIZE, dx, BASELINE)
    return d, right + POINT_GAP + POINT_R, BASELINE - POINT_R, top


def circle_d(cx, cy, r):
    return (f"M{fmt(cx - r)} {fmt(cy)}a{fmt(r)} {fmt(r)} 0 1 0 {fmt(2 * r)} 0"
            f"a{fmt(r)} {fmt(r)} 0 1 0 {fmt(-2 * r)} 0Z")


def tile_d(x=0.0, y=0.0, s=TILE, r=RADIUS):
    return (f"M{fmt(x + r)} {fmt(y)}H{fmt(x + s - r)}A{r} {r} 0 0 1 {fmt(x + s)} {fmt(y + r)}"
            f"V{fmt(y + s - r)}A{r} {r} 0 0 1 {fmt(x + s - r)} {fmt(y + s)}H{fmt(x + r)}"
            f"A{r} {r} 0 0 1 {fmt(x)} {fmt(y + s - r)}V{fmt(y + r)}A{r} {r} 0 0 1 {fmt(x + r)} {fmt(y)}Z")


def svg(view_w, view_h, title, body, extra=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {fmt(view_w)} {fmt(view_h)}" '
            f'role="img" aria-labelledby="t"><title id="t">{title}</title>{extra}{body}</svg>\n')


def mark_body(letters, cx, cy, tile, ink, point, dx=0.0):
    t = f' transform="translate({fmt(dx)} 0)"' if dx else ""
    return (f'<g{t}><path fill="{tile}" d="{tile_d()}"/>'
            f'<path fill="{ink}" d="{letters}"/>'
            f'<path fill="{point}" d="{circle_d(cx, cy, POINT_R)}"/></g>')


def mono_mark_body(letters, cx, cy, dx=0.0):
    # One colour: letters and point are holes in the tile, so the mark works
    # in any single ink (fill="currentColor" follows the surrounding text).
    t = f' transform="translate({fmt(dx)} 0)"' if dx else ""
    return (f'<path{t} fill="currentColor" fill-rule="evenodd" '
            f'd="{tile_d()}{letters}{circle_d(cx, cy, POINT_R)}"/>')


def main(font_path):
    bold = load(font_path, 700)
    semi = load(font_path, 600)
    letters, cx, cy, _ = mark_parts(bold)
    OUT.mkdir(parents=True, exist_ok=True)
    title = "Leandro Szikora Panaia"

    files = {
        "ls-mark.svg": svg(TILE, TILE, title, mark_body(letters, cx, cy, INK, PAPER, CRIMSON)),
        "ls-mark-dark.svg": svg(TILE, TILE, title, mark_body(letters, cx, cy, PAPER, BLACK, CRIMSON)),
        "ls-mark-mono.svg": svg(TILE, TILE, title, mono_mark_body(letters, cx, cy)),
    }

    # Name lockup: the mark, then "leandro szikora" with its x-height matching
    # the mark's "s" and its baseline on the mark's baseline. Only the mark's
    # point is red, so the lockup keeps one red element.
    gap = 16
    word_size = 30
    word, wl, wr, _ = text_path(semi, "leandro szikora", word_size, 0, 0, tracking=-0.4)
    x0 = TILE + gap - wl
    word, wl, wr, _ = text_path(semi, "leandro szikora", word_size, x0, BASELINE, tracking=-0.4)
    width = wr + 2
    for name, tile, ink, text in (("lockup.svg", INK, PAPER, INK),
                                   ("lockup-dark.svg", PAPER, BLACK, PAPER)):
        body = mark_body(letters, cx, cy, tile, ink, CRIMSON) + f'<path fill="{text}" d="{word}"/>'
        files[name] = svg(width, TILE, title, body)
    files["lockup-mono.svg"] = svg(
        width, TILE, title,
        mono_mark_body(letters, cx, cy) + f'<path fill="currentColor" d="{word}"/>')

    for name, content in files.items():
        (OUT / name).write_text(content)

    # Browser tab icon: the light mark, switching to the paper tile when the
    # browser chrome is dark, where an ink tile would disappear.
    style = ("<style>.t{fill:%s}.l{fill:%s}@media (prefers-color-scheme:dark)"
             "{.t{fill:%s}.l{fill:%s}}</style>" % (INK, PAPER, PAPER, BLACK))
    fav = (f'<path class="t" d="{tile_d()}"/><path class="l" d="{letters}"/>'
           f'<path fill="{CRIMSON}" d="{circle_d(cx, cy, POINT_R)}"/>')
    Path("public/favicon.svg").write_text(svg(TILE, TILE, title, fav, style))
    print("wrote", ", ".join(sorted(files)), "and public/favicon.svg")


if __name__ == "__main__":
    main(sys.argv[1])
