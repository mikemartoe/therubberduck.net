#!/usr/bin/env python3
"""Build THE SIGNAL breaking-news pages from newsroom/breaking.json.

  python3 tools/newsroom-breaking.py
  python3 tools/newsroom-breaking.py --now 2026-12-27T18:33:37-05:00

Reads newsroom/breaking.json. Writes the breaking section on newsroom.html,
new /newsroom/<slug>/ pages, updates to existing /newsroom/<slug>/ articles,
citation screenshots already stored under each article's cite/ folder,
hero images from brand/the-signal/make_graphics.py, then refreshes
newsroom/feed.xml, sitemaps/news.xml, sitemaps/pages.xml,
sitemaps/all-urls.txt, llms.txt and llms-full.txt.

Times live on each item. article_published is required. updated is optional.
A rerun never invents a published time and never bumps updated unless that
item's updated field in the JSON changed. --now defaults to the current
America/New_York time and is used only for the 48-hour breaking window and
the news sitemap. Displayed times use the real America/New_York offset.

Item fields
  slug              folder name under /newsroom/
  kind              "new" builds a page from this data; "update" patches
                    the existing /newsroom/<slug>/ article
  canonical         full article URL
  headline, status, summary, body, citations
  article_published ISO time with the ET offset, set once when the item
                    first goes live
  updated           ISO time, only after a substantive change
  updated_note      visible note under the updated time
  update_heading    heading placed above an update body
  body_links        optional list of {phrase, url} inline links
  map               optional figure for a new article

Add a new item
  1. Append an object with kind "new" and the fields above.
  2. Put citation screenshots in newsroom/<slug>/cite/.
  3. Write inline links as markdown in body, or as body_links.
  4. Set article_published to the real ET go-live time. Do not set updated
     until a later substantive change.
  5. Run this script. The new card appears in the newsroom breaking section
     while the item is within 48 hours. The article URL stays live after that.

Add an update to any existing article
  1. Append an object with kind "update", slug of the existing article,
     canonical of that article, and the original article_published.
  2. Set updated to the real ET time of this change, plus updated_note and
     update_heading. Put the update text in body and its sources in citations.
  3. Run this script. The original published time stays. The page gains or
     refreshes the visible updated time, the note, the update heading, the
     update body and citations, dateModified, and article:modified_time.

Status must be one of: reported claim, what was said, what changed,
verified, watch. Byline is always The Rubber Duck. No personal names.
"""
from __future__ import annotations

import argparse
import datetime as dt
import html
import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(os.environ["SIGNAL_SITE_ROOT"]).resolve() if os.environ.get("SIGNAL_SITE_ROOT") else Path(__file__).resolve().parents[1]
SITE = "https://therubberduck.net"
DATA = ROOT / "newsroom" / "breaking.json"
CSS_VER = "20261227brk2"
HERO_VER = "brk3"
ET = ZoneInfo("America/New_York")
MARK_B = "<!-- breaking:begin -->"
MARK_E = "<!-- breaking:end -->"
UPD_B = "<!-- cuba-update:begin -->"
UPD_E = "<!-- cuba-update:end -->"

NBC_CUBA = "https://www.nbcnews.com/politics/donald-trump/trump-decide-military-action-cuba-weapons-rcna616313"
LOCAL10 = "https://www.local10.com/news/2026/12/27/faa-alerts-to-flight-constrained-areas-in-central-florida-near-cuba/"


def load():
    return json.loads(DATA.read_text(encoding="utf-8"))


def parse_iso(s):
    d = dt.datetime.fromisoformat(s)
    if d.tzinfo is None:
        d = d.replace(tzinfo=ET)
    return d.astimezone(ET)


def now_et():
    return dt.datetime.now(ET).replace(microsecond=0).isoformat()


def item_published(item):
    return item["article_published"]


def item_updated(item):
    return item.get("updated") or ""


def item_stamp(item):
    return item_updated(item) or item_published(item)


def within_48h(item, now):
    stamp = parse_iso(item_stamp(item))
    return (parse_iso(now) - stamp) <= dt.timedelta(hours=48) and stamp <= parse_iso(now) + dt.timedelta(minutes=5)


def fmt_et(iso):
    d = parse_iso(iso)
    hour = d.strftime("%I").lstrip("0")
    ampm = d.strftime("%p")
    return f"{d.strftime('%B')} {d.day}, {d.year} · {hour}:{d.strftime('%M')} {ampm} ET"


def fmt_et_short(iso):
    d = parse_iso(iso)
    hour = d.strftime("%I").lstrip("0")
    return f"{d.strftime('%b')} {d.day}, {d.year}, {hour}:{d.strftime('%M')} {d.strftime('%p')} ET"


def e(s):
    return html.escape(s, quote=True)


def shot_name(cite):
    return Path(cite["screenshot"]).name


def cite_iso(published):
    m = re.search(
        r"(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),\s+(\d{4})(?:,\s+(\d{1,2}):(\d{2})\s*(AM|PM)\s*ET)?",
        published,
        re.I,
    )
    months = {n: i for i, n in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), 1)}
    if not m:
        m2 = re.search(r"(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),\s+(\d{4})", published, re.I)
        if not m2:
            if re.search(r"Dec 2026", published):
                return "2026-12"
            return None
        mon, day, year = m2.group(1)[:3].title(), int(m2.group(2)), int(m2.group(3))
        return f"{year:04d}-{months[mon]:02d}-{day:02d}"
    mon, day, year = m.group(1)[:3].title(), int(m.group(2)), int(m.group(3))
    if m.group(4):
        hour = int(m.group(4)) % 12
        if m.group(6).upper() == "PM":
            hour += 12
        return f"{year:04d}-{months[mon]:02d}-{day:02d}T{hour:02d}:{m.group(5)}:00-05:00"
    return f"{year:04d}-{months[mon]:02d}-{day:02d}"


