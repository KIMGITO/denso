"""Build docs/presentation/Denso-walkthrough.pptx from deck_content.py.
Needs python-pptx and Pillow:  python3 docs/presentation/build_deck.py
"""
import os, re, sys
from lxml import etree
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from deck_content import S

IMG = os.path.join(ROOT, "documentation/images/screens")
LOGO = os.path.join(ROOT, "public/logo.png")
NARRATION_DIR = os.path.join(HERE, "narration")
OUT = os.path.join(HERE, "Denso-walkthrough.pptx")

# Refined Palette
NAVY = RGBColor(0x0F, 0x17, 0x2A)       # Deep Slate Navy
NAVY_MID = RGBColor(0x1E, 0x29, 0x3B)   # Elevated Slate
AMBER = RGBColor(0xF5, 0x9E, 0x0B)      # Warm Amber Accent
AMBER_DARK = RGBColor(0xB4, 0x53, 0x09) # High-contrast Amber text
AMBER_SOFT = RGBColor(0xFE, 0xF3, 0xC7) # Soft Highlight Tint
TEAL_SOFT = RGBColor(0xE0, 0xF2, 0xFE)  # Interactive Chip Tint
TEAL_LINE = RGBColor(0x02, 0x84, 0xC7)  # Interactive Chip Border
GREY = RGBColor(0x64, 0x74, 0x8B)
LIGHT = RGBColor(0xF8, 0xFA, 0xFC)
WHITE = RGBColor(255, 255, 255)
LINE = RGBColor(0xE2, 0xE8, 0xF0)
SOFT = RGBColor(0xCB, 0xD5, 0xE1)
FONT = "Calibri"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]

# ---------- drawing & interactivity helpers ----------
def box(slide, x, y, w, h, fill=None, line=None, shape=MSO_SHAPE.RECTANGLE, radius=None, line_w=1):
    r = slide.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if fill is None:
        r.fill.background()
    else:
        r.fill.solid()
        r.fill.fore_color.rgb = fill
    if line is None:
        r.line.fill.background()
    else:
        r.line.color.rgb = line
        r.line.width = Pt(line_w)
    if radius is not None and shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        r.adjustments[0] = radius
    r.shadow.inherit = False
    return r

def write(shape_or_slide, s, size=16, bold=False, color=NAVY, align=None, anchor=None, xywh=None, spacing=None):
    if xywh:
        shape = shape_or_slide.shapes.add_textbox(*[Inches(v) for v in xywh])
    else:
        shape = shape_or_slide
    tf = shape.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.14)
    tf.margin_top = tf.margin_bottom = Inches(0.08)
    if anchor:
        tf.vertical_anchor = anchor
    for i, line in enumerate(s.split("\n")):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = line
        p.font.size = Pt(size)
        p.font.bold = bold
        p.font.color.rgb = color
        p.font.name = FONT
        p.alignment = align if align is not None else PP_ALIGN.LEFT
        if spacing:
            p.space_after = Pt(spacing)
    return shape

def link_to_slide(shape, target_slide):
    """Make a shape clickable to jump directly to another slide in Slide Show mode."""
    if shape is not None and target_slide is not None:
        shape.click_action.target_slide = target_slide

def picture(slide, path, x, y, w, h):
    iw, ih = Image.open(path).size
    sc = min(w / iw, h / ih)
    pw, ph = iw * sc, ih * sc
    return slide.shapes.add_picture(path, Inches(x + (w - pw) / 2), Inches(y + (h - ph) / 2), Inches(pw), Inches(ph))

