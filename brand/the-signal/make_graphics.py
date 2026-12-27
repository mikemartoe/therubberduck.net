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


def waveform_points(x0, x1, y, amp, samples=240):
    """Soft fading noise on the left resolving into one clean line on the right."""
    pts = []
    span = max(1.0, float(x1 - x0))
    for i in range(samples + 1):
        t = i / samples
        settle = _smoothstep((t - 0.16) / 0.58)
        noise_amp = amp * (1.0 - settle)
        noise = (
            math.sin(t * math.pi * 4.4) * 0.70
            + math.sin(t * math.pi * 7.6 + 0.85) * 0.22
            + math.sin(t * math.pi * 2.0 + 1.15) * 0.16
        ) * noise_amp
        clean = math.sin(t * math.pi * 1.05) * amp * 0.028 * settle
        pts.append((x0 + t * span, y + noise + clean))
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


def draw_waveform(im, x0, x1, y, amp=18, width=3, color=GOLD2, ghosts=True):
    """Anti-aliased waveform: 8x stroke polygons, then Lanczos downsample."""
    scale = 8
    overlay = Image.new("RGBA", (im.width * scale, im.height * scale), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    pts = waveform_points(x0 * scale, x1 * scale, y * scale, amp * scale, samples=280)

    if ghosts:
        ghost_layer = Image.new("RGBA", overlay.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(ghost_layer)
        for ghost, alpha, wmul in ((0.62, 78, 0.55), (0.32, 48, 0.42)):
            gpts = []
            for i, (x, yy) in enumerate(pts):
                t = i / (len(pts) - 1)
                fade = 1.0 - _smoothstep((t - 0.10) / 0.52)
                gpts.append((
                    x,
                    y * scale + (yy - y * scale) * (1.0 + ghost * fade),
                ))
            draw_brush(gd, gpts, max(2, width * scale * wmul), color + (alpha,))
        fade = _fade_mask(overlay.size, x0 * scale, x1 * scale)
        ghost_layer.putalpha(ImageChops.multiply(ghost_layer.getchannel("A"), fade))
        overlay.alpha_composite(ghost_layer)

    draw_brush(d, pts, max(3, width * scale), color + (255,))
    _composite_overlay(im, overlay)


def waveform_svg(width=520, height=64):
    pts = waveform_points(0, width, height / 2, height * 0.30, samples=160)

    def path_d(points):
        return "M " + " L ".join(f"{x:.2f} {y:.2f}" for x, y in points)

    ghosts = []
    for ghost, op in ((0.62, 0.30), (0.32, 0.16)):
        gpts = []
        for i, (x, yy) in enumerate(pts):
            t = i / (len(pts) - 1)
            fade = 1.0 - _smoothstep((t - 0.10) / 0.52)
            gpts.append((x, height / 2 + (yy - height / 2) * (1.0 + ghost * fade)))
        ghosts.append(
            f'<path d="{path_d(gpts)}" fill="none" stroke="url(#sigFade)" '
            f'stroke-width="1.5" opacity="{op}" stroke-linecap="round" stroke-linejoin="round"/>'
        )
    return (
        f'<svg class="sig-wave" viewBox="0 0 {width} {height}" role="img" '
        f'aria-label="soft noise on the left resolving into one clean gold signal line">'
        f'<defs><linearGradient id="sigFade" x1="0" y1="0" x2="1" y2="0">'
        f'<stop offset="0" stop-color="#E4C98A" stop-opacity="1"/>'
        f'<stop offset="0.55" stop-color="#E4C98A" stop-opacity="0"/>'
        f"</linearGradient></defs>"
        + "".join(ghosts)
        + f'<path d="{path_d(pts)}" fill="none" stroke="#E4C98A" stroke-width="2.4" '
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


def render_hero(spec=None, size=(1600, 900)):
    spec = spec or SAMPLE
    W, H = size
    im = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(im)
    frame(d, W, H)
    d.text((80, 46), spec["kicker"], font=courier(22, True), fill=GOLD2)
    d.line([80, 84, W - 80, 84], fill=GOLD, width=2)
    draw_waveform(im, 80, W - 80, 112, amp=22, width=3.4)
    d = ImageDraw.Draw(im)

    h_font = garamond(72, 700)
    y = 142
    for ln in wrap(d, spec["headline"], h_font, W - 140):
        center(d, ln, h_font, y, CREAM, W)
        y += 80

    sub = garamond(34, 500)
    y += 4
    for ln in wrap(d, spec["dek"], sub, W - 180):
        center(d, ln, sub, y, GOLD2, W)
        y += 42

    d.line([560, y + 6, W - 560, y + 6], fill=GOLD, width=2)
    center(d, spec["dateline"], garamond(26, 500), y + 14, SOFT, W)
    center(d, spec["note"], garamond(26, 500, italic=True), y + 44, SOFT, W)

    cards = spec["cards"]
    x0, gap = 80, 24
    cw = (W - 160 - gap * (len(cards) - 1)) // len(cards)
    top = y + 96
    title_font = garamond(34, 700)
    body_font = garamond(27, 500)
    wrapped = []
    max_h = 0
    for label, title, body in cards:
        tlines = wrap(d, title, title_font, cw - 48)
        blines = wrap(d, body, body_font, cw - 48)
        h = 28 + 36 + len(tlines) * 40 + 12 + len(blines) * 36 + 28
        wrapped.append((label, tlines, blines, h))
        max_h = max(max_h, h)
    bot = min(818, top + max_h)
    for i, (label, tlines, blines, _h) in enumerate(wrapped):
        x = x0 + i * (cw + gap)
        d.rectangle([x, top, x + cw, bot], fill=NAVY2, outline=NAVY3, width=2)
        d.rectangle([x, top, x + cw, top + 6], fill=GOLD)
        d.text((x + 24, top + 22), label.upper(), font=courier(18, True), fill=GOLD)
        ty = top + 56
        for ln in tlines:
            d.text((x + 24, ty), ln, font=title_font, fill=CREAM)
            ty += 40
        yy = ty + 12
        for ln in blines:
            d.text((x + 24, yy), ln, font=body_font, fill=SOFT)
            yy += 36

    foot = courier(18)
    d.text((80, 836), "therubberduck.net/newsroom/", font=foot, fill=MUTED)
    fr = "graphic: The Rubber Duck newsroom"
    d.text((W - 80 - d.textlength(fr, font=foot), 836), fr, font=foot, fill=MUTED)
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
    draw_waveform(
        im,
        int(size * 0.18),
        int(size * 0.82),
        int(size * 0.50),
        amp=int(size * 0.18),
        width=max(10, size // 18),
        ghosts=ghosts,
    )
    return im


def render_brand_assets(out_dir: Path):
    out_dir.mkdir(parents=True, exist_ok=True)

    logo = render_logo(1024, ghosts=False)
    logo.save(out_dir / "logo-square.png", optimize=True)

    wm = Image.new("RGBA", (1600, 360), (0, 0, 0, 0))
    d = ImageDraw.Draw(wm)
    center(d, "THE SIGNAL", cinzel(120, 700), 70, CREAM + (255,), 1600)
    d.line([430, 230, 1170, 230], fill=GOLD + (255,), width=3)
    center(d, "a narrative tracker by The Rubber Duck™", garamond(36, 500), 250, GOLD2 + (255,), 1600)
    wm.save(out_dir / "wordmark.png")

    ban = Image.new("RGB", (1456, 400), NAVY)
    d = ImageDraw.Draw(ban)
    d.rectangle([18, 18, 1437, 381], outline=GOLD, width=2)
    draw_waveform(ban, 80, 1376, 88, amp=18, width=3.2)
    d = ImageDraw.Draw(ban)
    center(d, "THE SIGNAL", cinzel(78, 700), 128, CREAM, 1456)
    center(d, "a narrative tracker by The Rubber Duck™", garamond(30, 500), 228, GOLD2, 1456)
    center(d, '"in an information war - noise is fog, truth is signal."', garamond(26, 500, italic=True), 286, SOFT, 1456)
    ban.save(out_dir / "newsletter-banner.png", optimize=True)

    cov = Image.new("RGB", (1456, 816), NAVY)
    d = ImageDraw.Draw(cov)
    d.rectangle([24, 24, 1431, 791], outline=GOLD, width=2)
    draw_waveform(cov, 90, 1366, 128, amp=26, width=4)
    d = ImageDraw.Draw(cov)
    center(d, "THE SIGNAL", cinzel(96, 700), 188, CREAM, 1456)
    center(d, "a narrative tracker by The Rubber Duck™", garamond(34, 500), 308, GOLD2, 1456)
    d.line([528, 372, 928, 372], fill=GOLD, width=2)
    center(d, '"in an information war - noise is fog, truth is signal."', garamond(30, 500, italic=True), 400, CREAM, 1456)
    d.rectangle([110, 490, 1346, 742], fill=NAVY2, outline=NAVY3, width=2)
    d.rectangle([110, 490, 1346, 498], fill=GOLD)
    center(d, "Sunday newsletter", cinzel(48, 700), 530, CREAM, 1456)
    center(d, "THE SIGNAL", cinzel(28, 700), 600, GOLD2, 1456)
    center(d, "morning dispatches, side by side, for everyday readers", garamond(28, 500), 652, GOLD2, 1456)
    center(d, "therubberduck.net/newsroom/", courier(22, True), 700, MUTED, 1456)
    cov.save(out_dir / "newsletter-cover.png", optimize=True)

    div = Image.new("RGBA", (1200, 48), (0, 0, 0, 0))
    draw_waveform(div, 40, 1160, 24, amp=8, width=2.2, ghosts=True)
    div.save(out_dir / "divider.png")

    og = Image.new("RGB", (1200, 630), NAVY)
    d = ImageDraw.Draw(og)
    d.rectangle([22, 22, 1177, 607], outline=GOLD, width=2)
    draw_waveform(og, 80, 1120, 118, amp=22, width=3.2)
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


def render_site_art(root: Path):
    """App cards, icons, cassette faces. Distinct art for THE SIGNAL and Newsletter."""
    logo = render_logo(1024, ghosts=False)
    logo.resize((168, 168), Image.Resampling.LANCZOS).save(root / "images/icons/the-signal.webp", "WEBP", quality=92)
    icon84 = render_logo(336, ghosts=False).resize((84, 84), Image.Resampling.LANCZOS)
    icon84.save(root / "images/icons/the-signal-84.webp", "WEBP", quality=92)
    logo.resize((168, 168), Image.Resampling.LANCZOS).save(root / "images/icons/ducksauce.webp", "WEBP", quality=92)
    icon84.save(root / "images/icons/ducksauce-84.webp", "WEBP", quality=92)

    tile = Image.new("RGB", (1400, 700), NAVY)
    d = ImageDraw.Draw(tile)
    d.rectangle([18, 18, 1381, 681], outline=GOLD, width=3)
    d.rectangle([48, 48, 1352, 652], outline=NAVY3, width=2)
    draw_waveform(tile, 90, 1310, 230, amp=78, width=10)
    d = ImageDraw.Draw(tile)
    center(d, "THE SIGNAL", cinzel(108, 700), 360, CREAM, 1400)
    d.line([430, 500, 970, 500], fill=GOLD, width=3)
    center(d, "a narrative tracker", garamond(42, 500), 530, GOLD2, 1400)
    tile.save(root / "assets/trd/img/app-grid/tile-the-signal.webp", "WEBP", quality=90)
    tile.save(root / "assets/trd/img/app-grid/tile-duck-sauce.webp", "WEBP", quality=90)

    news = Image.new("RGB", (1400, 700), NAVY)
    d = ImageDraw.Draw(news)
    d.rectangle([18, 18, 1381, 681], outline=GOLD, width=3)
    d.rectangle([0, 0, 1400, 108], fill=NAVY3)
    d.rectangle([0, 108, 1400, 116], fill=GOLD)
    center(d, "SUNDAY EDITION", courier(36, True), 34, GOLD2, 1400)
    draw_waveform(news, 110, 1290, 230, amp=52, width=8)
    d = ImageDraw.Draw(news)
    center(d, "SUNDAY", cinzel(92, 700), 300, CREAM, 1400)
    center(d, "NEWSLETTER", cinzel(92, 700), 410, CREAM, 1400)
    d.line([430, 530, 970, 530], fill=GOLD, width=3)
    center(d, "THE SIGNAL", cinzel(48, 700), 552, GOLD2, 1400)
    news.save(root / "assets/trd/img/app-grid/tile-newsletter.webp", "WEBP", quality=90)

    news_icon = Image.new("RGB", (512, 512), NAVY)
    d = ImageDraw.Draw(news_icon)
    d.rounded_rectangle([22, 22, 489, 489], radius=40, outline=GOLD, width=10)
    center(d, "SUNDAY", courier(32, True), 58, GOLD2, 512)
    draw_waveform(news_icon, 70, 442, 270, amp=78, width=14, ghosts=False)
    news_icon.save(root / "assets/trd/img/app-grid/icon-newsletter.webp", "WEBP", quality=92)

    face = Image.new("RGB", (560, 872), NAVY)
    d = ImageDraw.Draw(face)
    d.rectangle([0, 0, 559, 871], fill=NAVY)
    d.rectangle([14, 14, 545, 857], outline=GOLD, width=5)
    d.rectangle([28, 28, 531, 843], outline=NAVY3, width=2)
    d.text((40, 42), "TRD-007", font=courier(20, True), fill=GOLD)
    center(d, "THE RUBBER DUCK", courier(18, True), 42, GOLD2, 560)
    draw_waveform(face, 56, 504, 250, amp=78, width=12, ghosts=True)
    d = ImageDraw.Draw(face)
    center(d, "THE SIGNAL", cinzel(52, 700), 390, CREAM, 560)
    d.line([140, 468, 420, 468], fill=GOLD, width=3)
    center(d, "narrative tracker", garamond(30, 500), 492, GOLD2, 560)
    mark = render_logo(220, ghosts=False)
    face.paste(mark, (170, 560))
    d = ImageDraw.Draw(face)
    d.rectangle([0, 802, 560, 872], fill=NAVY2)
    d.rectangle([0, 802, 560, 808], fill=GOLD)
    center(d, "FIELD DISPATCH  ·  TRD-007", courier(18, True), 826, GOLD2, 560)
    for name, size in (
        ("face-the-signal.webp", (560, 872)),
        ("face-the-signal-400.webp", (400, 623)),
        ("face-the-signal-200.webp", (200, 311)),
        ("face-ducksauce.webp", (560, 872)),
        ("face-ducksauce-400.webp", (400, 623)),
        ("face-ducksauce-200.webp", (200, 311)),
    ):
        face.resize(size, Image.Resampling.LANCZOS).save(root / "assets/trd/img/cassettes" / name, "WEBP", quality=90)
    face.resize((400, 623), Image.Resampling.LANCZOS).save(root / "assets/trd/img/cassettes/face-ducksauce-400.jpg", quality=90)
    face.resize((200, 311), Image.Resampling.LANCZOS).save(root / "assets/trd/img/cassettes/face-ducksauce-200.jpg", quality=90)

    og = Image.open(HERE / "og-newsroom.png").convert("RGB")
    og.save(root / "images/newsroom/og/newsroom.jpg", quality=90)


def main():
    ap = argparse.ArgumentParser(description="Render THE SIGNAL brand assets and daily graphics")
    ap.add_argument("--out", default=str(HERE), help="output directory")
    ap.add_argument("--input", help="JSON file with hero/card fields")
    ap.add_argument("--brand", action="store_true", help="also write the brand kit")
    ap.add_argument("--site", action="store_true", help="also write app/cassette/icon art into the site")
    ap.add_argument("--dispatch", help="directory to write hero.png and consistency card")
    args = ap.parse_args()
    spec = load_spec(args.input)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    write_brand = args.brand or (not args.input and not args.dispatch)
    if write_brand:
        render_brand_assets(out)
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
            render_brand_assets(HERE)
        render_site_art(HERE.parents[1])
    print("wrote", out)


if __name__ == "__main__":
    main()