def citation_schema(cite):
    typ = cite.get("schema_type") or "CreativeWork"
    obj = {"@type": typ, "name": cite["title"], "url": cite["url"]}
    iso = cite_iso(cite.get("published") or "")
    if iso:
        obj["datePublished"] = iso
    outlet = cite.get("outlet") or ""
    if typ == "SocialMediaPosting":
        if "Truth Social" in outlet:
            obj["author"] = {"@type": "Person", "name": "Donald J. Trump"}
        elif "White House" in outlet:
            obj["author"] = {"@type": "Organization", "name": "The White House"}
        else:
            obj["author"] = {"@type": "Organization", "name": outlet}
    elif typ == "Legislation":
        obj["publisher"] = {"@type": "Organization", "name": outlet}
        if cite.get("legislationIdentifier"):
            obj["legislationIdentifier"] = cite["legislationIdentifier"]
    else:
        obj["publisher"] = {"@type": "Organization", "name": outlet}
    return obj


def cite_html(cite, rel_prefix=""):
    url = cite["url"]
    name = shot_name(cite)
    w, h = cite.get("screenshot_size") or [1200, 1500]
    src = f"{rel_prefix}cite/{name}"
    cap_bits = [f"{e(cite['outlet'])}: {e(cite['title'])}, {e(cite['published'])}."]
    if cite.get("archive_copy"):
        cap_bits.append("the image is an archive copy.")
    cap_bits.append(f'<a href="{e(url)}" target="_blank" rel="noopener noreferrer">{e(url)}</a>')
    if cite.get("internal_link"):
        eo = cite.get("legislationIdentifier") or ""
        cap_bits.append(
            f' <a href="{e(cite["internal_link"])}">Executive Order {e(eo)}</a> in the EO library.'
        )
    return (
        f'<blockquote cite="{e(url)}">{e(cite["excerpt"])}</blockquote>\n'
        f'<figure class="ds-fig">'
        f'<a href="{e(url)}" target="_blank" rel="noopener noreferrer">'
        f'<img src="{e(src)}" width="{w}" height="{h}" alt="{e(cite["alt"])}" loading="lazy" decoding="async">'
        f"</a>"
        f'<figcaption>{" ".join(cap_bits)}</figcaption>'
        f"</figure>"
    )


def md_links(text):
    def repl(m):
        label, url = m.group(1), html.unescape(m.group(2))
        return (
            f'<a href="{e(url)}" target="_blank" rel="noopener noreferrer">{label}</a>'
        )
    return re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", repl, text)


def map_html(item):
    mp = item.get("map")
    if not mp:
        return ""
    src = mp["file"]
    return (
        f'<figure class="sig-map">'
        f'<img src="{e(src)}" width="{mp["width"]}" height="{mp["height"]}" alt="{e(mp["alt"])}" decoding="async">'
        f'<figcaption>{e(mp["caption"])}</figcaption>'
        f"</figure>"
    )


SUPPORT_LINE = "Supporting the site keeps it free."
SUPPORT_TAIL_RE = re.compile(
    r"(?:\s*<p>\s*(?:support the mission\.|support my mission\.|Support the Duck\.?|Supporting the site keeps it free\.)\s*</p>)+\s*$",
    re.I,
)


def strip_trailing_support(body):
    return SUPPORT_TAIL_RE.sub("", body or "")


