#!/usr/bin/env python3
"""THE SIGNAL daily article graphics.

Reusable generator for future dispatches, modeled on the Dec 27 Duck Sauce
hero and consistency-card layout, restyled in the navy-and-gold identity.

Usage:
  python3 brand/the-signal/make_graphics.py
  python3 brand/the-signal/make_graphics.py --out /tmp/signal-samples

Renders a 1600x900 hero and a side-by-side discernment/consistency card.
Edit SAMPLE below, or import render_hero / render_card from another script.
"""
from __future__ import annotations

import argparse
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
FONTS = ROOT / "assets" / "trd" / "fonts"

NAVY = (12, 16, 32)        # #0C1020
NAVY2 = (21, 27, 51)       # #151B33
NAVY3 = (28, 36, 68)       # #1C2444
GOLD = (208, 175, 108)     # #D0AF6C
GOLD2 = (228, 201, 138)    # #E4C98A
CREAM = (246, 241, 228)    # #F6F1E4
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


def cinzel(size, weight=700):
    f = ImageFont.truetype(str(FONTS / "Cinzel-var.ttf"), size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f


def garamond(size, weight=500, italic=False):
    name = "EBGaramond-Italic-var.ttf" if italic else "EBGaramond-var.ttf"
    f = ImageFont.truetype(str(FONTS / name), size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f


def courier(size, bold=False):
    name = "CourierPrime-Bold.ttf" if bold else "CourierPrime-Regular.ttf"
    return ImageFont.truetype(str(FONTS / name), size)


def oswald(size, weight=600):
    f = ImageFont.truetype(str(FONTS / "Oswald-VariableFont_wght.ttf"), size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f


def wrap(draw, text, font, width):
    words = text.split()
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


def waveform(draw, x0, x1, y, amp=18, settle=True):
    pts = []
    span = max(1, x1 - x0)
    for i in range(span + 1):
        t = i / span
        noise = math.sin(i * 0.37) * amp * (1 - t if settle else 1)
        noise += math.sin(i * 1.13) * amp * 0.45 * (1 - t if settle else 1)
        clean = math.sin(t * math.pi * 2) * 1.2
        pts.append((x0 + i, y + noise + clean))
    if len(pts) > 1:
        draw.line(pts, fill=GOLD2, width=2)


def render_hero(spec=None, size=(1600, 900)):
    spec = spec or SAMPLE
    W, H = size
    im = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(im)
    frame(d, W, H)
    d.text((80, 58), spec["kicker"], font=courier(22, True), fill=GOLD2)
    d.line([80, 102, W - 80, 102], fill=GOLD, width=2)
    waveform(d, 80, W - 80, 128, amp=14)

    h_font = garamond(52, 700)
    y = 168
    for ln in wrap(d, spec["headline"], h_font, W - 180):
        center(d, ln, h_font, y, CREAM, W)
        y += 66

    sub = garamond(32, 500)
    y += 10
    for ln in wrap(d, spec["dek"], sub, W - 220):
        center(d, ln, sub, y, GOLD2, W)
        y += 40

    d.line([560, y + 16, W - 560, y + 16], fill=GOLD, width=2)
    center(d, spec["dateline"], garamond(26, 500), y + 28, SOFT, W)
    center(d, spec["note"], garamond(26, 500, italic=True), y + 62, SOFT, W)

    cards = spec["cards"]
    x0, gap = 80, 28
    cw = (W - 160 - gap * (len(cards) - 1)) // len(cards)
    top, bot = 620, 812
    for i, (label, title, body) in enumerate(cards):
        x = x0 + i * (cw + gap)
        d.rectangle([x, top, x + cw, bot], fill=NAVY2, outline=NAVY3, width=2)
        d.rectangle([x, top, x + cw, top + 5], fill=GOLD)
        d.text((x + 22, top + 18), label.upper(), font=courier(16, True), fill=GOLD)
        d.text((x + 22, top + 46), title, font=garamond(26, 700), fill=CREAM)
        yy = top + 92
        for ln in wrap(d, body, garamond(20, 500), cw - 44):
            d.text((x + 22, yy), ln, font=garamond(20, 500), fill=SOFT)
            yy += 26

    foot = courier(18)
    d.text((80, 832), "therubberduck.net/newsroom/", font=foot, fill=MUTED)
    fr = "graphic: The Rubber Duck newsroom"
    d.text((W - 80 - d.textlength(fr, font=foot), 832), fr, font=foot, fill=MUTED)
    return im


def render_card(spec=None, size=(1600, 900)):
    spec = spec or SAMPLE
    W, H = size
    im = Image.new("RGB", (W, H), NAVY)
    d = ImageDraw.Draw(im)
    frame(d, W, H)
    d.text((60, 42), spec["card_kicker"], font=courier(22, True), fill=GOLD2)
    d.text((56, 78), spec["card_title"], font=garamond(32, 700), fill=CREAM)
    d.text((58, 132), spec["card_note"], font=garamond(24, 500, italic=True), fill=SOFT)

    lx, rx, colw = 60, 820, 720
    ptop, pbot = 184, 678
    for x, label in ((lx, spec["left_label"]), (rx, spec["right_label"])):
        d.rectangle([x, ptop, x + colw, pbot], fill=NAVY2, outline=NAVY3, width=2)
        d.rectangle([x, ptop, x + colw, ptop + 5], fill=GOLD)
        d.text((x + 24, ptop + 18), label, font=courier(18, True), fill=GOLD)

    def block(x, items, y):
        for src, txt in items:
            d.text((x + 24, y), src, font=courier(16, True), fill=GOLD2)
            y += 24
            for ln in wrap(d, txt, garamond(22, 500), colw - 48):
                d.text((x + 24, y), ln, font=garamond(22, 500), fill=CREAM)
                y += 26
            y += 10
        return y

    block(lx, spec["left"], ptop + 54)
    block(rx, spec["right"], ptop + 54)

    btop, bbot = 698, 846
    d.rectangle([60, btop, W - 60, bbot], fill=NAVY3, outline=GOLD, width=2)
    d.text((86, btop + 12), "VERIFIED  ·  CHANGED  ·  WATCH", font=courier(18, True), fill=GOLD2)
    y = btop + 42
    for n in spec["verified"]:
        d.text((86, y), "·  " + n, font=garamond(22, 500), fill=CREAM)
        y += 30
    return im


def render_brand_assets(out_dir: Path):
    out_dir.mkdir(parents=True, exist_ok=True)

    # square mark
    logo = Image.new("RGB", (1024, 1024), NAVY)
    d = ImageDraw.Draw(logo)
    d.rectangle([36, 36, 987, 987], outline=GOLD, width=4)
    d.rectangle([52, 52, 971, 971], outline=NAVY3, width=2)
    waveform(d, 140, 884, 430, amp=70)
    d.line([180, 560, 844, 560], fill=GOLD, width=6)
    center(d, "THE SIGNAL", cinzel(92, 700), 620, CREAM, 1024)
    center(d, "a narrative tracker", garamond(36, 500), 740, GOLD2, 1024)
    logo.save(out_dir / "logo-square.png", optimize=True)

    # wordmark, transparent
    wm = Image.new("RGBA", (1600, 360), (0, 0, 0, 0))
    d = ImageDraw.Draw(wm)
    center(d, "THE SIGNAL", cinzel(120, 700), 70, CREAM + (255,), 1600)
    d.line([430, 230, 1170, 230], fill=GOLD + (255,), width=3)
    center(d, "a narrative tracker by The Rubber Duck", garamond(36, 500), 250, GOLD2 + (255,), 1600)
    wm.save(out_dir / "wordmark.png")

    # newsletter banner
    ban = Image.new("RGB", (1456, 400), NAVY)
    d = ImageDraw.Draw(ban)
    d.rectangle([18, 18, 1437, 381], outline=GOLD, width=2)
    waveform(d, 80, 1376, 92, amp=16)
    center(d, "THE SIGNAL", cinzel(78, 700), 130, CREAM, 1456)
    center(d, "a narrative tracker by The Rubber Duck", garamond(30, 500), 230, GOLD2, 1456)
    center(d, '"in an information war - noise is fog, truth is signal."', garamond(26, 500, italic=True), 286, SOFT, 1456)
    ban.save(out_dir / "newsletter-banner.png", optimize=True)

    # newsletter cover
    cov = Image.new("RGB", (1456, 816), NAVY)
    d = ImageDraw.Draw(cov)
    d.rectangle([24, 24, 1431, 791], outline=GOLD, width=2)
    waveform(d, 90, 1366, 150, amp=28)
    center(d, "THE SIGNAL", cinzel(96, 700), 230, CREAM, 1456)
    center(d, "a narrative tracker by The Rubber Duck", garamond(34, 500), 360, GOLD2, 1456)
    d.line([528, 430, 928, 430], fill=GOLD, width=2)
    center(d, '"in an information war - noise is fog, truth is signal."', garamond(30, 500, italic=True), 460, CREAM, 1456)
    center(d, "sunday newsletter  ·  therubberduck.net/newsroom/", courier(22, True), 700, MUTED, 1456)
    cov.save(out_dir / "newsletter-cover.png", optimize=True)

    # divider
    div = Image.new("RGBA", (1200, 48), (0, 0, 0, 0))
    d = ImageDraw.Draw(div)
    d.line([40, 24, 1160, 24], fill=GOLD + (255,), width=2)
    d.ellipse([588, 16, 612, 40], outline=GOLD2 + (255,), width=2)
    div.save(out_dir / "divider.png")

    # og newsroom
    og = Image.new("RGB", (1200, 630), NAVY)
    d = ImageDraw.Draw(og)
    d.rectangle([22, 22, 1177, 607], outline=GOLD, width=2)
    waveform(d, 80, 1120, 120, amp=22)
    center(d, "THE SIGNAL", cinzel(84, 700), 190, CREAM, 1200)
    center(d, "a narrative tracker by The Rubber Duck", garamond(30, 500), 300, GOLD2, 1200)
    d.line([400, 360, 800, 360], fill=GOLD, width=2)
    center(d, '"in an information war - noise is fog, truth is signal."', garamond(26, 500, italic=True), 390, CREAM, 1200)
    center(d, "therubberduck.net/newsroom/", courier(20, True), 530, MUTED, 1200)
    og.save(out_dir / "og-newsroom.png", optimize=True)

    render_hero().save(out_dir / "sample-hero.png", optimize=True)
    render_card().save(out_dir / "sample-card.png", optimize=True)


def main():
    ap = argparse.ArgumentParser(description="Render THE SIGNAL brand assets and sample daily graphics")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent), help="output directory")
    args = ap.parse_args()
    out = Path(args.out)
    render_brand_assets(out)
    print("wrote", out)


if __name__ == "__main__":
    main()
