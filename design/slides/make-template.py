"""Generate design/slides/talk-template.pptx, the personal talk slide template.

    python3 -m pip install python-pptx
    python3 design/slides/make-template.py

Run it from the repository root, after design/brand/make-logos.py: the mark
and the name are read from the outlined files in public/brand/ and drawn as
native vector shapes, so the deck needs no picture or font for the logo and
the shapes stay sharp at any projector size. Colours, type and the one-red
rule come from design/brand.html; change them here, never in the .pptx.

The deck is dark (black slides, paper text). On black, red text and the red
chart bar use crimson light #FF5A52, because crimson #C8102E is only 3.3 : 1
there; the mark's point keeps crimson, as in the logo files.
"""
import re
from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Pt

BLACK = "0E0E0E"
INK = "141414"
PAPER = "FBFAF8"
SLIDE_PAPER = "F4F1EC"
CRIMSON = "C8102E"
CRIMSON_LIGHT = "FF5A52"
GREY = "B9B4AA"
SOFT = "57544E"

DISPLAY = "Avenir Next"
BODY = "Helvetica Neue"
MONO = "Menlo"

PX = 6350                    # the deck is laid out on a 1920 x 1080 grid
W, H = 1920, 1080
MARGIN = 120
OUT = Path("design/slides/talk-template.pptx")
BRAND = Path("public/brand")


# --- outlined logo -> native freeform shapes --------------------------------

def svg_paths(path):
    """(fill, d) of every <path> in an SVG written by make-logos.py."""
    return re.findall(r'<path fill="#([0-9A-Fa-f]{6})" d="([^"]+)"', path.read_text())


def contours(d, steps=8):
    """Flatten SVG path data (M L H V Q Z, absolute, implicit repeats) into
    closed polygons. PowerPoint freeforms built by python-pptx take straight
    segments only; eight per quadratic curve is smooth at any slide size."""
    tokens = re.findall(r"[MLHVQZ]|-?\d*\.?\d+", d)
    out, cur, x, y, cmd, i = [], [], 0.0, 0.0, None, 0
    while i < len(tokens):
        t = tokens[i]
        if t.isalpha():
            cmd = t
            i += 1
            if cmd == "Z":
                out.append(cur)
                cur = []
            continue
        if cmd == "M":
            if cur:
                out.append(cur)
            x, y = float(tokens[i]), float(tokens[i + 1])
            cur = [(x, y)]
            i += 2
            cmd = "L"        # coordinates after M are implicit line-tos
        elif cmd == "L":
            x, y = float(tokens[i]), float(tokens[i + 1])
            cur.append((x, y))
            i += 2
        elif cmd == "H":
            x = float(tokens[i])
            cur.append((x, y))
            i += 1
        elif cmd == "V":
            y = float(tokens[i])
            cur.append((x, y))
            i += 1
        elif cmd == "Q":
            cx, cy, ex, ey = (float(v) for v in tokens[i:i + 4])
            for s in range(1, steps + 1):
                u = s / steps
                cur.append(((1 - u) ** 2 * x + 2 * (1 - u) * u * cx + u * u * ex,
                            (1 - u) ** 2 * y + 2 * (1 - u) * u * cy + u * u * ey))
            x, y = ex, ey
            i += 4
        else:
            raise ValueError(f"unsupported path command {cmd!r}")
    if cur:
        out.append(cur)
    return [c for c in out if len(c) > 2]


def fill(shape, hex_):
    shape.fill.solid()
    shape.fill.fore_color.rgb = RGBColor.from_string(hex_)
    shape.line.fill.background()


def outline(slide, d, x, y, scale, colour, name):
    """Draw path data d (in logo units) at slide px (x, y), scale px per unit."""
    polys = contours(d)
    k = scale * PX
    b = slide.shapes.build_freeform(polys[0][0][0], polys[0][0][1], scale=k)
    for n, poly in enumerate(polys):
        if n:
            b.move_to(*poly[0])
        b.add_line_segments(poly[1:], close=True)
    shape = b.convert_to_shape(Emu(int(x * PX)), Emu(int(y * PX)))
    fill(shape, colour)
    shape.shadow.inherit = False
    shape.name = name
    return shape