def linkify_body(item):
    slug = item["slug"]
    paras = []
    cites = {c["outlet"]: c["url"] for c in item["citations"]}
    for p in item["body"]:
        t = md_links(e(p))
        for link in item.get("body_links") or []:
            phrase = e(link["phrase"])
            if phrase in t and f'href="{e(link["url"])}"' not in t:
                t = t.replace(
                    phrase,
                    f'<a href="{e(link["url"])}" target="_blank" rel="noopener noreferrer">{phrase}</a>',
                    1,
                )
        if "faa-south-florida-reroutes" in slug:
            paras.append(f"<p>{t}</p>")
            continue
        if slug == "cuba-warship-florida-tankers-and-a-decision-weeks-away":
            t = t.replace("Fox News", f'<a href="{e(cites.get("Fox News",""))}" target="_blank" rel="noopener noreferrer">Fox News</a>', 1)
            t = t.replace("NBC News", f'<a href="{NBC_CUBA}" target="_blank" rel="noopener noreferrer">NBC News</a>', 1)
            t = t.replace("CARICOM", "CARICOM", 1)
            ap = next((c["url"] for c in item["citations"] if c["outlet"] == "AP" and "mediate" in c["title"].lower()), None)
            if ap:
                t = t.replace("AP reported that CARICOM", f'<a href="{e(ap)}" target="_blank" rel="noopener noreferrer">AP</a> reported that CARICOM', 1)
                t = t.replace("AP also reported", f'<a href="{e(ap)}" target="_blank" rel="noopener noreferrer">AP</a> also reported', 1)
            faa = next((c["url"] for c in item["citations"] if "fly.faa.gov" in c["url"]), None)
            if faa:
                t = t.replace("the FAA posted", f'the <a href="{e(faa)}" target="_blank" rel="noopener noreferrer">FAA</a> posted', 1)
            t = t.replace("Local 10 in Miami", f'<a href="{LOCAL10}" target="_blank" rel="noopener noreferrer">Local 10</a> in Miami', 1)
            t = t.replace(
                "Executive Order 14380",
                '<a href="https://therubberduck.net/eo-library/14380/">Executive Order 14380</a>',
                1,
            )
        elif slug == "trump-somalia-remittances-ban-upcoming-executive-order":
            ts = next((c["url"] for c in item["citations"] if "truthsocial.com" in c["url"]), None)
            if ts:
                t = t.replace("Truth Social post", f'<a href="{e(ts)}" target="_blank" rel="noopener noreferrer">Truth Social post</a>', 1)
            wh = next((c["url"] for c in item["citations"] if "x.com/WhiteHouse" in c["url"]), None)
            if wh:
                t = t.replace("The White House posted", f'<a href="{e(wh)}" target="_blank" rel="noopener noreferrer">The White House</a> posted', 1)
                t = t.replace("the White House posted", f'<a href="{e(wh)}" target="_blank" rel="noopener noreferrer">the White House</a> posted', 1)
            for outlet in ("Just the News", "CNN", "AP"):
                url = cites.get(outlet)
                if url:
                    t = t.replace(outlet, f'<a href="{e(url)}" target="_blank" rel="noopener noreferrer">{outlet}</a>', 1)
            t = t.replace(
                "Executive Order 14395",
                '<a href="https://therubberduck.net/eo-library/14395/">Executive Order 14395</a>',
                1,
            )
        elif slug == "trump-will-not-sign-chip-export-bill-allows-it-to-become-law":
            ts = next((c["url"] for c in item["citations"] if "truthsocial.com" in c["url"]), None)
            if ts:
                t = t.replace("Truth Social", f'<a href="{e(ts)}" target="_blank" rel="noopener noreferrer">Truth Social</a>', 1)
            for outlet in ("AP", "CNN", "New York Post"):
                url = cites.get(outlet)
                if url:
                    t = t.replace(outlet, f'<a href="{e(url)}" target="_blank" rel="noopener noreferrer">{outlet}</a>', 1)
            cong = cites.get("Congress.gov")
            if cong:
                t = t.replace("Congress.gov", f'<a href="{e(cong)}" target="_blank" rel="noopener noreferrer">Congress.gov</a>', 1)
            gov = cites.get("govinfo (U.S. Government Publishing Office)")
            if gov:
                t = t.replace("govinfo", f'<a href="{e(gov)}" target="_blank" rel="noopener noreferrer">govinfo</a>', 1)
        paras.append(f"<p>{t}</p>")
    return "\n".join(paras)


def word_count(item):
    return sum(len(p.split()) for p in item["body"])


def hero_alt(item, iso):
    return (
        f"THE SIGNAL breaking: {item['headline']}. "
        f"{fmt_et_short(iso)}."
    )


def render_hero(item, dest: Path, iso):
    spec_mod = importlib.util.spec_from_file_location(
        "signal_graphics", ROOT / "brand" / "the-signal" / "make_graphics.py"
    )
    mod = importlib.util.module_from_spec(spec_mod)
    spec_mod.loader.exec_module(mod)
    spec = {
        "kicker": "THE SIGNAL  ·  BREAKING  ·  " + parse_iso(iso).strftime("%b %d, %Y").upper() + "  ·  " + parse_iso(iso).strftime("%A").upper(),
        "headline": item["headline"],
        "dek": item["summary"].split(". ")[0].rstrip(".") + ".",
        "dateline": fmt_et_short(iso),
        "note": "what is confirmed, with the original sources.",
        "cards": [
            (item["status"], "status", item["status"]),
            ("sources", "original reporting", item["citations"][0]["outlet"] + " and others"),
            ("watch", "still open", "keep your eyes open for the next official step."),
        ],
    }
    dest.mkdir(parents=True, exist_ok=True)
    mod.render_hero(spec).save(dest / "hero.png", optimize=True)


NAV = '''<header class="trd-nav" id="trd-nav"><div class="tn-in">
<a class="tn-logo" href="../../" aria-label="The Rubber Duck, home"><img src="../../assets/trd/img/duck-banner.webp" width="40" height="34" alt=""><span class="tn-wm" aria-hidden="true">THE RUBBER DUCK<sup>&trade;</sup></span></a>
<nav class="tn-links" id="tn-links" aria-label="Rooms"><a href="../../videos.html">Videos</a><a href="../../listening-room.html">Recordings</a><a href="../../pdfs.html">PDFs</a><a href="../../eo-library/">EO Library</a><a href="../../ledger.html">Q Drop Ledger</a><a href="../../ledger.html?view=photos">Photo Search</a><a href="../../memes.html">Memes</a><a href="../../x/">X Archive</a><a href="../../newsroom.html">THE SIGNAL</a><a href="../../gear.html#anon-mission">Book</a></nav>
<form class="tn-search" id="tn-form" role="search" action="../../x/" method="get"><svg class="tn-mag" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><input class="tn-q" id="tn-q" name="q" type="search" placeholder="Search the archive" aria-label="Search the whole archive" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="tn-res" aria-autocomplete="list"><div class="tn-res" id="tn-res" role="listbox" aria-label="Search results" hidden></div></form>
<button class="tn-btn tn-menu" id="tn-menu" type="button" aria-expanded="false" aria-controls="tn-links" aria-label="Menu"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
<button class="tn-btn tn-sb" id="tn-sbtn" type="button" aria-expanded="false" aria-label="Search the archive"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
</div></header>
<script>window.trdNav||(function(){var s=document.createElement('script');s.src='../../assets/trd/sitenav.js?v=20261227ds1';s.setAttribute('data-trd-keep','');document.head.appendChild(s);})();</script>'''