def logo(slide, x, y, size):
    if os.path.exists(LOGO):
        return slide.shapes.add_picture(LOGO, Inches(x), Inches(y), Inches(size), Inches(size))
    b = box(slide, x, y, size, size, AMBER, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.25)
    write(b, "D", int(size * 28), True, NAVY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
    return b

def attach_narration(slide, slide_index):
    """Embed narration audio (slide_01.mp3/.wav/.m4a or 01.mp3/.wav/.m4a) if present."""
    if not os.path.isdir(NARRATION_DIR):
        return
    num = f"{slide_index + 1:02d}"
    candidates = [
        f"slide_{num}.mp3", f"slide_{num}.wav", f"slide_{num}.m4a",
        f"{num}.mp3", f"{num}.wav", f"{num}.m4a",
    ]
    for name in candidates:
        audio_path = os.path.join(NARRATION_DIR, name)
        if os.path.exists(audio_path):
            mime = {
                ".mp3": "audio/mpeg",
                ".wav": "audio/wav",
                ".m4a": "audio/mp4",
            }[os.path.splitext(name)[1].lower()]
            slide.shapes.add_movie(
                audio_path,
                Inches(0.5), Inches(7.05), Inches(0.35), Inches(0.35),
                poster_frame_image=None,
                mime_type=mime,
            )
            break

# ---------- pre-allocate slides & build smart navigation maps ----------
SLIDES = [prs.slides.add_slide(BLANK) for _ in S]
HOME_SLIDE = SLIDES[0]
END_SLIDE = SLIDES[-1]

SECTION_SLIDES = []      # [(section_title, slide_obj), ...]
TITLE_TO_SLIDE = {}      # normalized title -> slide_obj
PARENT_PARTS = {}        # parent_title_lower -> [(part_title_lower, slide_obj), ...]

for idx, d in enumerate(S):
    sl = SLIDES[idx]
    t_low = d.get("title", "").strip().lower()
    if t_low and d["kind"] != "title":
        TITLE_TO_SLIDE[t_low] = sl
    if d["kind"] == "section":
        SECTION_SLIDES.append((d["title"], sl))
    elif d["kind"] == "part":
        p_low = d["parent"].strip().lower()
        PARENT_PARTS.setdefault(p_low, []).append((t_low, sl))

def find_part_slide_for_chip(screen_title, chip_label):
    """Match a screen's 'parts' chip to its detail part slide."""
    parts = PARENT_PARTS.get(screen_title.strip().lower(), [])
    c = chip_label.strip().lower()
    if len(c) < 3:
        return None
    for part_title, sl in parts:
        if c == part_title or c in part_title or re.search(rf"\b{re.escape(c)}\b", part_title):
            return sl
    return None

def resolve_next_target(idx, nxt_text):
    """Resolve NEXT bar destination: matches named target slide/section, otherwise advances sequentially."""
    if nxt_text:
        clean = nxt_text.strip().lower()
        for sec_title, sec_sl in SECTION_SLIDES:
            sec_prefix = sec_title.split(".")[0].strip().lower()
            if clean.startswith(sec_prefix) or sec_title.lower() in clean:
                return sec_sl
        for title_key, target_sl in TITLE_TO_SLIDE.items():
            if len(title_key) > 3 and (title_key in clean or clean.startswith(title_key)):
                return target_sl
    return SLIDES[idx + 1] if idx + 1 < len(SLIDES) else HOME_SLIDE

# ---------- header & footer bars ----------
page = [0]
def header(slide, title, kicker, home_slide=None, section_slide=None):
    box(slide, 0, 0, 13.333, 1.05, NAVY)
    box(slide, 0, 1.05, 13.333, 0.05, AMBER)

    lg = logo(slide, 0.35, 0.2, 0.65)
    link_to_slide(lg, home_slide)

    k_box = write(slide, kicker.upper(), 10.5, True, AMBER, xywh=(1.15, 0.12, 8.8, 0.32))
    if section_slide:
        link_to_slide(k_box, section_slide)

    write(slide, title, 24, True, WHITE, xywh=(1.15, 0.4, 9.2, 0.6))

    # Interactive Section Jump Pills in Header (A, B, C, D, End)
    if SECTION_SLIDES:
        pill_w = 0.34
        gap = 0.06
        start_x = 11.65 - len(SECTION_SLIDES) * (pill_w + gap)
        labels = ["A", "B", "C", "D", "★"]
        for i, (_, sec_sl) in enumerate(SECTION_SLIDES):
            is_cur = (sec_sl == section_slide)
            px = start_x + i * (pill_w + gap)
            p_box = box(slide, px, 0.32, pill_w, 0.4,
                        AMBER if is_cur else NAVY_MID,
                        AMBER if is_cur else SOFT,
                        MSO_SHAPE.ROUNDED_RECTANGLE, 0.3, line_w=1)
            lbl = labels[i] if i < len(labels) else str(i + 1)
            write(p_box, lbl, 10, True, NAVY if is_cur else WHITE, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
            p_box.text_frame.margin_left = p_box.text_frame.margin_right = 0
            link_to_slide(p_box, sec_sl)

    # Interactive Index Button
    if home_slide:
        home_btn = box(slide, 11.78, 0.32, 1.12, 0.4, NAVY_MID, AMBER, MSO_SHAPE.ROUNDED_RECTANGLE, 0.3, line_w=1)
        write(home_btn, "⌂ INDEX", 10, True, AMBER, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
        link_to_slide(home_btn, home_slide)

    page[0] += 1
    write(slide, f"Denso Walkthrough  ·  {page[0]} / {len(SLIDES)}", 10, False, GREY, PP_ALIGN.RIGHT, xywh=(9.3, 7.12, 3.8, 0.3))

def next_bar(slide, nxt, target_slide=None):
    if not nxt:
        return None
    b = box(slide, 0.5, 6.42, 12.33, 0.56, AMBER_SOFT, AMBER, MSO_SHAPE.ROUNDED_RECTANGLE, 0.25, line_w=1)
    write(b, "NEXT   →   " + nxt, 14, True, NAVY, anchor=MSO_ANCHOR.MIDDLE)
    link_to_slide(b, target_slide)
    return b

def shot(slide, img, x, y, w, h, label):
    shadow = box(slide, x + 0.06, y + 0.06, w, h, LINE, None, MSO_SHAPE.ROUNDED_RECTANGLE, 0.04)
    frame = box(slide, x, y, w, h, WHITE, LINE, MSO_SHAPE.ROUNDED_RECTANGLE, 0.04, line_w=1.5)
    if img and os.path.exists(os.path.join(IMG, img)):
        pic = picture(slide, os.path.join(IMG, img), x + 0.14, y + 0.14, w - 0.28, h - 0.28)
        return [shadow, frame, pic]
    write(frame, "Screen Preview\n" + label, 16, False, GREY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
    return [shadow, frame]

# ---------- varied OpenXML animations & transitions ----------
_id = [0]
def nid():
    _id[0] += 1
    return _id[0]

P = "http://schemas.openxmlformats.org/presentationml/2006/main"

def anim_effect(spid, delay, style="fade", dur=400):
    vis = f'''<p:set><p:cBhvr><p:cTn id="{nid()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>
<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr>
<p:to><p:strVal val="visible"/></p:to></p:set>'''

    if style == "fade":
        return f'''<p:par><p:cTn id="{nid()}" presetID="10" presetClass="entr" presetSubtype="0" fill="hold" grpId="0" nodeType="withEffect">
<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{vis}
<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{nid()}" dur="{dur}"/>
<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>
</p:childTnLst></p:cTn></p:par>'''

    if style == "zoom":
        return f'''<p:par><p:cTn id="{nid()}" presetID="23" presetClass="entr" presetSubtype="16" fill="hold" grpId="0" nodeType="withEffect">
<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{vis}
<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{nid()}" dur="{dur}"/>
<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>
<p:animScale><p:cBhvr><p:cTn id="{nid()}" dur="{dur}" fill="hold"/>
<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr>
<p:by x="100000" y="100000"/><p:from x="88000" y="88000"/><p:to x="100000" y="100000"/></p:animScale>
</p:childTnLst></p:cTn></p:par>'''

    if style.startswith("wipe"):
        direction = {"wipe_right": "fromLeft", "wipe_left": "fromRight",
                     "wipe_down": "fromTop", "wipe_up": "fromBottom"}.get(style, "fromLeft")
        sub = {"wipe_right": 8, "wipe_left": 2, "wipe_down": 1, "wipe_up": 4}.get(style, 8)
        return f'''<p:par><p:cTn id="{nid()}" presetID="22" presetClass="entr" presetSubtype="{sub}" fill="hold" grpId="0" nodeType="withEffect">
<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{vis}
<p:animEffect transition="in" filter="wipe({direction})"><p:cBhvr><p:cTn id="{nid()}" dur="{dur}"/>
<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>
</p:childTnLst></p:cTn></p:par>'''

    offsets = {
        "fly_bottom": ("#ppt_x", "#ppt_y+0.07", 4),
        "fly_top":    ("#ppt_x", "#ppt_y-0.07", 1),
        "fly_left":   ("#ppt_x-0.07", "#ppt_y", 8),
        "fly_right":  ("#ppt_x+0.07", "#ppt_y", 2),
    }
    sx, sy, sub = offsets.get(style, ("#ppt_x", "#ppt_y+0.07", 4))
    return f'''<p:par><p:cTn id="{nid()}" presetID="2" presetClass="entr" presetSubtype="{sub}" fill="hold" grpId="0" nodeType="withEffect">
<p:stCondLst><p:cond delay="{delay}"/></p:stCondLst><p:childTnLst>{vis}
<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="{nid()}" dur="{dur}"/>
<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl></p:cBhvr></p:animEffect>
<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base" tmFilter="0,0; 25000,52000; 50000,82000; 75000,96000; 100000,100000"><p:cTn id="{nid()}" dur="{dur}" fill="hold"/>
<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>ppt_x</p:attrName></p:attrNameLst></p:cBhvr>
<p:tavLst><p:tav tm="0"><p:val><p:strVal val="{sx}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="#ppt_x"/></p:val></p:tav></p:tavLst></p:anim>
<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base" tmFilter="0,0; 25000,52000; 50000,82000; 75000,96000; 100000,100000"><p:cTn id="{nid()}" dur="{dur}" fill="hold"/>
<p:tgtEl><p:spTgt spid="{spid}"/></p:tgtEl><p:attrNameLst><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr>
<p:tavLst><p:tav tm="0"><p:val><p:strVal val="{sy}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="#ppt_y"/></p:val></p:tav></p:tavLst></p:anim>
</p:childTnLst></p:cTn></p:par>'''

def transition(slide, kind="fade"):
    trans_map = {
        "fade":  f'<p:transition xmlns:p="{P}" spd="med"><p:fade/></p:transition>',
        "push":  f'<p:transition xmlns:p="{P}" spd="med"><p:push dir="l"/></p:transition>',
        "cover": f'<p:transition xmlns:p="{P}" spd="med"><p:cover dir="l"/></p:transition>',
        "wipe":  f'<p:transition xmlns:p="{P}" spd="med"><p:wipe dir="r"/></p:transition>',
        "split": f'<p:transition xmlns:p="{P}" spd="med"><p:split orient="vert" dir="out"/></p:transition>',
        "zoom":  f'<p:transition xmlns:p="{P}" spd="med"><p:zoom dir="in"/></p:transition>',
    }
    slide._element.append(etree.fromstring(trans_map.get(kind, trans_map["fade"])))

def animate(slide, groups, trans="fade", step_delay=160):
    groups = [g for g in groups if g[0] is not None]
    _id[0] = 2
    effects = []
    cur_delay = 0
    for sh, spec in groups:
        if isinstance(spec, tuple):
            style, delta = spec
            cur_delay += delta
        else:
            style = spec
            cur_delay += step_delay
        effects.append(anim_effect(sh.shape_id, max(0, cur_delay - step_delay), style))

    blds = "".join(f'<p:bldP spid="{sh.shape_id}" grpId="0" animBg="1"/>' for sh, _ in groups
                   if sh.shape_type != 13)
    xml = f'''<p:timing xmlns:p="{P}"><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>
<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>
<p:par><p:cTn id="900" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst>
<p:par><p:cTn id="901" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>{"".join(effects)}</p:childTnLst></p:cTn></p:par>
</p:childTnLst></p:cTn></p:par>
</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>
<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>
</p:childTnLst></p:cTn></p:par></p:tnLst>{"<p:bldLst>" + blds + "</p:bldLst>" if blds else ""}</p:timing>'''
    transition(slide, trans)
    slide._element.append(etree.fromstring(xml))

def notes(slide, s):
    slide.notes_slide.notes_text_frame.text = s

# ---------- slide makers ----------
def make_title(s, idx, d):
    is_closing = (idx == len(SLIDES) - 1 and idx > 0)
    box(s, 0, 0, 13.333, 7.5, NAVY)
    box(s, 0.35, 0.35, 12.633, 6.8, None, NAVY_MID, MSO_SHAPE.ROUNDED_RECTANGLE, 0.02, line_w=1.5)

    if is_closing:
        lg = logo(s, 5.92, 1.35, 1.5)
        link_to_slide(lg, HOME_SLIDE)
        t = write(s, d["title"], 54, True, WHITE, PP_ALIGN.CENTER, xywh=(1, 3.05, 11.33, 1.1))
        bar = box(s, 6.17, 4.18, 1.0, 0.07, AMBER)
        sub = write(s, d["sub"], 22, False, SOFT, PP_ALIGN.CENTER, xywh=(1.5, 4.4, 10.33, 0.7))

        restart_btn = box(s, 5.26, 5.45, 2.8, 0.56, AMBER, None, MSO_SHAPE.ROUNDED_RECTANGLE, 0.3)
        write(restart_btn, "↺  Back to Overview", 14, True, NAVY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
        link_to_slide(restart_btn, HOME_SLIDE)

        animate(s, [(lg, "zoom"), (t, "fade"), (bar, "wipe_right"), (sub, "fly_bottom"), (restart_btn, "zoom")],
                trans="zoom", step_delay=180)
        notes(s, d["sub"])
        return

    lg = logo(s, 6.02, 0.65, 1.3)
    t = write(s, d["title"], 52, True, WHITE, PP_ALIGN.CENTER, xywh=(1, 2.08, 11.33, 0.95))
    bar = box(s, 6.07, 3.08, 1.2, 0.07, AMBER)
    sub = write(s, d["sub"], 19.5, False, SOFT, PP_ALIGN.CENTER, xywh=(1.4, 3.3, 10.53, 0.85))

    anims = [(lg, "zoom"), (t, "fade"), (bar, "wipe_right"), (sub, "fly_bottom")]

    if SECTION_SLIDES:
        lbl = write(s, "INTERACTIVE WALKTHROUGH  —  SELECT A SECTION TO JUMP", 10.5, True, AMBER, PP_ALIGN.CENTER, xywh=(1.5, 4.42, 10.33, 0.32))
        anims.append((lbl, "fade"))
        rows = [SECTION_SLIDES[:3], SECTION_SLIDES[3:]]
        card_w, card_h, gap_x, gap_y = 3.55, 0.88, 0.28, 0.22
        for r_idx, row_items in enumerate(rows):
            row_w = len(row_items) * card_w + (len(row_items) - 1) * gap_x
            start_x = (13.333 - row_w) / 2
            by = 4.82 + r_idx * (card_h + gap_y)
            for c_idx, (sec_title, sec_sl) in enumerate(row_items):
                bx = start_x + c_idx * (card_w + gap_x)
                card = box(s, bx, by, card_w, card_h, NAVY_MID, AMBER, MSO_SHAPE.ROUNDED_RECTANGLE, 0.16, line_w=1)
                accent = box(s, bx, by + 0.16, 0.08, card_h - 0.32, AMBER)
                write(card, sec_title + "\nJump to section  →", 13.5, True, WHITE, PP_ALIGN.LEFT, MSO_ANCHOR.MIDDLE)
                card.text_frame.margin_left = Inches(0.24)
                card.text_frame.paragraphs[1].font.size = Pt(10.5)
                card.text_frame.paragraphs[1].font.bold = False
                card.text_frame.paragraphs[1].font.color.rgb = AMBER
                link_to_slide(card, sec_sl)
                anims.append((card, ("zoom", 110)))
                anims.append((accent, ("wipe_down", 0)))

    animate(s, anims, trans="split", step_delay=170)
    notes(s, d["sub"])

def make_section(s, idx, d):
    box(s, 0, 0, 13.333, 7.5, NAVY)
    stripe = box(s, 0, 0, 0.22, 7.5, AMBER)
    lg = logo(s, 0.75, 0.55, 0.75)
    link_to_slide(lg, HOME_SLIDE)

    home_btn = box(s, 11.4, 0.65, 1.35, 0.45, NAVY_MID, AMBER, MSO_SHAPE.ROUNDED_RECTANGLE, 0.35, line_w=1)
    write(home_btn, "⌂  OVERVIEW", 10.5, True, AMBER, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
    link_to_slide(home_btn, HOME_SLIDE)

    sec_num = sum(1 for k in S[:idx + 1] if k["kind"] == "section")
    badge = write(s, f"SECTION  0{sec_num}", 13, True, AMBER, xywh=(0.75, 2.5, 5, 0.4))
    bar = box(s, 0.75, 3.0, 1.6, 0.08, AMBER)
    t = write(s, d["title"], 46, True, WHITE, xywh=(0.75, 3.2, 11.8, 1.15))
    sub = write(s, d["sub"], 21, False, SOFT, xywh=(0.75, 4.45, 11.2, 1.1))

    cta = box(s, 0.75, 5.82, 2.75, 0.56, AMBER, None, MSO_SHAPE.ROUNDED_RECTANGLE, 0.3)
    write(cta, "Explore Section   →", 14, True, NAVY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
    if idx + 1 < len(SLIDES):
        link_to_slide(cta, SLIDES[idx + 1])

    animate(s, [
        (stripe, "wipe_down"),
        (badge, "fade"),
        (bar, "wipe_right"),
        (t, "fly_left"),
        (sub, "fade"),
        (cta, "zoom")
    ], trans="push", step_delay=165)
    notes(s, d["title"] + ". " + d["sub"])

def make_screen(s, idx, d, cur_sec):
    header(s, d["title"], "Screen  ·  " + d["group"], HOME_SLIDE, cur_sec)
    frame = shot(s, d["img"], 0.5, 1.35, 6.7, 4.88, d["title"])
    x = 7.45
    w = 5.38

    what = box(s, x, 1.35, w, 1.36, LIGHT, LINE, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06, line_w=1)
    what_bar = box(s, x, 1.48, 0.08, 1.1, AMBER)
    write(what, "WHAT IT DOES\n" + d["what"], 14, False, NAVY, anchor=MSO_ANCHOR.TOP)
    what.text_frame.margin_left = Inches(0.24)
    what.text_frame.paragraphs[0].font.size = Pt(10.5)
    what.text_frame.paragraphs[0].font.bold = True
    what.text_frame.paragraphs[0].font.color.rgb = AMBER_DARK

    why = box(s, x, 2.84, w, 1.22, LIGHT, LINE, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06, line_w=1)
    why_bar = box(s, x, 2.96, 0.08, 0.98, NAVY)
    write(why, "WHY IT MATTERS\n" + d["why"], 14, False, NAVY, anchor=MSO_ANCHOR.TOP)
    why.text_frame.margin_left = Inches(0.24)
    why.text_frame.paragraphs[0].font.size = Pt(10.5)
    why.text_frame.paragraphs[0].font.bold = True
    why.text_frame.paragraphs[0].font.color.rgb = GREY

    anims = [(f, "zoom") for f in frame] + [
        (what, "fly_right"), (what_bar, ("wipe_down", 0)),
        (why, "fly_right"), (why_bar, ("wipe_down", 0))
    ]

    if d["parts"]:
        has_links = any(find_part_slide_for_chip(d["title"], p) for p in d["parts"])
        sub_lbl = "INSIDE THIS SCREEN  (CLICK HIGHLIGHTED TABS TO JUMP)" if has_links else "INSIDE THIS SCREEN"
        anims.append((write(s, sub_lbl, 10, True, AMBER_DARK, xywh=(x, 4.18, w, 0.3)), "fade"))
        cx, cy = x, 4.5
        for p in d["parts"]:
            target_part = find_part_slide_for_chip(d["title"], p)
            label_txt = f"{p} ↗" if target_part else p
            cw = min(w, 0.28 + 0.086 * len(label_txt))
            if cx + cw > x + w:
                cx = x
                cy += 0.44
            if cy > 5.85:
                break
            chip = box(s, cx, cy, cw, 0.36,
                       TEAL_SOFT if target_part else WHITE,
                       TEAL_LINE if target_part else LINE,
                       MSO_SHAPE.ROUNDED_RECTANGLE, 0.5, line_w=1.2 if target_part else 1)
            write(chip, label_txt, 10.5, bool(target_part), NAVY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
            chip.text_frame.margin_left = chip.text_frame.margin_right = Inches(0.06)
            if target_part:
                link_to_slide(chip, target_part)
            anims.append((chip, ("zoom", 85)))
            cx += cw + 0.09

    nxt_target = resolve_next_target(idx, d["next"])
    anims.append((next_bar(s, d["next"], nxt_target), "wipe_right"))
    animate(s, anims, trans="cover", step_delay=150)
    notes(s, f"{d['title']}. What it does: {d['what']} Why it matters: {d['why']}"
             + (f" Inside it: {', '.join(d['parts'])}." if d["parts"] else "") + (f" Next: {d['next']}." if d["next"] else ""))

def make_part(s, idx, d, cur_sec):
    parent_slide = TITLE_TO_SLIDE.get(d["parent"].strip().lower(), cur_sec)
    header(s, d["title"], d["parent"] + "  ›  " + d["title"], HOME_SLIDE, parent_slide)
    anims = []
    if d.get("img"):
        anims += [(f, "zoom") for f in shot(s, d["img"], 0.5, 1.35, 5.2, 4.88, d["parent"])]
        x, w = 6.0, 6.83
    else:
        x, w = 0.5, 12.33

    n = len(d["points"])
    gap = 0.16
    h = min(1.12, (4.88 - gap * (n - 1)) / n)
    for i, pt in enumerate(d["points"]):
        y = 1.35 + i * (h + gap)
        card = box(s, x, y, w, h, LIGHT, LINE, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.1, line_w=1)
        num = box(s, x + 0.2, y + (h - 0.5) / 2, 0.5, 0.5, AMBER, shape=MSO_SHAPE.OVAL)
        write(num, str(i + 1), 16, True, NAVY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
        num.text_frame.margin_left = num.text_frame.margin_right = 0
        write(card, pt, 17 if w > 8 else 15, False, NAVY, anchor=MSO_ANCHOR.MIDDLE)
        card.text_frame.margin_left = Inches(0.88)
        anims += [(card, ("fly_right", 135)), (num, ("zoom", 0))]

    nxt_txt = d.get("next", "")
    nxt_target = resolve_next_target(idx, nxt_txt)
    anims.append((next_bar(s, nxt_txt, nxt_target), "wipe_right"))
    animate(s, anims, trans="fade", step_delay=145)
    notes(s, f"{d['parent']}: {d['title']}. " + " ".join(f"{i+1}. {p}." for i, p in enumerate(d["points"])))

def make_flow(s, idx, d, cur_sec):
    header(s, d["title"], "Workflow Process", HOME_SLIDE, cur_sec)
    steps = d["steps"]
    n = len(steps)
    aw = 0.36
    bw = (12.33 - aw * (n - 1)) / n
    anims = []

    track = box(s, 0.5 + bw / 2, 3.36, 12.33 - bw, 0.08, LINE)
    anims.append((track, "wipe_right"))

    for i, st in enumerate(steps):
        x = 0.5 + i * (bw + aw)
        is_endpoint = i in (0, n - 1)
        b = box(s, x, 2.55, bw, 1.65, NAVY if is_endpoint else WHITE,
                AMBER if is_endpoint else LINE, MSO_SHAPE.ROUNDED_RECTANGLE, 0.12, line_w=2 if is_endpoint else 1.2)
        write(b, st, 15 if n < 7 else 13, True, WHITE if is_endpoint else NAVY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
        stepn = write(s, f"STEP {i+1}", 10.5, True, AMBER_DARK, PP_ALIGN.CENTER, xywh=(x, 2.15, bw, 0.32))
        anims += [(stepn, ("fade", 125)), (b, ("zoom", 40))]
        if i < n - 1:
            a = box(s, x + bw + 0.04, 3.22, aw - 0.08, 0.34, AMBER, shape=MSO_SHAPE.RIGHT_ARROW)
            anims.append((a, ("wipe_right", 55)))

    if d["note"]:
        nb = box(s, 0.5, 4.85, 12.33, 0.95, AMBER_SOFT, AMBER, MSO_SHAPE.ROUNDED_RECTANGLE, 0.18, line_w=1)
        write(nb, d["note"], 17, False, NAVY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE)
        anims.append((nb, "fly_bottom"))

    animate(s, anims, trans="wipe", step_delay=135)
    notes(s, d["title"] + ": " + " → ".join(x.replace("\n", " ") for x in steps) + ". " + d["note"])

def make_rules(s, idx, _, cur_sec):
    header(s, "Three rules the app keeps", "Core Principles", HOME_SLIDE, cur_sec)
    rules = [
        ("Every money movement is recorded", "Sales, refunds, debts, top-ups, suppliers, riders, petty cash, expenses, wages."),
        ("The figures agree", "Payments, the books, Home, Finance and shift reports add up the same records."),
        ("Records are not deleted", "A sale is voided or refunded. A mistake is fixed by a new record.")
    ]
    anims = []
    for i, (t, b) in enumerate(rules):
        x = 0.5 + i * 4.2
        c = box(s, x, 1.55, 3.93, 4.5, LIGHT, LINE, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.06, line_w=1.2)
        top_bar = box(s, x, 1.55, 3.93, 0.1, AMBER if i == 1 else NAVY)
        write(c, f"0{i+1}\n{t}\n{b}", 16, False, NAVY, PP_ALIGN.CENTER, MSO_ANCHOR.MIDDLE, spacing=12)
        p = c.text_frame.paragraphs
        p[0].font.size = Pt(42)
        p[0].font.bold = True
        p[0].font.color.rgb = AMBER
        p[1].font.size = Pt(20)
        p[1].font.bold = True
        anims += [(c, ("fly_bottom", 210)), (top_bar, ("wipe_right", 0))]
    animate(s, anims, trans="split", step_delay=190)
    notes(s, " ".join(f"{t}: {b}" for t, b in rules))

def make_trouble(s, idx, _, cur_sec):
    header(s, "If something looks wrong", "Troubleshooting Guide", HOME_SLIDE, cur_sec)
    rows = [
        ("Two screens show different money", "Note both and the time, and report it. Don't fix it by hand."),
        ("A sale is wrong", "Void or refund it in the Sales Log, then sell it again."),
        ("A stock figure is wrong", "Adjust stock with a reason. The history keeps both."),
        ("A payment is missing", "Look in Unclaimed Payments and in Payments."),
        ("A sale is waiting to send", "Check the connection. It sends by itself."),
        ("A screen is missing", "Your role or plan does not include it. Ask the owner.")
    ]
    anims = []
    for i, (a, b) in enumerate(rows):
        y = 1.35 + i * 0.82
        l = box(s, 0.5, y, 4.6, 0.68, NAVY, None, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.14)
        write(l, a, 15, True, WHITE, anchor=MSO_ANCHOR.MIDDLE)
        r = box(s, 5.25, y, 7.58, 0.68, LIGHT, LINE, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.14, line_w=1)
        write(r, b, 15, False, NAVY, anchor=MSO_ANCHOR.MIDDLE)
        anims += [(l, ("fly_left", 130)), (r, ("wipe_right", 50))]
    animate(s, anims, trans="cover", step_delay=135)
    notes(s, " ".join(f"{a}: {b}" for a, b in rows))

MAKERS = dict(
    title=make_title,
    section=make_section,
    screen=make_screen,
    part=make_part,
    flow=make_flow,
    rules=make_rules,
    trouble=make_trouble,
)

current_section_slide = HOME_SLIDE
for idx, d in enumerate(S):
    sl = SLIDES[idx]
    kind = d["kind"]
    if kind == "section":
        current_section_slide = sl
        make_section(sl, idx, d)
    elif kind == "title":
        make_title(sl, idx, d)
    else:
        MAKERS[kind](sl, idx, d, current_section_slide)
    attach_narration(sl, idx)

prs.save(OUT)
print(len(prs.slides._sldIdLst), "slides ->", OUT)