def mark(slide, x, y, size, tile, letters, point, with_name=None):
    """The ls mark: a rounded tile, the outlined letters and the point.
    with_name draws the name lockup's outlined words in that colour."""
    s = size / 64
    t = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, px(x), px(y), px(size), px(size))
    t.adjustments[0] = 14 / 64
    fill(t, tile)
    t.shadow.inherit = False
    t.name = "Mark tile"
    paths = svg_paths(BRAND / "lockup-dark.svg")
    outline(slide, paths[1][1], x, y, s, letters, "Mark letters")
    # the point is a circle in the logo files: cx 46.6, cy 42.9, r 4.6
    p = slide.shapes.add_shape(MSO_SHAPE.OVAL, px(x + (46.6 - 4.6) * s), px(y + (42.9 - 4.6) * s),
                               px(9.2 * s), px(9.2 * s))
    fill(p, point)
    p.shadow.inherit = False
    p.name = "Mark point"
    if with_name:
        outline(slide, paths[3][1], x, y, s, with_name, "Name")


# --- text helpers -----------------------------------------------------------

def px(v):
    return Emu(int(round(v * PX)))


def box(slide, x, y, w, h, name, anchor=MSO_ANCHOR.TOP):
    tb = slide.shapes.add_textbox(px(x), px(y), px(w), px(h))
    tb.name = name
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    return tf


def pt(size):
    """Type is sized in grid px like everything else; the 13.33 in slide is
    960 pt wide, so one grid px is half a point."""
    return Pt(size / 2)


def run(par, text, size, colour, font=BODY, bold=False, tracking=None):
    r = par.add_run()
    r.text = text
    r.font.size = pt(size)
    r.font.name = font
    r.font.bold = bold
    r.font.color.rgb = RGBColor.from_string(colour)
    if tracking is not None:   # hundredths of a point, as PowerPoint stores it
        r.font._element.set("spc", str(tracking))
    return r


def para(tf, first=False, align=PP_ALIGN.LEFT, space_after=0, line=None):
    p = tf.paragraphs[0] if first else tf.add_paragraph()
    p.alignment = align
    p.space_after = Pt(space_after)
    if line:
        p.line_spacing = line
    return p


def kicker(slide, x, y, w, text, colour=GREY):
    tf = box(slide, x, y, w, 40, "Kicker")
    run(para(tf, True), text.upper(), 26, colour, MONO, tracking=150)


def title(slide, text, x=MARGIN, y=MARGIN, w=W - 2 * MARGIN, h=200, size=80, stop=None):
    """The slide title goes in the layout's title placeholder so outlines,
    screen readers and the slide sorter see it. stop colours the full stop."""
    ph = slide.shapes.title
    ph.left, ph.top, ph.width, ph.height = px(x), px(y), px(w), px(h)
    tf = ph.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.TOP
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    p = para(tf, True, line=1.0)
    run(p, text, size, PAPER, DISPLAY, bold=True, tracking=-50)
    if stop:
        run(p, ".", size, stop, DISPLAY, bold=True)
    return ph


def footer(slide):
    """Context-grey mark (no red: the slide's red element is its point),
    the site address and the slide number."""
    mark(slide, MARGIN, H - 96, 40, GREY, BLACK, BLACK)
    tf = box(slide, MARGIN + 58, H - 96, 600, 40, "Site", MSO_ANCHOR.MIDDLE)
    run(para(tf, True), "leandroszikora.dev", 24, GREY, MONO, tracking=80)
    tf = box(slide, W - MARGIN - 200, H - 96, 200, 40, "Slide number", MSO_ANCHOR.MIDDLE)
    p = para(tf, True, align=PP_ALIGN.RIGHT)
    fld = p._p.makeelement(qn("a:fld"), {"id": "{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}",
                                          "type": "slidenum"})
    rpr = fld.makeelement(qn("a:rPr"), {"lang": "en-US", "sz": "1200"})
    sf = rpr.makeelement(qn("a:solidFill"), {})
    sf.append(sf.makeelement(qn("a:srgbClr"), {"val": GREY}))
    rpr.append(sf)
    rpr.append(rpr.makeelement(qn("a:latin"), {"typeface": MONO}))
    fld.append(rpr)
    t = fld.makeelement(qn("a:t"), {})
    t.text = "‹#›"
    fld.append(t)
    p._p.append(fld)


def notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


# --- theme ------------------------------------------------------------------

def brand_theme(prs):
    """Recolour and refont the default theme, and map the master to dark, so
    new slides, layouts and charts start in the brand. accent1 is context
    grey on purpose: a new chart starts grey and the speaker paints the one
    bar that answers the question red (accent2)."""
    master = prs.slide_master
    theme = next(r.target_part for r in master.part.rels.values() if r.reltype.endswith("/theme"))
    xml = theme.blob.decode("utf-8")
    colours = {"dk1": BLACK, "lt1": PAPER, "dk2": INK, "lt2": SLIDE_PAPER,
               "accent1": GREY, "accent2": CRIMSON_LIGHT, "accent3": CRIMSON,
               "accent4": SOFT, "accent5": "8A857C", "accent6": "3A3834",
               "hlink": PAPER, "folHlink": PAPER}
    for slot, hex_ in colours.items():
        xml = re.sub(rf"<a:{slot}>.*?</a:{slot}>",
                     f'<a:{slot}><a:srgbClr val="{hex_}"/></a:{slot}>', xml, flags=re.S)
    xml = re.sub(r'(<a:majorFont>\s*<a:latin typeface=")[^"]*', rf"\g<1>{DISPLAY}", xml)
    xml = re.sub(r'(<a:minorFont>\s*<a:latin typeface=")[^"]*', rf"\g<1>{BODY}", xml)
    xml = re.sub(r'<a:clrScheme name="[^"]*"', '<a:clrScheme name="Leandro Szikora"', xml)
    xml = re.sub(r'<a:fontScheme name="[^"]*"', '<a:fontScheme name="Leandro Szikora"', xml)
    xml = re.sub(r'<a:theme ([^>]*)name="[^"]*"', r'<a:theme \1name="Leandro Szikora"', xml)
    theme._blob = xml.encode("utf-8")
    clr_map = master._element.find(qn("p:clrMap"))
    clr_map.set("bg1", "dk1")
    clr_map.set("tx1", "lt1")
    clr_map.set("bg2", "dk2")
    clr_map.set("tx2", "lt2")
    master.background.fill.solid()
    master.background.fill.fore_color.rgb = RGBColor.from_string(BLACK)


# --- slides -----------------------------------------------------------------

def slide_title(prs, layout):
    s = prs.slides.add_slide(layout)
    mark(s, MARGIN, MARGIN, 128, PAPER, BLACK, CRIMSON)
    kicker(s, MARGIN, 430, 1400, "Event name · City · 2027")
    title(s, "Governance that scales", y=480, h=170, size=136)
    tf = box(s, MARGIN, 670, 1500, 70, "Subtitle")
    run(para(tf, True), "From one Unity Catalog to a data mesh", 52, GREY, BODY)
    tf = box(s, MARGIN, 850, 1400, 110, "Speaker")
    run(para(tf, True, space_after=6), "Leandro Szikora Panaia", 40, PAPER, DISPLAY, bold=True)
    run(para(tf), "STAFF ML ENGINEER · BARCELONA", 24, GREY, MONO, tracking=150)
    notes(s, "Title slide. The red element is the mark's point, so nothing else on this slide "
             "is red: the title has no red full stop. Replace the event, title and subtitle; "
             "keep the title to one line.")