FOOT = '''<footer class="site-foot">
  <div class="sf-in">
    <div class="sf-brand">
      <a class="sf-logo" href="../../"><img src="../../assets/trd/img/duck-banner.webp" width="268" height="230" alt="The Rubber Duck, site logo, link to home" loading="lazy" decoding="async">THE RUBBER DUCK&trade;</a>
      <p>An open archive of the Q era: every Q drop, the shows, X Space recordings, PDFs, memes, articles and X posts.</p>
      <a class="sf-x" href="https://x.com/TheRubberDuck79" target="_blank" rel="noopener me"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M18.2 2.3h3.4l-7.4 8.4 8.7 11.5h-6.8l-5.3-7-6.1 7H1.3l7.9-9L.9 2.3h7l4.8 6.4zm-1.2 17.9h1.9L7.1 4.2H5.1z"/></svg>Follow @TheRubberDuck79</a>
    </div>
    <nav class="sf-col" aria-label="The archive">
      <h2>The archive</h2>
      <ul><li><a href="../../videos.html">Videos</a></li><li><a href="../../listening-room.html">Recordings</a></li><li><a href="../../pdfs.html">PDFs</a></li><li><a href="../../eo-library/">EO Library</a></li><li><a href="../../ledger.html">Q Drop Ledger</a></li><li><a href="../../ledger.html?view=photos">Photo Search</a></li><li><a href="../../memes.html">Memes</a></li><li><a href="../../x/">X Archive</a></li><li><a href="../../newsroom.html">THE SIGNAL</a></li><li><a href="../../album.html">The Red Pill Album</a></li></ul>
    </nav>
    <nav class="sf-col" aria-label="Supporting the site keeps it free.">
      <h2>Support</h2>
      <ul><li><a href="../../sponsor.html">Rubberduck Business &amp;<br>Service Sponsors</a></li><li><a href="../../#stores">Rubber Duck Merch &amp; Exchange Mall</a></li><li><a href="https://rubberduck41.gumroad.com/l/ttmhx" target="_blank" rel="noopener">The book (Gumroad)</a></li><li><a href="https://buymeacoffee.com/re7l3hzgju/membership" target="_blank" rel="noopener">become a member</a></li><li><a href="https://buymeacoffee.com/re7l3hzgju" target="_blank" rel="noopener">Supporting the site keeps it free.</a></li></ul>
    </nav>
    <div class="sf-col">
      <h2>Contact</h2>
      <ul><li><a href="https://x.com/TheRubberDuck79" target="_blank" rel="noopener">Message @TheRubberDuck79 on X</a></li><li><a href="https://x.com/TheRubberDuck79" target="_blank" rel="noopener">Order and sponsor questions on X</a></li><li><button class="sf-btn" type="button" data-sug-open>Suggestion box</button></li></ul>
    </div>
  </div>
  <div class="sf-substack" role="region" aria-label="Subscribe by email on Substack">
  <iframe data-src="https://therubberduck78.substack.com/embed" width="480" height="260" style="border: 1px solid #EEE; background: white; max-width: 100%; width: 480px; height: 260px;" frameborder="0" scrolling="no" loading="lazy" title="Subscribe to The Rubber Duck on Substack"></iframe><noscript><iframe src="https://therubberduck78.substack.com/embed" width="480" height="260" style="border: 1px solid #EEE; background: white; max-width: 100%; width: 480px; height: 260px;" frameborder="0" scrolling="no" loading="lazy" title="Subscribe to The Rubber Duck on Substack"></iframe></noscript><script>(function(){var f=document.querySelector(".sf-substack iframe[data-src]");if(!f)return;function go(){if(!f.src||f.src==="about:blank"){f.src=f.getAttribute("data-src");}}if(!("IntersectionObserver" in window)){go();return;}var o=new IntersectionObserver(function(e){if(e[0].isIntersecting){o.disconnect();go();}},{rootMargin:"400px 0px"});o.observe(f);})();</script>
</div>
<div class="sf-legal">
    <p>Disclaimer: this is an independent archive of public posts, documents and recordings, kept for research and commentary. Third-party material belongs to its owners and is shown for reference. Nothing here is financial, legal or medical advice. Not affiliated with X, Spotify, Rumble, Gumroad or Buy Me a Coffee. Newsroom background photos: public domain, see <a href="../../newsroom/CREDITS.md">credits</a>.</p>
    <p>&copy; 2026 The Rubber Duck&trade;. All rights reserved.</p>
  </div>
</footer>
<script src="../../assets/trd/share.js?v=7861f370e4"></script>
<script src="../../assets/seo/newsroom-share.js?v=signal1"></script>
<script src="../../assets/trd/site-chrome.js?v=20261226n" defer data-trd-keep></script>'''

READ_KEY = '''<aside class="sig-read" aria-label="how to read this dispatch"><p class="sig-read-h">how to read this dispatch</p><ul class="sig-read-cues"><li><b>reported claim</b><span>what was said</span></li><li><b>what changed</b><span>wording or placement</span></li><li><b>verified</b><span>the record supports it</span></li><li><b>watch</b><span>still unconfirmed</span></li></ul></aside>'''

