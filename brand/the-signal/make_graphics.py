#!/usr/bin/env python3
"""THE SIGNAL daily article graphics.

Self-contained generator. Fonts live in brand/the-signal/fonts/ and load
relative to this script.

Usage:
  python3 brand/the-signal/make_graphics.py
  python3 brand/the-signal/make_graphics.py --input dispatch.json --out /tmp/out
  python3 brand/the-signal/make_graphics.py --brand --site --input brand/the-signal/sample-dispatch.json

--input accepts a JSON file with hero and/or card fields. Missing fields
fall back to the Dec 27 sample.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
FONTS = HERE / "fonts"

NAVY = (12, 16, 32)
NAVY2 = (21, 27, 51)
NAVY3 = (28, 36, 68)
GOLD = (208, 175, 108)
GOLD2 = (228, 201, 138)
CREAM = (246, 241, 228)
SOFT = (196, 200, 214)
MUTED = (150, 156, 176)

SAMPLE = {
    "kicker": "THE SIGNAL  ·  FIELD DISPATCH No. 23  ·  DEC 27, 2026  ·  SUNDAY",
    "headline": "a U.S. warship off Cuba led one front page all morning. most others did not lead with it",
    "dek": "Air Force tankers landed in Florida, and the president said a decision on Cuba is weeks away. most front pages did not lead with it.",
    "dateline": "Sunday, Dec 27, 2026 · 4:15–7:15 AM ET",
    "note": "a morning heads-up, not a verdict. keep your own eyes open.",
    "cards": [
        ("reported claim", "Drudge led all morning",
         '"US WARSHIP OFF CUBA" and "AIR FORCE TANKERS LAND IN FLORIDA" led Drudge. AP, CNN and NYT did not lead with Cuba.'),
        ("on the record", "a decision weeks away",
         'NBC News, Dec 24: Trump said his team would "figure it out" over the next couple of weeks.'),
        ("what changed", "wording shifts",
         '"firm response" to "firm hand" · "confirms" to "likely" · two names for one commander'),
    ],
    "card_kicker": "THE SIGNAL  ·  CONSISTENCY CHECK  ·  DEC 27, 2026",
    "card_title": "Cuba: what the record says vs. how the headlines framed it",
    "card_note": "a consistency check, not a contradiction. no discernment flags were raised this morning.",
    "left_label": "ON THE RECORD",
    "right_label": "HEADLINE FRAMING AND PLACEMENT",
    "left": [
        ("NBC News, Dec 24", 'Trump said his administration would "figure it out" over the next couple of weeks whether military action against Cuba is needed.'),
        ("President Trump, Dec 24, quoted by WLRN and AFP", '"We don\'t know, but over the next couple of weeks we\'ll figure it out."'),
        ("Breitbart, Dec 26, 8:42 PM ET", '"Trump Says He Will Decide on Cuba Strike in \'Next Couple of Weeks\'"'),
        ("Pentagon official, quoted by Newsweek", 'force movements are "a routine part of maintaining military readiness."'),
    ],
    "right": [
        ("Drudge Report, 4:15–7:15 AM ET", 'led every snapshot: "US WARSHIP OFF CUBA" / "AIR FORCE TANKERS LAND IN FLORIDA"'),
        ("CNN, Dec 26, 3:50 PM ET", '"US flexes military muscle as Trump weighs potential Cuba attack" · #6 at 4:15, #8 by 5:15 AM ET'),
        ("AP, 5:15 AM ET", "Dominican diesel seizure #4 · Trinidad and Tobago pulls diplomats #5"),
        ("AP, 7:15 AM ET", "Cubans' holiday hardships #7 · Trinidad and Tobago #8"),
        ("New York Times", "no Cuba headline in the captured front-page lists"),
    ],
    "verified": [
        "verified: the Dec 24 NBC remark, quoted by WLRN and AFP. Breitbart's Saturday headline matches it.",
        "verified from our snapshots: Drudge led with Cuba all morning; AP, CNN and the NYT did not lead with it.",
        "watch: no on-record statement that a strike has been decided. keep your eyes open for any headline that says so.",
    ],
}


def _font(name, size, weight=None):
    path = FONTS / name
    if not path.exists():
        raise SystemExit(f"missing font: {path}")
    f = ImageFont.truetype(str(path), size)
    if weight is not None:
        try:
            f.set_variation_by_axes([weight])
        except Exception:
            pass
    return f


def cinzel(size, weight=700):
    return _font("Cinzel-var.ttf", size, weight)


def garamond(size, weight=500, italic=False):
    name = "EBGaramond-Italic-var.ttf" if italic else "EBGaramond-var.ttf"
    return _font(name, size, weight)


def courier(size, bold=False):
    return _font("CourierPrime-Bold.ttf" if bold else "CourierPrime-Regular.ttf", size)


def wrap(draw, text, font, width):
    words = str(text).split()
    lines, cur = [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if draw.textlength(t, font=font) <= width:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def center(draw, text, font, y, fill, W):
    w = draw.textlength(text, font=font)
    draw.text(((W - w) / 2, y), text, font=font, fill=fill)


def frame(draw, W, H, inset=26):
    draw.rectangle([inset, inset, W - inset - 1, H - inset - 1], outline=GOLD, width=2)
    draw.rectangle([inset + 8, inset + 8, W - inset - 9, H - inset - 9], outline=NAVY3, width=2)


def _smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def _noise_envelope(t):
    """Left third stays busy, middle damps, right third is silent."""
    if t <= 0.33:
        return 1.0
    if t >= 0.66:
        return 0.0
    return 1.0 - _smoothstep((t - 0.33) / 0.33)


def waveform_points(x0, x1, y, amp, samples=360):
    """Busy uneven static on the left, damping through the middle, flat signal on the right."""
    pts = []
    span = max(1.0, float(x1 - x0))
    for i in range(samples + 1):
        t = i / samples
        env = _noise_envelope(t)
        # Several quick, uneven oscillations. Deterministic, not a single swoosh.
        noise = (
            math.sin(t * math.pi * 28.0) * 0.46
            + math.sin(t * math.pi * 47.0 + 0.85) * 0.27
            + math.sin(t * math.pi * 19.0 + 1.70) * 0.18
            + math.sin(t * math.pi * 63.0 + 0.35) * 0.11
            + math.sin(t * math.pi * 9.5 + 2.40) * 0.08
        )
        pts.append((x0 + t * span, y + noise * amp * env))
    # Force the right third onto one perfectly flat line.
    flat_y = y
    for i, (x, yy) in enumerate(pts):
        t = i / samples
        if t >= 0.66:
            pts[i] = (x, flat_y)
        elif t > 0.58:
            blend = _smoothstep((t - 0.58) / 0.08)
            pts[i] = (x, yy * (1.0 - blend) + flat_y * blend)
    return pts


def draw_brush(draw, pts, width, fill):
    """Round brush stroke: overlapping discs along the path, no miter kinks."""
    if len(pts) < 2:
        return
    r = max(0.7, width / 2.0)
    step = max(0.55, r * 0.28)
    for i in range(len(pts) - 1):
        x0, y0 = pts[i]
        x1, y1 = pts[i + 1]
        dist = math.hypot(x1 - x0, y1 - y0)
        n = max(1, int(math.ceil(dist / step)))
        for k in range(n + 1):
            t = k / n
            x = x0 + (x1 - x0) * t
            y = y0 + (y1 - y0) * t
            draw.ellipse([x - r, y - r, x + r, y + r], fill=fill)


def _composite_overlay(im, overlay):
    small = overlay.resize(im.size, Image.Resampling.LANCZOS)
    if im.mode != "RGBA":
        base = im.convert("RGBA")
        base.alpha_composite(small)
        im.paste(base.convert(im.mode))
    else:
        im.alpha_composite(small)


def _fade_mask(size, x0, x1, fade_start=0.18, fade_end=0.62):
    mask = Image.new("L", size, 0)
    px = mask.load()
    w, h = size
    span = max(1.0, float(x1 - x0))
    for x in range(w):
        t = (x - x0) / span
        alpha = int(255 * (1.0 - _smoothstep((t - fade_start) / max(0.01, fade_end - fade_start))))
        for y in range(h):
            px[x, y] = alpha
    return mask


def _stroke_alpha(t):
    """Left static is dimmer and foggier; the flat right line is bright gold."""
    return int(150 + 105 * _smoothstep((t - 0.18) / 0.48))


def draw_waveform(im, x0, x1, y, amp=18, width=3, color=GOLD2, ghosts=True):
    """Anti-aliased noise-to-signal stroke: foggy static, then one bright flat line."""
    scale = 8
    overlay = Image.new("RGBA", (im.width * scale, im.height * scale), (0, 0, 0, 0))
    pts = waveform_points(x0 * scale, x1 * scale, y * scale, amp * scale, samples=420)

    if ghosts:
        ghost_layer = Image.new("RGBA", overlay.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(ghost_layer)
        for ghost, alpha, wmul in ((0.70, 70, 0.62), (0.38, 42, 0.46)):
            gpts = []
            for i, (x, yy) in enumerate(pts):
                t = i / (len(pts) - 1)
                fade = 1.0 - _smoothstep((t - 0.08) / 0.50)
                gpts.append((
                    x,
                    y * scale + (yy - y * scale) * (1.0 + ghost * fade),
                ))
            draw_brush(gd, gpts, max(2, width * scale * wmul), color + (alpha,))
        fade = _fade_mask(overlay.size, x0 * scale, x1 * scale, fade_start=0.12, fade_end=0.58)
        ghost_layer.putalpha(ImageChops.multiply(ghost_layer.getchannel("A"), fade))
        overlay.alpha_composite(ghost_layer)

    # Draw the main stroke in short runs so the left can stay dimmer than the right.
    d = ImageDraw.Draw(overlay)
    run = 10
    for i in range(0, len(pts) - 1, run):
        chunk = pts[i:i + run + 1]
        t = (i + len(chunk) / 2) / (len(pts) - 1)
        draw_brush(d, chunk, max(3, width * scale), color + (_stroke_alpha(t),))
    _composite_overlay(im, overlay)


def waveform_svg(width=520, height=64):
    pts = waveform_points(0, width, height / 2, height * 0.34, samples=280)

    def path_d(points):
        return "M " + " L ".join(f"{x:.2f} {y:.2f}" for x, y in points)

    ghosts = []
    for ghost, op in ((0.70, 0.34), (0.38, 0.18)):
        gpts = []
        for i, (x, yy) in enumerate(pts):
            t = i / (len(pts) - 1)
            fade = 1.0 - _smoothstep((t - 0.08) / 0.50)
            gpts.append((x, height / 2 + (yy - height / 2) * (1.0 + ghost * fade)))
        ghosts.append(
            f'<path d="{path_d(gpts)}" fill="none" stroke="url(#sigFade)" '
            f'stroke-width="1.4" opacity="{op}" stroke-linecap="round" stroke-linejoin="round"/>'
        )
    return (
        f'<svg class="sig-wave" viewBox="0 -8 {width} {height + 16}" role="img" '
        f'aria-label="busy static on the left resolving into one flat gold signal line">'
        f'<defs>'
        f'<linearGradient id="sigFade" x1="0" y1="0" x2="1" y2="0">'
        f'<stop offset="0" stop-color="#E4C98A" stop-opacity="1"/>'
        f'<stop offset="0.55" stop-color="#E4C98A" stop-opacity="0"/>'
        f"</linearGradient>"
        f'<linearGradient id="sigStroke" x1="0" y1="0" x2="1" y2="0">'
        f'<stop offset="0" stop-color="#C4A46A" stop-opacity="0.72"/>'
        f'<stop offset="0.42" stop-color="#D0AF6C" stop-opacity="0.92"/>'
        f'<stop offset="0.66" stop-color="#E4C98A" stop-opacity="1"/>'
        f'<stop offset="1" stop-color="#F0D9A0" stop-opacity="1"/>'
        f"</linearGradient>"
        f"</defs>"
        + "".join(ghosts)
        + f'<path d="{path_d(pts)}" fill="none" stroke="url(#sigStroke)" stroke-width="2.5" '
        f'stroke-linecap="round" stroke-linejoin="round"/>'
        + "</svg>"
    )


def load_spec(path=None):
    spec = json.loads(json.dumps(SAMPLE))
    if not path:
        return spec
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    spec.update(data)
    return spec


def _line_box(font, text="Agjpqy"):
    ascent, descent = font.getmetrics()
    bbox = font.getbbox(text)
    return max(ascent + descent, bbox[3] - bbox[1] + 4)


def render_hero(spec=None, size=(1600, 900)):
    spec = spec or SAMPLE
    W, H = size
    im = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(im)
    frame(d, W, H)
    d.text((80, 46), spec["kicker"], font=courier(22, True), fill=GOLD2)
    d.line([80, 84, W - 80, 84], fill=GOLD, width=2)
    draw_waveform(im, 80, W - 80, 112, amp=24, width=3.2)
    d = ImageDraw.Draw(im)

    h_font = garamond(68, 700)
    sub = garamond(32, 500)
    date_font = garamond(24, 500)
    note_font = garamond(24, 500, italic=True)
    h_step = _line_box(h_font) + 8
    sub_step = _line_box(sub) + 8
    date_h = _line_box(date_font)
    note_h = _line_box(note_font)

    y = 160
    for ln in wrap(d, spec["headline"], h_font, W - 140):
        center(d, ln, h_font, y, CREAM, W)
        y += h_step

    y += 8
    dek_size = 32
    dek_lines = wrap(d, spec["dek"], sub, W - 180)
    # Long deks push the status boxes into the footer. Keep the dek to two lines.
    while len(dek_lines) > 2 and dek_size > 22:
        dek_size -= 2
        sub = garamond(dek_size, 500)
        sub_step = _line_box(sub) + 8
        dek_lines = wrap(d, spec["dek"], sub, W - 180)
    for ln in dek_lines:
        center(d, ln, sub, y, GOLD2, W)
        y += sub_step

    y += 16
    d.line([560, y, W - 560, y], fill=GOLD, width=2)
    y += 14
    center(d, spec["dateline"], date_font, y, SOFT, W)
    y += date_h + 8
    center(d, spec["note"], note_font, y, SOFT, W)
    y += note_h + 14

    cards = spec["cards"]
    x0, gap = 80, 24
    cw = (W - 160 - gap * (len(cards) - 1)) // len(cards)
    top = y
    # Keep the boxes above the footer line at y=842, with a clear gap.
    max_bot = 824
    label_font = courier(18, True)
    label_h = _line_box(label_font)

    def card_layout(title_size, body_size):
        title_font = garamond(title_size, 700)
        body_font = garamond(body_size, 500)
        title_step = _line_box(title_font) + 4
        body_step = _line_box(body_font) + 4
        wrapped = []
        max_h = 0
        for label, title, body in cards:
            tlines = wrap(d, title, title_font, cw - 48)
            blines = wrap(d, body, body_font, cw - 48)
            h = 18 + label_h + 10 + len(tlines) * title_step + 8 + len(blines) * body_step + 18
            wrapped.append((label, tlines, blines, h))
            max_h = max(max_h, h)
        return wrapped, max_h, title_font, body_font, title_step, body_step

    title_size, body_size = 30, 23
    wrapped, max_h, title_font, body_font, title_step, body_step = card_layout(title_size, body_size)
    while top + max_h > max_bot and (title_size > 22 or body_size > 16):
        if title_size > 22:
            title_size -= 2
        if body_size > 16:
            body_size -= 1
        wrapped, max_h, title_font, body_font, title_step, body_step = card_layout(title_size, body_size)
    # Do not lift the boxes over the dateline or note. Shrink until they fit below.
    while top + max_h > max_bot and (title_size > 18 or body_size > 14):
        if title_size > 18:
            title_size -= 1
        if body_size > 14:
            body_size -= 1
        wrapped, max_h, title_font, body_font, title_step, body_step = card_layout(title_size, body_size)
    if top + max_h > max_bot:
        raise SystemExit(f"hero cards do not fit above the footer: top={top} height={max_h}")
    bot = top + max_h
    for i, (label, tlines, blines, _h) in enumerate(wrapped):
        x = x0 + i * (cw + gap)
        d.rectangle([x, top, x + cw, bot], fill=NAVY2, outline=NAVY3, width=2)
        d.rectangle([x, top, x + cw, top + 6], fill=GOLD)
        d.text((x + 24, top + 16), label.upper(), font=label_font, fill=GOLD)
        ty = top + 16 + label_h + 10
        for ln in tlines:
            d.text((x + 24, ty), ln, font=title_font, fill=CREAM)
            ty += title_step
        yy = ty + 8
        for ln in blines:
            d.text((x + 24, yy), ln, font=body_font, fill=SOFT)
            yy += body_step

    foot = courier(18)
    d.text((80, 842), "therubberduck.net/newsroom/", font=foot, fill=MUTED)
    fr = "graphic: The Rubber Duck newsroom"
    d.text((W - 80 - d.textlength(fr, font=foot), 842), fr, font=foot, fill=MUTED)
    return im


def render_card(spec=None, size=(1600, 900)):
    spec = spec or SAMPLE
    W, H = size
    im = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(im)
    frame(d, W, H)
    d.text((60, 38), spec["card_kicker"], font=courier(22, True), fill=GOLD2)
    d.text((56, 72), spec["card_title"], font=garamond(36, 700), fill=CREAM)
    d.text((58, 122), spec["card_note"], font=garamond(24, 500, italic=True), fill=SOFT)

    lx, rx, colw = 60, 820, 720
    ptop, pbot = 168, 676
    for x, label in ((lx, spec["left_label"]), (rx, spec["right_label"])):
        d.rectangle([x, ptop, x + colw, pbot], fill=NAVY2, outline=NAVY3, width=2)
        d.rectangle([x, ptop, x + colw, ptop + 6], fill=GOLD)
        d.text((x + 24, ptop + 18), label, font=courier(18, True), fill=GOLD)

    def block(x, items, y, body_size=24, gap=22, line_extra=8):
        src_font = courier(17, True)
        body_font = garamond(body_size, 500)
        for src, txt in items:
            d.text((x + 24, y), src, font=src_font, fill=GOLD2)
            y += 26
            for ln in wrap(d, txt, body_font, colw - 48):
                d.text((x + 24, y), ln, font=body_font, fill=CREAM)
                y += body_size + line_extra
            y += gap
        return y

    # left has fewer entries: larger type and more air, without overflowing the panel
    block(lx, spec["left"], ptop + 54, body_size=25, gap=22, line_extra=8)
    block(rx, spec["right"], ptop + 52, body_size=21, gap=14, line_extra=6)

    btop, bbot = 696, 846
    d.rectangle([60, btop, W - 60, bbot], fill=NAVY3, outline=GOLD, width=2)
    d.text((86, btop + 14), "VERIFIED  ·  CHANGED  ·  WATCH", font=courier(18, True), fill=GOLD2)
    y = btop + 46
    for n in spec["verified"]:
        d.text((86, y), "·  " + n, font=garamond(23, 500), fill=CREAM)
        y += 32
    return im


def logo_points(x0, x1, y, amp, samples=220):
    """Simplified noise-to-signal mark: a few even oscillations, then a flat line."""
    pts = []
    span = max(1.0, float(x1 - x0))
    for i in range(samples + 1):
        t = i / samples
        if t <= 0.38:
            env = 1.0
        elif t >= 0.68:
            env = 0.0
        else:
            env = 1.0 - _smoothstep((t - 0.38) / 0.30)
        noise = (
            math.sin(t * math.pi * 9.2) * 0.72
            + math.sin(t * math.pi * 15.4 + 0.9) * 0.28
        )
        pts.append((x0 + t * span, y + noise * amp * env))
    for i, (x, yy) in enumerate(pts):
        if i / samples >= 0.68:
            pts[i] = (x, y)
    return pts


def render_logo(size=1024, ghosts=False):
    im = Image.new("RGB", (size, size), NAVY)
    d = ImageDraw.Draw(im)
    m = int(size * 0.07)
    d.rounded_rectangle(
        [m, m, size - m - 1, size - m - 1],
        radius=int(size * 0.10),
        outline=GOLD,
        width=max(6, size // 28),
    )
    scale = 8
    overlay = Image.new("RGBA", (size * scale, size * scale), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    pts = logo_points(
        size * 0.18 * scale,
        size * 0.82 * scale,
        size * 0.52 * scale,
        size * 0.15 * scale,
        samples=240,
    )
    if ghosts:
        gpts = []
        for i, (x, yy) in enumerate(pts):
            t = i / (len(pts) - 1)
            fade = 1.0 - _smoothstep((t - 0.10) / 0.48)
            gpts.append((x, size * 0.52 * scale + (yy - size * 0.52 * scale) * (1.0 + 0.35 * fade)))
        draw_brush(od, gpts, max(3, size * scale // 42), GOLD2 + (70,))
    draw_brush(od, pts, max(4, size * scale // 28), GOLD2 + (255,))
    _composite_overlay(im, overlay)
    return im


PAPER = (246, 241, 228)
PAPER2 = (252, 249, 242)
INK = (12, 16, 32)
GOLD_DEEP = (168, 132, 64)
SAUCE = (138, 28, 36)
SAUCE2 = (176, 42, 46)
AMBER = (196, 132, 48)


def _paper_field(w: int, h: int) -> Image.Image:
    """Cream letter paper with a quiet navy edge. No waveform."""
    im = Image.new("RGB", (w, h), PAPER)
    px = im.load()
    cx, cy = w / 2, h / 2
    for y in range(h):
        for x in range(0, w, 2):
            dx = (x - cx) / cx
            dy = (y - cy) / cy
            v = 1.0 - 0.045 * (dx * dx + dy * dy)
            grain = ((x * 13 + y * 7) % 11) - 5
            r = max(0, min(255, int(PAPER[0] * v + grain * 0.35)))
            g = max(0, min(255, int(PAPER[1] * v + grain * 0.28)))
            b = max(0, min(255, int(PAPER[2] * v + grain * 0.18)))
            px[x, y] = (r, g, b)
            if x + 1 < w:
                px[x + 1, y] = (r, g, b)
    return im


def _duck_mark(size: int) -> Image.Image:
    """Small navy duck for the wax seal, drawn from the site duck silhouette."""
    # A compact side-view duck: body, head, beak. Reads at seal size.
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    s = size
    navy = NAVY + (235,)
    d.ellipse([s * 0.16, s * 0.40, s * 0.78, s * 0.82], fill=navy)
    d.ellipse([s * 0.52, s * 0.16, s * 0.84, s * 0.50], fill=navy)
    d.polygon([(s * 0.78, s * 0.30), (s * 0.98, s * 0.36), (s * 0.78, s * 0.42)], fill=navy)
    d.ellipse([s * 0.66, s * 0.26, s * 0.72, s * 0.32], fill=GOLD + (255,))
    return im


def _wax_seal_image(radius: float) -> Image.Image:
    """Round gold wax seal with a soft irregular edge and an embossed duck."""
    scale = 4
    r = max(8, int(radius * scale))
    pad = int(r * 0.28)
    side = r * 2 + pad * 2
    im = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    cx = cy = side / 2
    mask = Image.new("L", (side, side), 0)
    md = ImageDraw.Draw(mask)
    pts = []
    steps = 96
    for i in range(steps):
        ang = (i / steps) * math.tau
        wobble = 1.0 + 0.035 * math.sin(ang * 5.0) + 0.018 * math.sin(ang * 9.0 + 0.7)
        pts.append((cx + r * wobble * math.cos(ang), cy + r * wobble * math.sin(ang)))
    md.polygon(pts, fill=255)
    seal = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    sd = ImageDraw.Draw(seal)
    # soft shadow under the wax
    shadow = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).ellipse([cx - r, cy - r + scale, cx + r, cy + r + scale * 1.4], fill=(12, 16, 32, 50))
    seal = Image.alpha_composite(seal, shadow)
    body = Image.new("RGBA", (side, side), GOLD_DEEP + (255,))
    seal.paste(body, mask=mask)
    sd = ImageDraw.Draw(seal)
    sd.ellipse([cx - r * 0.78, cy - r * 0.78, cx + r * 0.78, cy + r * 0.78], fill=GOLD + (255,))
    # highlight
    sd.ellipse([cx - r * 0.55, cy - r * 0.62, cx - r * 0.05, cy - r * 0.18], fill=(228, 201, 138, 90))
    sd.ellipse(
        [cx - r * 0.62, cy - r * 0.62, cx + r * 0.62, cy + r * 0.62],
        outline=NAVY + (180,),
        width=max(2, int(r * 0.045)),
    )
    duck = _duck_mark(int(r * 0.92))
    seal.alpha_composite(duck, (int(cx - duck.size[0] / 2), int(cy - duck.size[1] / 2 + r * 0.02)))
    return seal.resize((side // scale, side // scale), Image.Resampling.LANCZOS)


def _paste_seal(im: Image.Image, cx: float, cy: float, radius: float):
    seal = _wax_seal_image(radius)
    x = int(round(cx - seal.size[0] / 2))
    y = int(round(cy - seal.size[1] / 2))
    if im.mode != "RGBA":
        base = im.convert("RGBA")
        base.alpha_composite(seal, (x, y))
        im.paste(base.convert(im.mode))
    else:
        im.alpha_composite(seal, (x, y))


def draw_sealed_letter(im: Image.Image, x: float, y: float, w: float, h: float):
    """Closed envelope with a gold wax seal. Drawn onto an RGB image."""
    scale = 3
    layer = Image.new("RGBA", (im.size[0] * scale, im.size[1] * scale), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    X, Y, W, H = x * scale, y * scale, w * scale, h * scale
    # soft shadow
    d.rounded_rectangle([X + 5 * scale, Y + 7 * scale, X + W + 5 * scale, Y + H + 7 * scale], radius=6 * scale, fill=(12, 16, 32, 28))
    d.rounded_rectangle([X + 2 * scale, Y + 3 * scale, X + W + 2 * scale, Y + H + 3 * scale], radius=5 * scale, fill=(12, 16, 32, 22))
    # paper body with a slightly cooler lower edge
    d.rounded_rectangle([X, Y, X + W, Y + H], radius=4 * scale, fill=(252, 249, 242, 255))
    # quiet lower shading, kept inside the outline
    shade = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    sd.rectangle([X + 2 * scale, Y + H * 0.62, X + W - 2 * scale, Y + H - 2 * scale], fill=(236, 230, 216, 70))
    layer.alpha_composite(shade)
    d = ImageDraw.Draw(layer)
    # fine navy outline
    d.rounded_rectangle([X, Y, X + W, Y + H], radius=4 * scale, outline=NAVY + (255,), width=max(2, int(1.4 * scale)))
    # flap
    flap_y = Y + H * 0.48
    d.polygon([(X + 3 * scale, Y + 3 * scale), (X + W / 2, flap_y), (X + W - 3 * scale, Y + 3 * scale)], fill=(236, 230, 216, 255))
    d.line([(X + 3 * scale, Y + 3 * scale), (X + W / 2, flap_y)], fill=NAVY + (255,), width=max(2, scale))
    d.line([(X + W / 2, flap_y), (X + W - 3 * scale, Y + 3 * scale)], fill=NAVY + (255,), width=max(2, scale))
    # tasteful address block, lower right
    ax = X + W * 0.58
    for i, length in enumerate((0.28, 0.22, 0.16)):
        yy = Y + H * (0.68 + i * 0.08)
        d.line([(ax, yy), (ax + W * length, yy)], fill=(28, 36, 68, 150), width=max(2, scale))
    small = layer.resize(im.size, Image.Resampling.LANCZOS)
    base = im.convert("RGBA")
    base.alpha_composite(small)
    im.paste(base.convert("RGB") if im.mode == "RGB" else base)
    _paste_seal(im, x + w / 2, y + h * 0.48, min(w, h) * 0.15)


def render_newsletter_logo(size: int = 1024) -> Image.Image:
    im = _paper_field(size, size)
    d = ImageDraw.Draw(im)
    m = int(size * 0.045)
    d.rounded_rectangle([m, m, size - m - 1, size - m - 1], radius=int(size * 0.08), outline=NAVY, width=max(4, size // 90))
    d.rounded_rectangle(
        [m + size * 0.025, m + size * 0.025, size - m - size * 0.025, size - m - size * 0.025],
        radius=int(size * 0.06),
        outline=GOLD,
        width=max(3, size // 140),
    )
    lw, lh = size * 0.74, size * 0.54
    draw_sealed_letter(im, (size - lw) / 2, size * 0.23, lw, lh)
    return im


def render_newsletter_divider(w: int = 1200, h: int = 48) -> Image.Image:
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    mid = h // 2
    d.line([(36, mid), (w // 2 - 28, mid)], fill=GOLD + (255,), width=2)
    d.line([(w // 2 + 28, mid), (w - 36, mid)], fill=GOLD + (255,), width=2)
    _paste_seal(im, w / 2, mid, 15)
    return im


def render_newsletter_cover() -> Image.Image:
    w, h = 1456, 816
    im = _paper_field(w, h)
    d = ImageDraw.Draw(im)
    d.rectangle([22, 22, w - 23, h - 23], outline=NAVY, width=3)
    d.rectangle([34, 34, w - 35, h - 35], outline=GOLD, width=2)
    draw_sealed_letter(im, 92, 168, 520, 400)
    d = ImageDraw.Draw(im)
    d.text((700, 188), "THE SIGNAL", font=cinzel(72, 700), fill=INK)
    d.text((700, 286), "Newsletter", font=cinzel(52, 700), fill=INK)
    d.line([(700, 368), (1280, 368)], fill=GOLD, width=2)
    d.text((700, 400), "a weekly letter from The Rubber Duck™", font=garamond(32, 500), fill=NAVY2)
    d.text((700, 468), "the week in review, the site, merch,", font=garamond(28, 500, italic=True), fill=NAVY3)
    d.text((700, 508), "the broadcast schedule, and scripture", font=garamond(28, 500, italic=True), fill=NAVY3)
    return im


def render_newsletter_banner() -> Image.Image:
    w, h = 1456, 400
    im = _paper_field(w, h)
    d = ImageDraw.Draw(im)
    d.rectangle([16, 16, w - 17, h - 17], outline=NAVY, width=3)
    d.rectangle([26, 26, w - 27, h - 27], outline=GOLD, width=2)
    draw_sealed_letter(im, 64, 78, 340, 250)
    d = ImageDraw.Draw(im)
    title = "Duck Sauce Newsletter"
    title_font = cinzel(48, 700)
    d.text((460, 108), title, font=title_font, fill=INK)
    d.line([(460, 186), (460 + d.textlength(title, font=title_font), 186)], fill=GOLD, width=2)
    d.text((460, 214), "a weekly letter from The Rubber Duck™", font=garamond(30, 500), fill=NAVY2)
    d.text((460, 268), "on Substack", font=courier(22, True), fill=NAVY3)
    return im


def render_newsroom_brand(out_dir: Path):
    out_dir.mkdir(parents=True, exist_ok=True)

    logo = render_logo(1024, ghosts=False)
    logo.save(out_dir / "logo-square.png", optimize=True)

    wm = Image.new("RGBA", (1600, 360), (0, 0, 0, 0))
    d = ImageDraw.Draw(wm)
    center(d, "THE SIGNAL", cinzel(120, 700), 70, CREAM + (255,), 1600)
    d.line([430, 230, 1170, 230], fill=GOLD + (255,), width=3)
    center(d, "a narrative tracker by The Rubber Duck™", garamond(36, 500), 250, GOLD2 + (255,), 1600)
    wm.save(out_dir / "wordmark.png")

    div = Image.new("RGBA", (1200, 48), (0, 0, 0, 0))
    draw_waveform(div, 40, 1160, 24, amp=8, width=2.2, ghosts=True)
    div.save(out_dir / "divider.png")

    og = Image.new("RGB", (1200, 630), NAVY)
    d = ImageDraw.Draw(og)
    d.rectangle([22, 22, 1177, 607], outline=GOLD, width=2)
    draw_waveform(og, 80, 1120, 118, amp=30, width=3.2)
    d = ImageDraw.Draw(og)
    center(d, "THE SIGNAL", cinzel(84, 700), 188, CREAM, 1200)
    center(d, "a narrative tracker by The Rubber Duck™", garamond(30, 500), 298, GOLD2, 1200)
    d.line([400, 358, 800, 358], fill=GOLD, width=2)
    center(d, '"in an information war - noise is fog, truth is signal."', garamond(26, 500, italic=True), 388, CREAM, 1200)
    center(d, "therubberduck.net/newsroom/", courier(20, True), 530, MUTED, 1200)
    og.save(out_dir / "og-newsroom.png", optimize=True)

    render_hero().save(out_dir / "sample-hero.png", optimize=True)
    render_card().save(out_dir / "sample-card.png", optimize=True)
    (out_dir / "waveform.svg").write_text(waveform_svg(), encoding="utf-8")


def render_newsletter_brand(out_dir: Path):
    """Duck Sauce newsletter: cream letter paper, sealed envelope, no waveform."""
    out_dir.mkdir(parents=True, exist_ok=True)
    render_newsletter_logo(1024).save(out_dir / "newsletter-logo-square.png", optimize=True)
    render_newsletter_divider().save(out_dir / "newsletter-divider.png")
    render_newsletter_banner().save(out_dir / "newsletter-banner.png", optimize=True)
    render_newsletter_cover().save(out_dir / "newsletter-cover.png", optimize=True)


def render_brand_assets(out_dir: Path):
    render_newsroom_brand(out_dir)
    render_newsletter_brand(out_dir)


def _fit_cinzel(draw, text, max_width, start, weight=700, minimum=18):
    size = start
    while size > minimum:
        font = cinzel(size, weight)
        if draw.textlength(text, font=font) <= max_width:
            return font
        size -= 1
    return cinzel(minimum, weight)


def render_signal_icon(size=512, pulse=1.0, rings=(), labeled=False):
    """Navy-and-gold waveform mark. Optional pulse/rings are for the looping beep."""
    im = Image.new("RGB", (size, size), NAVY)
    d = ImageDraw.Draw(im)
    m = int(size * 0.07)
    d.rounded_rectangle(
        [m, m, size - m - 1, size - m - 1],
        radius=int(size * 0.10),
        outline=GOLD,
        width=max(4, size // 28),
    )
    if rings:
        overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        od = ImageDraw.Draw(overlay)
        cx = cy = size / 2
        for radius, alpha in rings:
            if radius <= 2 or alpha <= 0:
                continue
            od.ellipse(
                [cx - radius, cy - radius, cx + radius, cy + radius],
                outline=GOLD2 + (int(max(0, min(255, alpha))),),
                width=max(2, size // 90),
            )
        base = im.convert("RGBA")
        base.alpha_composite(overlay)
        im = base.convert("RGB")
    scale = 8
    overlay = Image.new("RGBA", (size * scale, size * scale), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    wave_y = 0.42 if labeled else 0.52
    amp = size * (0.13 if labeled else 0.15) * scale * pulse
    pts = logo_points(
        size * 0.16 * scale,
        size * 0.84 * scale,
        size * wave_y * scale,
        amp,
        samples=240,
    )
    draw_brush(od, pts, max(3, size * scale // 32), GOLD2 + (255,))
    _composite_overlay(im, overlay)
    if labeled:
        d = ImageDraw.Draw(im)
        title = "THE SIGNAL"
        daily = "DAILY"
        title_font = _fit_cinzel(d, title, size * 0.80, max(12, int(size * 0.112)))
        daily_font = _fit_cinzel(d, daily, size * 0.70, max(12, int(size * 0.100)))
        center(d, title, title_font, int(size * 0.63), CREAM, size)
        center(d, daily, daily_font, int(size * 0.76), GOLD2, size)
    return im


def _navy_field(w: int, h: int) -> Image.Image:
    """Deep navy field with a warm gold well. No waveform."""
    im = Image.new("RGB", (w, h), NAVY)
    px = im.load()
    cx, cy = w * 0.50, h * 0.42
    rx, ry = max(1.0, w * 0.62), max(1.0, h * 0.58)
    for y in range(h):
        for x in range(w):
            dx = (x - cx) / rx
            dy = (y - cy) / ry
            well = max(0.0, 1.0 - (dx * dx + dy * dy))
            lift = well * well
            r = int(NAVY[0] + (NAVY3[0] - NAVY[0]) * 0.55 + GOLD[0] * 0.10 * lift)
            g = int(NAVY[1] + (NAVY3[1] - NAVY[1]) * 0.55 + GOLD[1] * 0.08 * lift)
            b = int(NAVY[2] + (NAVY3[2] - NAVY[2]) * 0.55 + GOLD[2] * 0.04 * lift)
            px[x, y] = (min(255, r), min(255, g), min(255, b))
    return im


def _chrome_duck(max_side: int) -> Image.Image:
    """Site chrome duck, scaled to fit a wax seal."""
    path = HERE.parents[1] / "assets/trd/img/duck-banner.webp"
    duck = Image.open(path).convert("RGBA")
    duck.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    return duck


def _sauce_seal(radius: float) -> Image.Image:
    """Deep-red wax seal with a gold rim and the chrome duck."""
    scale = 4
    r = max(10, int(radius * scale))
    pad = int(r * 0.22)
    side = r * 2 + pad * 2
    im = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    cx = cy = side / 2
    mask = Image.new("L", (side, side), 0)
    md = ImageDraw.Draw(mask)
    pts = []
    steps = 96
    for i in range(steps):
        ang = (i / steps) * math.tau
        wobble = 1.0 + 0.04 * math.sin(ang * 5.0) + 0.02 * math.sin(ang * 9.0 + 0.6)
        pts.append((cx + r * wobble * math.cos(ang), cy + r * wobble * math.sin(ang)))
    md.polygon(pts, fill=255)
    seal = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    shadow = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).ellipse(
        [cx - r, cy - r + scale, cx + r, cy + r + scale * 1.6],
        fill=(0, 0, 0, 90),
    )
    seal = Image.alpha_composite(seal, shadow)
    body = Image.new("RGBA", (side, side), SAUCE + (255,))
    seal.paste(body, mask=mask)
    sd = ImageDraw.Draw(seal)
    sd.ellipse([cx - r * 0.82, cy - r * 0.82, cx + r * 0.82, cy + r * 0.82], fill=SAUCE2 + (255,))
    sd.ellipse(
        [cx - r * 0.78, cy - r * 0.78, cx + r * 0.78, cy + r * 0.78],
        outline=GOLD2 + (255,),
        width=max(3, int(r * 0.07)),
    )
    sd.ellipse(
        [cx - r * 0.62, cy - r * 0.70, cx - r * 0.08, cy - r * 0.22],
        fill=(228, 201, 138, 55),
    )
    duck = _chrome_duck(int(r * 1.18))
    seal.alpha_composite(duck, (int(cx - duck.size[0] / 2), int(cy - duck.size[1] / 2 + r * 0.04)))
    return seal.resize((side // scale, side // scale), Image.Resampling.LANCZOS)


def _paste_rgba(im: Image.Image, overlay: Image.Image, xy: tuple[int, int]):
    base = im.convert("RGBA")
    base.alpha_composite(overlay, xy)
    im.paste(base.convert("RGB") if im.mode == "RGB" else base)


def draw_rich_letter(im: Image.Image, x: float, y: float, w: float, h: float):
    """Closed cream envelope, gold edge, deep-red duck seal. Drawn onto RGB."""
    scale = 3
    layer = Image.new("RGBA", (im.size[0] * scale, im.size[1] * scale), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    X, Y, W, H = x * scale, y * scale, w * scale, h * scale
    d.rounded_rectangle(
        [X + 6 * scale, Y + 8 * scale, X + W + 6 * scale, Y + H + 8 * scale],
        radius=7 * scale,
        fill=(0, 0, 0, 110),
    )
    d.rounded_rectangle([X, Y, X + W, Y + H], radius=6 * scale, fill=(252, 246, 230, 255))
    shade = Image.new("RGBA", layer.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    sd.rectangle([X + 3 * scale, Y + H * 0.58, X + W - 3 * scale, Y + H - 3 * scale], fill=(214, 196, 150, 70))
    layer.alpha_composite(shade)
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle([X, Y, X + W, Y + H], radius=6 * scale, outline=GOLD + (255,), width=max(3, int(2.2 * scale)))
    flap_y = Y + H * 0.50
    d.polygon(
        [(X + 4 * scale, Y + 4 * scale), (X + W / 2, flap_y), (X + W - 4 * scale, Y + 4 * scale)],
        fill=(236, 220, 184, 255),
    )
    d.line([(X + 4 * scale, Y + 4 * scale), (X + W / 2, flap_y)], fill=GOLD_DEEP + (255,), width=max(3, scale + 1))
    d.line([(X + W / 2, flap_y), (X + W - 4 * scale, Y + 4 * scale)], fill=GOLD_DEEP + (255,), width=max(3, scale + 1))
    small = layer.resize(im.size, Image.Resampling.LANCZOS)
    _paste_rgba(im, small, (0, 0))
    seal = _sauce_seal(min(w, h) * 0.26)
    sx = int(round(x + w / 2 - seal.size[0] / 2))
    sy = int(round(y + h * 0.50 - seal.size[1] / 2))
    _paste_rgba(im, seal, (sx, sy))


def render_duck_sauce_icon(root: Path, size=512) -> Image.Image:
    """Weekly letter icon: navy field, sealed envelope, duck, WEEKLY DUCK SAUCE."""
    del root
    im = _navy_field(size, size)
    d = ImageDraw.Draw(im)
    m = int(size * 0.055)
    d.rounded_rectangle(
        [m, m, size - m - 1, size - m - 1],
        radius=int(size * 0.10),
        outline=GOLD,
        width=max(5, size // 26),
    )
    d.rounded_rectangle(
        [m + size * 0.028, m + size * 0.028, size - m - size * 0.028, size - m - size * 0.028],
        radius=int(size * 0.08),
        outline=NAVY3,
        width=max(2, size // 90),
    )
    lw, lh = size * 0.68, size * 0.42
    draw_rich_letter(im, (size - lw) / 2, size * 0.115, lw, lh)
    d = ImageDraw.Draw(im)
    weekly = "WEEKLY"
    sauce = "DUCK SAUCE"
    weekly_font = _fit_cinzel(d, weekly, size * 0.82, max(22, int(size * 0.092)))
    sauce_font = _fit_cinzel(d, sauce, size * 0.88, max(24, int(size * 0.118)))
    center(d, weekly, weekly_font, int(size * 0.60), GOLD2, size)
    center(d, sauce, sauce_font, int(size * 0.705), CREAM, size)
    return im


def render_signal_tile() -> Image.Image:
    tile = Image.new("RGB", (1400, 700), NAVY)
    d = ImageDraw.Draw(tile)
    d.rectangle([18, 18, 1381, 681], outline=GOLD, width=3)
    d.rectangle([48, 48, 1352, 652], outline=NAVY3, width=2)
    draw_waveform(tile, 90, 1310, 210, amp=78, width=9)
    d = ImageDraw.Draw(tile)
    title_font = _fit_cinzel(d, "THE SIGNAL DAILY", 1180, 92)
    center(d, "THE SIGNAL DAILY", title_font, 360, CREAM, 1400)
    d.line([360, 490, 1040, 490], fill=GOLD, width=3)
    center(d, "a narrative tracker", garamond(42, 500), 520, GOLD2, 1400)
    return tile


def render_duck_sauce_tile(root: Path) -> Image.Image:
    del root
    news = _navy_field(1400, 700)
    d = ImageDraw.Draw(news)
    d.rectangle([18, 18, 1381, 681], outline=GOLD, width=3)
    d.rectangle([48, 48, 1352, 652], outline=NAVY3, width=2)
    draw_rich_letter(news, 92, 150, 500, 380)
    d = ImageDraw.Draw(news)
    weekly_font = cinzel(38, 700)
    title_font = _fit_cinzel(d, "DUCK SAUCE", 680, 78)
    d.text((680, 214), "WEEKLY", font=weekly_font, fill=GOLD2)
    d.text((680, 268), "DUCK SAUCE", font=title_font, fill=CREAM)
    d.line([(680, 372), (1280, 372)], fill=GOLD, width=3)
    d.text((680, 400), "a weekly letter from The Rubber Duck", font=garamond(32, 500), fill=GOLD2)
    return news


def render_signal_face() -> Image.Image:
    face = Image.new("RGB", (560, 872), NAVY)
    d = ImageDraw.Draw(face)
    d.rectangle([0, 0, 559, 871], fill=NAVY)
    d.rectangle([14, 14, 545, 857], outline=GOLD, width=5)
    d.rectangle([28, 28, 531, 843], outline=NAVY3, width=2)
    d.text((40, 42), "TRD-007", font=courier(20, True), fill=GOLD)
    center(d, "THE RUBBER DUCK", courier(18, True), 42, GOLD2, 560)
    draw_waveform(face, 56, 504, 240, amp=68, width=10, ghosts=True)
    d = ImageDraw.Draw(face)
    title_font = _fit_cinzel(d, "THE SIGNAL DAILY", 500, 42)
    center(d, "THE SIGNAL DAILY", title_font, 378, CREAM, 560)
    d.line([120, 448, 440, 448], fill=GOLD, width=3)
    center(d, "narrative tracker", garamond(30, 500), 472, GOLD2, 560)
    mark = render_signal_icon(220, labeled=True)
    face.paste(mark, (170, 545))
    d = ImageDraw.Draw(face)
    d.rectangle([0, 802, 560, 872], fill=NAVY2)
    d.rectangle([0, 802, 560, 808], fill=GOLD)
    center(d, "FIELD DISPATCH  ·  TRD-007", courier(18, True), 826, GOLD2, 560)
    return face


def render_duck_sauce_face(root: Path) -> Image.Image:
    face = _navy_field(560, 872)
    d = ImageDraw.Draw(face)
    d.rectangle([14, 14, 545, 857], outline=GOLD, width=5)
    d.rectangle([28, 28, 531, 843], outline=NAVY3, width=2)
    d.text((40, 42), "WEEKLY", font=courier(20, True), fill=GOLD2)
    center(d, "THE RUBBER DUCK", courier(18, True), 42, GOLD, 560)
    icon = render_duck_sauce_icon(root, 420)
    face.paste(icon, (70, 150))
    d = ImageDraw.Draw(face)
    title_font = _fit_cinzel(d, "WEEKLY DUCK SAUCE", 500, 36)
    center(d, "WEEKLY DUCK SAUCE", title_font, 600, CREAM, 560)
    d.line([120, 658, 440, 658], fill=GOLD, width=3)
    center(d, "a weekly letter", garamond(28, 500), 678, GOLD2, 560)
    d.rectangle([0, 802, 560, 872], fill=NAVY2)
    d.rectangle([0, 802, 560, 808], fill=GOLD)
    center(d, "SUNDAY LETTER", courier(18, True), 826, GOLD2, 560)
    return face


def render_site_art(root: Path):
    """App cards, icons, cassette faces. Distinct art for THE SIGNAL DAILY and Duck Sauce."""
    # Cassette spines stay waveform-only so the 42px mark stays readable.
    spine = render_signal_icon(512, labeled=False)
    spine.resize((168, 168), Image.Resampling.LANCZOS).save(root / "images/icons/the-signal.webp", "WEBP", quality=92)
    spine.resize((84, 84), Image.Resampling.LANCZOS).save(root / "images/icons/the-signal-84.webp", "WEBP", quality=92)
    labeled = render_signal_icon(512, labeled=True)
    labeled.resize((168, 168), Image.Resampling.LANCZOS).save(root / "images/icons/the-signal-daily.webp", "WEBP", quality=92)

    sauce_icon = render_duck_sauce_icon(root, 512)
    sauce_icon.save(root / "assets/trd/img/app-grid/icon-duck-sauce-newsletter.webp", "WEBP", quality=92)
    sauce_icon.resize((168, 168), Image.Resampling.LANCZOS).save(root / "images/icons/ducksauce.webp", "WEBP", quality=92)
    sauce_icon.resize((84, 84), Image.Resampling.LANCZOS).save(root / "images/icons/ducksauce-84.webp", "WEBP", quality=92)

    tile = render_signal_tile()
    tile.save(root / "assets/trd/img/app-grid/tile-the-signal.webp", "WEBP", quality=90)

    news = render_duck_sauce_tile(root)
    news.save(root / "assets/trd/img/app-grid/tile-duck-sauce-newsletter.webp", "WEBP", quality=90)

    face = render_signal_face()
    for name, size in (
        ("face-the-signal.webp", (560, 872)),
        ("face-the-signal-400.webp", (400, 623)),
        ("face-the-signal-200.webp", (200, 311)),
    ):
        face.resize(size, Image.Resampling.LANCZOS).save(root / "assets/trd/img/cassettes" / name, "WEBP", quality=90)

    sauce_face = render_duck_sauce_face(root)
    for name, size in (
        ("face-ducksauce.webp", (560, 872)),
        ("face-ducksauce-400.webp", (400, 623)),
        ("face-ducksauce-200.webp", (200, 311)),
    ):
        sauce_face.resize(size, Image.Resampling.LANCZOS).save(root / "assets/trd/img/cassettes" / name, "WEBP", quality=90)
    sauce_face.resize((400, 623), Image.Resampling.LANCZOS).save(root / "assets/trd/img/cassettes/face-ducksauce-400.jpg", quality=90)
    sauce_face.resize((200, 311), Image.Resampling.LANCZOS).save(root / "assets/trd/img/cassettes/face-ducksauce-200.jpg", quality=90)


def main():
    ap = argparse.ArgumentParser(description="Render THE SIGNAL brand assets and daily graphics")
    ap.add_argument("--out", default=str(HERE), help="output directory")
    ap.add_argument("--input", help="JSON file with hero/card fields")
    ap.add_argument("--brand", action="store_true", help="write the newsroom brand kit")
    ap.add_argument("--newsletter", action="store_true", help="write Duck Sauce newsletter art")
    ap.add_argument("--site", action="store_true", help="also write app/cassette/icon art into the site")
    ap.add_argument("--dispatch", help="directory to write hero.png and consistency card")
    args = ap.parse_args()
    spec = load_spec(args.input)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    write_newsroom = args.brand or (not args.input and not args.dispatch and not args.newsletter)
    write_letter = args.newsletter or (not args.input and not args.dispatch and not args.brand)
    if write_newsroom:
        render_newsroom_brand(out)
    if write_letter:
        render_newsletter_brand(out)
    if args.input or args.dispatch:
        hero = render_hero(spec)
        card = render_card(spec)
        if args.dispatch:
            dest = Path(args.dispatch)
            dest.mkdir(parents=True, exist_ok=True)
            hero.save(dest / "hero.png", optimize=True)
            card.save(dest / "consistency-cuba.png", optimize=True)
        else:
            hero.save(out / "hero.png", optimize=True)
            card.save(out / "card.png", optimize=True)
        if write_brand:
            hero.save(out / "sample-hero.png", optimize=True)
            card.save(out / "sample-card.png", optimize=True)
    if args.site:
        if not (HERE / "og-newsroom.png").exists() and not (out / "og-newsroom.png").exists():
            render_newsroom_brand(HERE)
        if not (HERE / "newsletter-cover.png").exists():
            render_newsletter_brand(HERE)
        render_site_art(HERE.parents[1])
    print("wrote", out)


if __name__ == "__main__":
    main()