def slide_section(prs, layout):
    s = prs.slides.add_slide(layout)
    tf = box(s, MARGIN, 330, 600, 130, "Section number")
    run(para(tf, True), "02", 110, GREY, MONO)
    title(s, "From one catalog to a mesh", y=480, h=360, w=1500, size=150, stop=CRIMSON_LIGHT)
    footer(s)
    notes(s, "Section divider. The red element is the title's full stop. Keep the title to two "
             "short lines at most; the number counts the sections of the talk.")


def slide_chart(prs, layout):
    s = prs.slides.add_slide(layout)
    kicker(s, MARGIN, MARGIN, 1200, "Onboarding a new team")
    title(s, "Days to give a team its own lakehouse", y=MARGIN + 50, h=110)
    data = CategoryChartData()
    data.categories = ["2022", "2023", "2024", "2025"]
    data.add_series("Days", (21, 14, 9, 2))
    frame = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, px(MARGIN - 20), px(330),
                               px(1220), px(560), data)
    frame.name = "Chart"
    chart = frame.chart
    chart.has_legend = False
    chart.has_title = False
    chart.font.name = MONO
    chart.font.size = pt(28)
    chart.font.color.rgb = RGBColor.from_string(GREY)
    plot = chart.plots[0]
    plot.gap_width = 60
    plot.has_data_labels = True
    labels = plot.data_labels
    labels.position = XL_LABEL_POSITION.OUTSIDE_END
    labels.font.size = pt(32)
    labels.font.name = MONO
    labels.font.color.rgb = RGBColor.from_string(GREY)
    series = plot.series[0]
    fill(series.format, GREY)
    fill(series.points[3].format, CRIMSON_LIGHT)
    value = chart.value_axis
    value.visible = False
    value.has_major_gridlines = False
    cats = chart.category_axis
    cats.format.line.color.rgb = RGBColor.from_string(SOFT)
    cats.has_major_gridlines = False
    cats.tick_labels.font.color.rgb = RGBColor.from_string(GREY)
    tf = box(s, 1400, 420, 400, 400, "Takeaway")
    run(para(tf, True, space_after=12), "2 days", 72, PAPER, DISPLAY, bold=True)
    run(para(tf, line=1.15), "once every team got its own catalog.", 36, GREY, BODY)
    tf = box(s, MARGIN, 900, 1300, 30, "Source")
    run(para(tf, True), "SOURCE · SAMPLE NUMBERS, REPLACE WITH YOURS", 20, SOFT, MONO, tracking=120)
    footer(s)
    notes(s, "Content with a chart. The bar that answers the question is the slide's only red; "
             "every other bar stays context grey (the theme's first accent, so new charts start "
             "grey). Right-click the chart and choose Edit Data to change the numbers. The numbers "
             "here are samples.")


def slide_number(prs, layout):
    s = prs.slides.add_slide(layout)
    kicker(s, MARGIN, MARGIN, 1200, "Data mesh in production")
    title(s, "Teams that own their data", y=MARGIN + 50, h=110)
    tf = box(s, MARGIN, 330, 1400, 400, "Big number", MSO_ANCHOR.BOTTOM)
    run(para(tf, True, line=0.9), "30", 440, CRIMSON_LIGHT, DISPLAY, bold=True, tracking=-400)
    tf = box(s, MARGIN, 760, 1500, 140, "Caption")
    run(para(tf, True, line=1.15), "teams, each publishing to its own lakehouse.", 56, GREY, BODY)
    footer(s)
    notes(s, "Big number. The number is the slide's only red. One number per slide; say what it "
             "counts in the caption. The number here is a sample.")