HEAD_ASSETS = f'''<link rel="icon" href="../../favicon-duck-white.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="../../favicon-duck-white-32.png"><link rel="apple-touch-icon" href="../../apple-touch-icon.png"><link rel="stylesheet" href="../../assets/trd/suggest.css" data-trd-keep>
<script src="../../assets/trd/suggest.js?v=ctxfix1" data-trd-keep></script>
<link rel="stylesheet" href="../../assets/trd/bookbanner.css?v=20261226ng" data-trd-keep>
<script src="../../assets/trd/bookbanner.js?v=20261226d" data-trd-keep></script>
<link rel="stylesheet" href="../../assets/trd/duckpod.css?v=20261123p" data-trd-keep>
<script src="../../assets/trd/duckpod.js?v=20261123p" data-trd-keep></script>
<script src="../../assets/trd/track.js" data-trd-keep></script>
<script src="../../assets/trd/visit.js?v=20261025s1" data-trd-keep></script>
<script data-goatcounter="https://therubberduck.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>
<script src="../../assets/trd/appbar.js?v=20261219qdl"></script>
<link rel="stylesheet" href="../../assets/trd/sitenav.css?v=20261226ng">
<link rel="stylesheet" href="../../assets/trd/newsroom.css?v={CSS_VER}">
<link rel="stylesheet" href="../../assets/trd/share.css?v=20261030c">
<link rel="stylesheet" href="../../assets/seo/dx-share.css?v=signal1">
<script src="../../assets/trd/analytics.js?v=20261221sb" data-trd-keep></script>'''


def article_page(item, iso):
    slug = item["slug"]
    url = f"{SITE}/newsroom/{slug}/"
    headline = item["headline"]
    summary = item["summary"]
    wc = word_count(item)
    alt = hero_alt(item, iso)
    modified = item_updated(item) or iso
    img = f"{SITE}/newsroom/{slug}/hero.png?v={"brk4" if slug == "cuba-drones-90-miles-from-florida" else HERO_VER}"
    cites = [citation_schema(c) for c in item["citations"]]
    for link in item.get("body_links") or []:
        cites.append({
            "@type": "CreativeWork",
            "name": link["phrase"],
            "url": link["url"],
            "publisher": {"@type": "Organization", "name": "FAA ATCSCC"},
        })
    graph = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Organization",
                "@id": f"{SITE}/#org",
                "name": "The Rubber Duck",
                "url": f"{SITE}/",
                "logo": {"@type": "ImageObject", "url": f"{SITE}/favicon-192.png", "width": 192, "height": 192},
                "sameAs": ["https://x.com/TheRubberDuck79", "https://x.com/TheRubberDuck78"],
            },
            {
                "@type": "NewsArticle",
                "@id": f"{url}#article",
                "headline": headline,
                "datePublished": iso,
                "dateModified": modified,
                "description": summary,
                "image": [img],
                "author": {"@type": "Person", "name": "The Rubber Duck", "url": "https://x.com/TheRubberDuck79"},
                "publisher": {"@id": f"{SITE}/#org"},
                "mainEntityOfPage": url,
                "url": url,
                "inLanguage": "en",
                "articleSection": "News",
                "wordCount": wc,
                "citation": cites,
                "isPartOf": {"@type": "CollectionPage", "@id": f"{SITE}/newsroom.html"},
            },
            {
                "@type": "BreadcrumbList",
                "itemListElement": [
                    {"@type": "ListItem", "position": 1, "name": "Home", "item": f"{SITE}/"},
                    {"@type": "ListItem", "position": 2, "name": "THE SIGNAL", "item": f"{SITE}/newsroom.html"},
                    {"@type": "ListItem", "position": 3, "name": headline, "item": url},
                ],
            },
        ],
    }
    cites_html = "\n".join(cite_html(c) for c in item["citations"])
    body = strip_trailing_support(linkify_body(item))
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(headline)} | THE SIGNAL | The Rubber Duck™</title>
<meta name="description" content="{e(summary)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<link rel="canonical" href="{url}">
<link rel="alternate" type="application/rss+xml" title="THE SIGNAL" href="{SITE}/newsroom/feed.xml">
<meta name="author" content="The Rubber Duck">
<meta property="og:type" content="article">
<meta property="og:site_name" content="The Rubber Duck™">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="{e(headline)}">
<meta property="og:description" content="{e(summary)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{img}">
<meta property="og:image:width" content="1600"><meta property="og:image:height" content="900"><meta property="og:image:alt" content="{e(alt)}">
<meta property="article:published_time" content="{iso}">
<meta property="article:modified_time" content="{modified}">
<meta property="article:section" content="news">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@TheRubberDuck79">
<meta name="twitter:creator" content="@TheRubberDuck79">
<meta name="twitter:title" content="{e(headline)}">
<meta name="twitter:description" content="{e(summary)}">
<meta name="twitter:image" content="{img}">
<meta name="twitter:image:alt" content="{e(alt)}">
<meta name="theme-color" content="#0C1020">
{HEAD_ASSETS}
<style>.sheet h1.asis{{font-size:46px;line-height:1.06;margin:14px 0 12px}}@media(max-width:700px){{.sheet h1.asis{{font-size:30px;margin:12px 0 10px}}}}.story figure.ds-hero img,.story figure.ds-fig img{{width:100%;height:auto;display:block;border:1px solid rgba(208,175,108,.55)}}.story a{{color:#8FB8FF;text-decoration:underline}}</style>
<script type="application/ld+json">{json.dumps(graph, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")}</script>
</head>
<body>
{NAV}
<main class="nr-room"><div class="nr-bg" aria-hidden="true"></div><div class="nr-wrap">
<nav class="crumbs" aria-label="Breadcrumb"><a href="../../">Home</a><span aria-hidden="true">&rsaquo;</span><a href="../../newsroom.html">THE SIGNAL</a><span aria-hidden="true">&rsaquo;</span><a href="../../newsroom.html#breaking">Breaking</a></nav>
<article class="sheet"><p class="sheet-compact"><a href="../../newsroom.html">THE SIGNAL · breaking · {e(fmt_et_short(iso))} · {wc} words</a></p><p class="ear"><span>Breaking</span><span>{e(item["status"])}</span></p><p class="mast"><a href="../../newsroom.html">THE SIGNAL</a></p><p class="strip"><span>Article</span><span><time datetime="{iso}">published {e(fmt_et(iso))}</time></span><span>{wc} words</span></p><h1 class="asis">{e(headline)}</h1><p class="byline">By The Rubber Duck™ &middot; <a href="https://x.com/TheRubberDuck79">@TheRubberDuck79</a></p>{READ_KEY}
<div class="story nodrop"><figure class="ds-hero"><img src="hero.png?v={"brk4" if slug == "cuba-drones-90-miles-from-florida" else HERO_VER}" width="1600" height="900" alt="{e(alt)}" decoding="async"><figcaption>THE SIGNAL · {e(fmt_et_short(iso))}. graphic: The Rubber Duck newsroom.</figcaption></figure>
<p class="ds-dek">{e(summary)}</p>
<p class="sig-status"><b>{e(item["status"])}</b></p>
{map_html(item)}
{body}
<h2>sources</h2>
{cites_html}
<p>keep your eyes open, check the receipts and the timestamps before you accept a headline, and browse the full archive in the <a href="https://therubberduck.net/newsroom.html">THE SIGNAL newsroom</a>.</p>
<p>Supporting the site keeps it free.</p>
</div>
<aside class="ds-support" id="ds-support" aria-label="Supporting the site keeps it free.">
  <img class="ds-support-coin" src="../../assets/trd/img/mission-coin-320.webp?v=20261122a" width="56" height="56" alt="" decoding="async">
  <div class="ds-support-copy">
    <p class="ds-support-p">Supporting the site keeps it free.</p>
    <a class="ds-support-go" href="https://buymeacoffee.com/re7l3hzgju" target="_blank" rel="noopener">Supporting the site keeps it free.</a>
  </div>
</aside>
<section class="dx-share" aria-label="Share this piece"><p class="dx-share-h">Share this dispatch <small>Front page · platforms below</small></p><div class="dx-share-row" data-share-id="{e(slug)}" data-share-page="{url}" data-share-card="{img}" data-share-label="Share {e(headline)}" data-share-text="{e(headline)} · The Rubber Duck™"></div></section><p class="after"><a href="../../newsroom.html">&lsaquo; Back to THE SIGNAL</a></p></article>
</div></main>
{FOOT}
</body>
</html>
'''


def breaking_section(data, now):
    cards = []
    items = [item for item in data["items"] if within_48h(item, now)]
    items.sort(key=item_stamp, reverse=True)
    for item in items:
        href = item["canonical"].replace(SITE + "/", "")
        pub = item_published(item)
        times = f'<time datetime="{pub}">published {e(fmt_et(pub))}</time>'
        upd = item_updated(item)
        if upd:
            times += f' · <time datetime="{upd}">updated {e(fmt_et(upd))}</time>'
        srcs = []
        for c in item["citations"][:4]:
            srcs.append(
                f'<a href="{e(c["url"])}" target="_blank" rel="noopener noreferrer">{e(c["outlet"])}</a>'
            )
        cards.append(
            f'''<article class="sig-break-card">
<p class="sig-break-meta"><span class="sig-break-status">{e(item["status"])}</span> · {times}</p>
<h3><a href="{e(href)}">{e(item["headline"])}</a></h3>
<p>{e(item["summary"])}</p>
<p class="sig-break-src">sources: {" · ".join(srcs)}</p>
<p class="sig-break-go"><a href="{e(href)}">read the report</a></p>
</article>'''
        )
    return f'''{MARK_B}
<section class="sig-breaking" id="breaking" aria-labelledby="breaking-h">
<p class="sig-breaking-k" id="breaking-h">breaking news</p>
<p class="sig-breaking-lead">stories tracked as they break. each item lists what is confirmed, the original sources, and a status label. morning dispatches, built from snapshots between 4:15 and 7:15 AM ET, are one part of THE SIGNAL.</p>
<div class="sig-break-list">
{"".join(cards)}
</div>
</section>
{MARK_E}'''


def update_marks(item):
    if item["slug"] == "cuba-warship-florida-tankers-and-a-decision-weeks-away":
        return UPD_B, UPD_E, "cuba-update"
    slug = item["slug"]
    return f"<!-- update:{slug}:begin -->", f"<!-- update:{slug}:end -->", f"update-{slug}"


def update_html(item):
    cites_html = "\n".join(cite_html(c) for c in item["citations"])
    body = linkify_body(item)
    begin, end, anchor = update_marks(item)
    upd = item_updated(item)
    heading = item.get("update_heading") or item["headline"]
    return f'''{begin}
<aside class="sig-updated" id="{anchor}">
<p class="sig-updated-k">updated · <time datetime="{upd}">{e(fmt_et(upd))}</time></p>
<p>{e(item["updated_note"])}</p>
</aside>
<h2>{e(heading)}</h2>
<p class="sig-status"><b>{e(item["status"])}</b></p>
{body}
<h2>sources for this update</h2>
{cites_html}
{end}'''


def patch_newsroom(data, now):
    path = ROOT / "newsroom.html"
    text = path.read_text(encoding="utf-8")
    text = text.replace("assets/trd/newsroom.css?v=20261227sig8", f"assets/trd/newsroom.css?v={CSS_VER}")
    section = breaking_section(data, now)
    if MARK_B in text:
        text = re.sub(re.escape(MARK_B) + r".*?" + re.escape(MARK_E), section, text, count=1, flags=re.S)
    else:
        text = text.replace("</header>\n<section class=\"sig-latest\"", "</header>\n" + section + "\n<section class=\"sig-latest\"", 1)
    text = text.replace(
        '<p class="sig-desc">a narrative tracker by The Rubber Duck™</p>',
        '<p class="sig-desc">breaking news and a narrative tracker by The Rubber Duck™</p>',
        1,
    )
    extras = []
    for item in data["items"]:
        if item.get("kind") == "new":
            extras.append(
                '{"@type": "NewsArticle", "headline": %s, "url": %s, "datePublished": "%s"}'
                % (
                    json.dumps(item["headline"], ensure_ascii=False).replace("<", "\\u003c"),
                    json.dumps(item["canonical"], ensure_ascii=False).replace("<", "\\u003c"),
                    item_published(item).replace('"', "").replace("<", ""),
                )
            )
    missing = [x for x in extras if json.loads(x)["url"] + '", "datePublished"' not in text and json.loads(x)["url"] not in text.split('"hasPart"', 1)[-1][:2500]]
    # add any new breaking article that is not already in CollectionPage hasPart
    missing = []
    haspart = text.split('"hasPart"', 1)[-1].split('"publisher"', 1)[0]
    for x in extras:
        url = json.loads(x)["url"]
        if url not in haspart:
            missing.append(x)
    if missing:
        text = text.replace(
            '"hasPart": [',
            '"hasPart": [' + ", ".join(missing) + ", ",
            1,
        )
    for item in data["items"]:
        if item.get("kind") != "new":
            continue
        text = re.sub(
            r'("url": "%s", "datePublished": ")[^"]+(")' % re.escape(item["canonical"]),
            r"\g<1>" + item_published(item) + r"\2",
            text,
            count=1,
        )
    # past dispatches cards
    cards = []
    for item in data["items"]:
        if item.get("kind") != "new":
            continue
        slug = item["slug"]
        cards.append(
            f'<a class="np" href="newsroom/{slug}/" aria-label="{e(item["headline"])}, {parse_iso(item_published(item)).strftime("%B")} {parse_iso(item_published(item)).day}, {parse_iso(item_published(item)).year}">'
            f'<p class="np-mast" aria-hidden="true">THE SIGNAL</p><p class="np-tag" aria-hidden="true">Breaking</p>'
            f'<p class="np-strip" aria-hidden="true"><span>Breaking</span><span>{parse_iso(item_published(item)).strftime("%b").upper()} {parse_iso(item_published(item)).day}, {parse_iso(item_published(item)).year}</span><span>Free</span></p>'
            f'<h3 class="np-hl"><span class="asis">{e(item["headline"])}</span></h3>'
            f'<div class="np-body" aria-hidden="true"><div class="np-photo"><img src="newsroom/{slug}/hero.png?v={"brk4" if slug == "cuba-drones-90-miles-from-florida" else HERO_VER}" width="1600" height="900" alt="" loading="lazy" decoding="async"></div>'
            f'<div class="np-x">{e(item["summary"])}</div></div>'
            f'<p class="np-foot" aria-hidden="true"><span class="k">Article</span><span>{word_count(item)} words</span></p></a>'
        )
    grid = text.split('id="articles"', 1)[-1]
    fresh = []
    for item, card in zip([i for i in data["items"] if i.get("kind") == "new"], cards):
        if f'href="newsroom/{item["slug"]}/"' not in grid.split('id="commentary"', 1)[0]:
            fresh.append(card)
    if fresh:
        text = text.replace('<div class="nr-grid g-art">', '<div class="nr-grid g-art">' + "".join(fresh), 1)
    path.write_text(text, encoding="utf-8")


def patch_update(item):
    path = ROOT / "newsroom" / item["slug"] / "index.html"
    text = path.read_text(encoding="utf-8")
    text = text.replace("newsroom.css?v=20261227sig8", f"newsroom.css?v={CSS_VER}")
    pub = item_published(item)
    upd = item_updated(item)
    if not upd:
        raise SystemExit(f"update {item['slug']} needs an updated time")
    text = re.sub(
        r'<p class="strip"><span>Article</span><span>.*?</span>',
        f'<p class="strip"><span>Article</span><span><time datetime="{pub}">published {fmt_et(pub)}</time> · <time datetime="{upd}">updated {fmt_et(upd)}</time></span>',
        text,
        count=1,
    )
    text = re.sub(
        r'<meta property="article:modified_time" content="[^"]+">',
        f'<meta property="article:modified_time" content="{upd}">',
        text,
        count=1,
    )
    text = re.sub(r'"dateModified":"[^"]+"', f'"dateModified":"{upd}"', text, count=1)
    extra = [citation_schema(c) for c in item["citations"]]
    if item["slug"] == "cuba-warship-florida-tankers-and-a-decision-weeks-away":
        extra.append({"@type": "NewsArticle", "name": "a U.S. warship off Cuba led one front page all morning. most others did not lead with it", "url": item["canonical"]})
        extra.append({"@type": "CreativeWork", "name": "Local 10 report on FAA flow constrained areas", "url": LOCAL10})
        extra.append({"@type": "NewsArticle", "name": "NBC News report on Trump and Cuba military action", "url": NBC_CUBA})
    m = re.search(r'"citation":\[(.*?)\]', text)
    marker = item["citations"][0]["url"] if item.get("citations") else ""
    if m and marker and marker not in m.group(1):
        old = m.group(0)
        insert = json.dumps(extra, ensure_ascii=False, separators=(",", ":"))[1:-1]
        text = text.replace(old, '"citation":[' + m.group(1) + "," + insert + "]", 1)
    begin, end, _anchor = update_marks(item)
    block = update_html(item)
    if begin in text:
        text = re.sub(re.escape(begin) + r".*?" + re.escape(end), block, text, count=1, flags=re.S)
    else:
        text = text.replace(
            '<p class="ds-dek">',
            block + '\n<p class="ds-dek">',
            1,
        )
    path.write_text(text, encoding="utf-8")


def bump_css():
    for p in list(ROOT.glob("**/newsroom.css?v=*")):
        pass
    for p in ROOT.rglob("*.html"):
        t = p.read_text(encoding="utf-8")
        n = t.replace("newsroom.css?v=20261227sig8", f"newsroom.css?v={CSS_VER}")
        n = n.replace("newsroom.css?v=20261227brk1", f"newsroom.css?v={CSS_VER}")
        if n != t:
            p.write_text(n, encoding="utf-8")


def add_visible_times():
    """Add a machine-readable published time on articles that only show a date.
    Keep the existing metadata date. Do not invent a clock time."""
    for f in (ROOT / "newsroom").glob("*/index.html"):
        text = f.read_text(encoding="utf-8")
        if "<time datetime=" in text:
            continue
        m = re.search(r'article:published_time" content="([^"]+)"', text)
        if not m:
            continue
        iso = m.group(1)
        # replace the date-only strip cell
        text2 = re.sub(
            r'(<p class="strip"><span>[^<]+</span><span>)([^<]+)(</span>)',
            rf'\1<time datetime="{iso}">\2</time>\3',
            text,
            count=1,
        )
        if text2 != text:
            f.write_text(text2, encoding="utf-8")


def patch_sitemaps(data):
    pages = (ROOT / "sitemaps" / "pages.xml").read_text(encoding="utf-8")
    for item in data["items"]:
        if item.get("kind") != "new":
            continue
        loc = item["canonical"]
        if loc in pages:
            continue
        day = parse_iso(item_stamp(item)).date().isoformat()
        entry = (
            f'  <url><loc>{loc}</loc><lastmod>{day}</lastmod>'
            f'<image:image><image:loc>{SITE}/newsroom/{item["slug"]}/hero.png?v={"brk4" if item.get('slug') == "cuba-drones-90-miles-from-florida" else HERO_VER}</image:loc></image:image></url>\n'
        )
        pages = pages.replace("</urlset>", entry + "</urlset>", 1)
    (ROOT / "sitemaps" / "pages.xml").write_text(pages, encoding="utf-8")

    allu = (ROOT / "sitemaps" / "all-urls.txt").read_text(encoding="utf-8")
    lines = allu.splitlines()
    for item in data["items"]:
        if item.get("kind") != "new":
            continue
        if item["canonical"] not in lines:
            # insert after newsroom.html block's last newsroom url
            idx = max(i for i, ln in enumerate(lines) if ln.startswith(SITE + "/newsroom/"))
            lines.insert(idx + 1, item["canonical"])
    (ROOT / "sitemaps" / "all-urls.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")


def llms_date(item):
    d = parse_iso(item_stamp(item))
    return f"{d.strftime('%b')} {d.day}, {d.year}"


def patch_llms(data):
    for fname, newsroom_anchor in (
        ("llms.txt", "- [THE SIGNAL](https://therubberduck.net/newsroom.html)"),
        ("llms-full.txt", "- https://therubberduck.net/newsroom.html —"),
    ):
        path = ROOT / fname
        text = path.read_text(encoding="utf-8")
        if "updated Sunday afternoon" not in text:
            text = text.replace(
                "which reports are still unconfirmed.",
                "which reports are still unconfirmed. updated Sunday afternoon: President Trump said the U.S. has a chance to \"free Cuba\"; CARICOM offered to mediate; no U.S. official has announced a decision on military action.",
                1,
            )
        lines = text.splitlines()
        # Drop existing lines for these breaking URLs so a rerun can place them at the top.
        urls = {item["canonical"] for item in data["items"] if item.get("kind") == "new"}
        lines = [ln for ln in lines if not any(url in ln for url in urls)]
        inserts = []
        for item in data["items"]:
            if item.get("kind") != "new":
                continue
            day = llms_date(item)
            if fname == "llms.txt":
                inserts.append(f'- [{item["headline"]}]({item["canonical"]}): THE SIGNAL breaking, {day}: {item["summary"]}')
            else:
                inserts.append(f'- {item["canonical"]} — {item["headline"]}: THE SIGNAL breaking, {day}: {item["summary"]}')
        # Top of the newsroom entries: the first /newsroom/ article line after the newsroom index line.
        idx = next(i for i, ln in enumerate(lines) if ln.startswith(newsroom_anchor))
        insert_at = idx + 1
        while insert_at < len(lines) and "/newsroom/" not in lines[insert_at]:
            insert_at += 1
        lines[insert_at:insert_at] = inserts
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def run_feeds(now):
    cmd = [sys.executable, str(ROOT / "tools" / "newsroom-feeds.py"), "--now", now]
    subprocess.check_call(cmd, cwd=ROOT)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--now")
    args = ap.parse_args()
    data = load()
    now = args.now or now_et()
    bump_css()
    add_visible_times()
    for item in data["items"]:
        if "article_published" not in item:
            raise SystemExit(f"{item.get('slug')} is missing article_published")
        if item.get("kind") == "new":
            dest = ROOT / "newsroom" / item["slug"]
            dest.mkdir(parents=True, exist_ok=True)
            # Editor-managed articles keep the HTML written by tools/newsroom-editor.py.
            if (dest / "article.json").exists():
                continue
            pub = item_published(item)
            render_hero(item, dest, pub)
            (dest / "index.html").write_text(article_page(item, pub), encoding="utf-8")
        elif item.get("kind") == "update":
            patch_update(item)
    patch_newsroom(data, now)
    patch_sitemaps(data)
    patch_llms(data)
    run_feeds(now)
    print("breaking news built; window now", now)


if __name__ == "__main__":
    main()