def slide_quote(prs, layout):
    s = prs.slides.add_slide(layout)
    tf = box(s, MARGIN - 8, 110, 300, 300, "Quote mark")
    run(para(tf, True, line=1.0), "“", 400, CRIMSON_LIGHT, DISPLAY, bold=True)
    tf = box(s, MARGIN, 380, 1560, 380, "Quote")
    run(para(tf, True, line=1.1), "Governance only scales when the teams who own the data "
        "also own the rules.", 96, PAPER, DISPLAY, bold=True, tracking=-50)
    tf = box(s, MARGIN, 800, 1300, 40, "Attribution")
    run(para(tf, True), "NAME SURNAME · ROLE, COMPANY", 28, GREY, MONO, tracking=150)
    footer(s)
    notes(s, "Quote. The opening quotation mark is the slide's only red. Quote people verbatim "
             "and keep the original language; put the name and role in the attribution.")


CODE = [
    ("-- one catalog per team", "comment"),
    ("CREATE CATALOG IF NOT EXISTS sales;", "code"),
    ("GRANT USE CATALOG ON CATALOG sales TO `team-sales`;", "code"),
    ("ALTER CATALOG sales OWNER TO `team-sales`;", "point"),
]


def slide_code(prs, layout):
    s = prs.slides.add_slide(layout)
    kicker(s, MARGIN, MARGIN, 1200, "Unity Catalog · SQL")
    title(s, "Ownership is one statement", y=MARGIN + 50, h=110)
    panel_y, panel_h, line_h = 340, 440, 80
    panel = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, px(MARGIN), px(panel_y),
                               px(W - 2 * MARGIN), px(panel_h))
    panel.adjustments[0] = 0.04
    fill(panel, INK)
    panel.shadow.inherit = False
    panel.name = "Code panel"
    top = panel_y + (panel_h - line_h * len(CODE)) / 2
    tf = box(s, MARGIN + 80, top, W - 2 * MARGIN - 120, line_h * len(CODE), "Code")
    for n, (text, kind) in enumerate(CODE):
        p = para(tf, n == 0)
        p.line_spacing = pt(line_h)
        run(p, text, 44, GREY if kind == "comment" else PAPER, MONO)
        if kind == "point":
            bar = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, px(MARGIN + 40),
                                     px(top + n * line_h + 14), px(10), px(line_h - 28))
            fill(bar, CRIMSON_LIGHT)
            bar.shadow.inherit = False
            bar.name = "Highlighted line"
    footer(s)
    notes(s, "Code. The bar beside the line that matters is the slide's only red; the code itself "
             "stays paper, with comments in grey. Keep it to about eight lines of 55 characters "
             "at this size so the back row can read it.")


def slide_closing(prs, layout):
    s = prs.slides.add_slide(layout)
    title(s, "Thank you", y=260, h=220, size=180)
    tf = box(s, MARGIN, 540, 1400, 260, "Contact")
    links = [("leandroszikora.dev", "https://leandroszikora.dev"),
             ("linkedin.com/in/leandro-szikora", "https://www.linkedin.com/in/leandro-szikora/"),
             ("github.com/leandroszikora", "https://github.com/leandroszikora")]
    for n, (text, url) in enumerate(links):
        r = run(para(tf, n == 0, space_after=10), text, 40, PAPER, MONO)
        r.hyperlink.address = url
    mark(s, MARGIN, H - MARGIN - 64, 64, PAPER, BLACK, CRIMSON, with_name=PAPER)
    notes(s, "Closing. The lockup's point is the slide's only red, as on the title slide. "
             "The links open the site, LinkedIn and GitHub when the deck is shared as a PDF.")


def main():
    prs = Presentation()
    prs.slide_width, prs.slide_height = px(W), px(H)
    brand_theme(prs)
    layout = next(l for l in prs.slide_layouts if l.name == "Title Only")
    for build in (slide_title, slide_section, slide_chart, slide_number,
                  slide_quote, slide_code, slide_closing):
        build(prs, layout)
    props = prs.core_properties
    props.title = "Talk template · Leandro Szikora Panaia"
    props.author = "Leandro Szikora Panaia"
    props.last_modified_by = "Leandro Szikora Panaia"
    props.revision = 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    prs.save(OUT)
    print("wrote", OUT)


if __name__ == "__main__":
    main()
