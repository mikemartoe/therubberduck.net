#!/usr/bin/env python3
"""THE SIGNAL article editor: extract, render, publish, unpublish.

The live article template is the one in tools/newsroom-breaking.py
(article_page). This script fills that same chrome from a block document
so the editor preview and the published page stay the same design.

  python3 tools/newsroom-editor.py extract cuba-drones-90-miles-from-florida
  python3 tools/newsroom-editor.py render path/to/article.json --out /tmp/preview.html
  python3 tools/newsroom-editor.py publish path/to/article.json
  python3 tools/newsroom-editor.py unpublish test-slug
  python3 tools/newsroom-editor.py listings

Draft JSON is documented in signal-desk/README.md.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import html as htmlmod
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
ROOT = Path(os.environ["SIGNAL_SITE_ROOT"]).resolve() if os.environ.get("SIGNAL_SITE_ROOT") else HERE.parent
SITE = "https://therubberduck.net"
ET = ZoneInfo("America/New_York")
STATUSES = ("reported claim", "what was said", "what changed", "verified", "watch", "what the records show")
ALLOWED_TAGS = {"p", "br", "strong", "b", "em", "i", "a", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td"}
VOID_TAGS = {"br"}
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
SAFE_MEDIA_RE = re.compile(r"^(?:cite/)?[A-Za-z0-9._-]+$")


def safe_slug(slug):
    s = str(slug or "").strip()
    if not SLUG_RE.match(s) or len(s) > 80:
        raise SystemExit("bad slug")
    return s


def inside(base: Path, candidate: Path) -> bool:
    try:
        candidate.resolve().relative_to(base.resolve())
        return True
    except (ValueError, OSError):
        return False


ALLOWED_EMBED_HOSTS = {
    "x.com",
    "twitter.com",
    "truthsocial.com",
    "youtube.com",
    "youtu.be",
    "youtube-nocookie.com",
    "rumble.com",
    "archive.org",
}


def safe_https_url(url):
    u = str(url or "").strip()
    if not re.match(r"^https://", u, re.I):
        return ""
    if re.search(r"[\s\"'<>]", u):
        return ""
    return u


def allowed_embed_url(url):
    u = safe_https_url(url)
    if not u:
        return ""
    host = re.sub(r"^www\.", "", re.sub(r"^https://", "", u, flags=re.I).split("/", 1)[0].lower())
    if host not in ALLOWED_EMBED_HOSTS:
        return ""
    if host == "archive.org" and "/embed/" not in u:
        return ""
    return u


def load_breaking():
    breaking = HERE / "newsroom-breaking.py"
    if not breaking.exists():
        breaking = ROOT / "tools" / "newsroom-breaking.py"
    spec = importlib.util.spec_from_file_location(
        "newsroom_breaking", breaking
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


BRK = load_breaking()


def now_et():
    return dt.datetime.now(ET).replace(microsecond=0).isoformat()


def decode_entities(value):
    prev = str(value or "")
    for _ in range(8):
        nxt = htmlmod.unescape(prev)
        if nxt == prev:
            return prev
        prev = nxt
    return prev


def e(s):
    return htmlmod.escape(decode_entities(s or ""), quote=True)


def slugify(text):
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")
    return s[:80] or "article"


class Sanitizer(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out = []
        self.stack = []

    def handle_starttag(self, tag, attrs):
        tag = tag.lower()
        if tag not in ALLOWED_TAGS:
            return
        if tag == "a":
            href = ""
            for k, v in attrs:
                if k.lower() == "href":
                    href = v or ""
            if not re.match(r"^(https://|/|#)", href, re.I):
                return
            self.out.append(
                f'<a href="{e(href)}" target="_blank" rel="noopener noreferrer">'
            )
            self.stack.append("a")
            return
        if tag in VOID_TAGS:
            self.out.append(f"<{tag}>")
            return
        self.out.append(f"<{tag}>")
        self.stack.append(tag)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag in VOID_TAGS or tag not in ALLOWED_TAGS:
            return
        if tag in self.stack:
            while self.stack:
                open_tag = self.stack.pop()
                self.out.append(f"</{open_tag}>")
                if open_tag == tag:
                    break

    def handle_data(self, data):
        self.out.append(e(data))

    def close(self):
        super().close()
        while self.stack:
            self.out.append(f"</{self.stack.pop()}>")
        return "".join(self.out)


def sanitize_html(raw):
    if raw is None:
        return ""
    text = str(raw)
    if "<" not in text:
        return e(decode_entities(text))
    p = Sanitizer()
    p.feed(text)
    return p.close()


def plain_text(raw):
    return re.sub(r"\s+", " ", htmlmod.unescape(re.sub(r"<[^>]+>", " ", raw or ""))).strip()


def word_count_doc(doc):
    bits = [doc.get("headline") or "", doc.get("dek") or ""]
    for block in doc.get("blocks") or []:
        bits.append(plain_text(block.get("html") or block.get("text") or ""))
        bits.append(block.get("caption") or "")
        for item in block.get("items") or []:
            bits.append(plain_text(item if isinstance(item, str) else item.get("html") or ""))
    return sum(len(b.split()) for b in bits if b)


def hero_ver(doc):
    ver = str(doc.get("hero_v") or "ed1")
    return ver if re.fullmatch(r"[A-Za-z0-9._-]{1,24}", ver) else "ed1"


def safe_stamp(value, fallback=""):
    text = str(value or "")
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?", text):
        return text
    return fallback


def hero_alt(doc, iso):
    custom = ((doc.get("hero") or {}).get("alt") or "").strip()
    if custom:
        return custom
    return f"THE SIGNAL breaking: {doc['headline']}. {BRK.fmt_et_short(iso)}."


def safe_media_src(shot):
    raw = str(shot or "").replace("\\", "/")
    if re.fullmatch(r"/api/media/[0-9a-fA-F-]{36}", raw):
        return raw
    if re.fullmatch(r"(?:cite/)?[A-Za-z0-9._-]+", raw):
        return raw
    return ""


def safe_dim(value, fallback):
    try:
        n = int(value)
    except (TypeError, ValueError):
        return fallback
    return n if 1 <= n <= 8000 else fallback


def media_src(block, preview=False):
    src = block.get("src") or ""
    if preview and block.get("preview_src"):
        return safe_media_src(block["preview_src"]) or safe_media_src(src)
    return safe_media_src(src)


def figure_html(block, preview=False):
    src = media_src(block, preview)
    alt = block.get("alt") or ""
    caption = block.get("caption") or ""
    credit = block.get("credit") or ""
    cap = block.get("caption_html") or caption
    if credit:
        cap = (cap + " " if cap else "") + credit
    w = block.get("width") or ""
    h = block.get("height") or ""
    size = ""
    if w and h:
        size = f' width="{int(w)}" height="{int(h)}"'
    href = safe_https_url(block.get("href") or "")
    img = f'<img src="{e(src)}" alt="{e(alt)}"{size} loading="lazy" decoding="async">'
    if href:
        img = f'<a href="{e(href)}" target="_blank" rel="noopener noreferrer">{img}</a>'
    klass = block.get("class") or "ds-fig"
    cap_html = f"<figcaption>{sanitize_html(cap)}</figcaption>" if cap else ""
    return f'<figure class="{e(klass)}">{img}{cap_html}</figure>'


def video_html(block, preview=False):
    src = media_src(block, preview)
    caption = block.get("caption") or ""
    credit = block.get("credit") or ""
    cap = caption + ((" " + credit) if credit else "")
    poster = block.get("poster") or ""
    poster_attr = f' poster="{e(poster)}"' if poster else ""
    cap_html = f"<figcaption>{sanitize_html(cap)}</figcaption>" if cap else ""
    return (
        f'<figure class="ds-fig"><video controls playsinline preload="metadata"{poster_attr}>'
        f'<source src="{e(src)}"></video>{cap_html}</figure>'
    )


def embed_html(block):
    url = allowed_embed_url(block.get("url") or "")
    caption = block.get("caption") or ""
    provider = (block.get("provider") or detect_provider(url) or "").lower()
    if not url:
        return ""
    cap = caption or url
    cap_html = (
        f'<figcaption>{e(cap)}. <a href="{e(url)}" target="_blank" rel="noopener noreferrer">{e(url)}</a></figcaption>'
        if url
        else ""
    )
    if provider in ("x", "twitter") and url:
        label = caption or "post on X"
        return (
            f'<figure class="ds-fig sig-embed"><blockquote class="twitter-tweet" data-dnt="true" data-theme="dark">'
            f'<a href="{e(url)}">{e(label)}</a></blockquote>{cap_html}</figure>'
        )
    yt = youtube_id(url)
    if provider == "youtube" or yt:
        src = f"https://www.youtube-nocookie.com/embed/{yt}" if yt else url
        return (
            f'<figure class="ds-fig sig-embed"><iframe src="{e(src)}" title="{e(caption or "YouTube video")}" '
            f'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" '
            f'allowfullscreen loading="lazy" style="width:100%;aspect-ratio:16/9;border:1px solid rgba(208,175,108,.55)"></iframe>'
            f"{cap_html}</figure>"
        )
    if provider == "archive" and "/embed/" in url:
        return (
            f'<figure class="ds-fig sig-embed"><iframe src="{e(url)}" title="{e(caption or "Internet Archive video")}" '
            f'allowfullscreen loading="lazy" style="width:100%;aspect-ratio:16/9;border:1px solid rgba(208,175,108,.55)"></iframe>'
            f"{cap_html}</figure>"
        )
    rumble = rumble_embed(url)
    if provider == "rumble" or rumble:
        src = rumble or url
        return (
            f'<figure class="ds-fig sig-embed"><iframe src="{e(src)}" title="{e(caption or "Rumble video")}" '
            f'allowfullscreen loading="lazy" style="width:100%;aspect-ratio:16/9;border:1px solid rgba(208,175,108,.55)"></iframe>'
            f"{cap_html}</figure>"
        )
    # Truth Social and unknown links: captioned source card, same gold-border figure.
    return (
        f'<figure class="ds-fig sig-embed"><blockquote cite="{e(url)}">'
        f'<a href="{e(url)}" target="_blank" rel="noopener noreferrer">{e(caption or url)}</a>'
        f"</blockquote>{cap_html}</figure>"
    )


def detect_provider(url):
    u = (url or "").lower()
    if "x.com/" in u or "twitter.com/" in u:
        return "x"
    if "truthsocial.com/" in u:
        return "truth"
    if "youtube.com/" in u or "youtu.be/" in u:
        return "youtube"
    if "rumble.com/" in u:
        return "rumble"
    if "archive.org/" in u:
        return "archive"
    return ""


def youtube_id(url):
    m = re.search(r"(?:v=|youtu\.be/|embed/|shorts/)([A-Za-z0-9_-]{6,})", url or "")
    return m.group(1) if m else ""


def rumble_embed(url):
    m = re.search(r"rumble\.com/embed/([A-Za-z0-9]+)", url or "")
    if m:
        return f"https://rumble.com/embed/{m.group(1)}/"
    return ""


def citation_block_html(cite):
    url = safe_https_url(cite.get("url") or "")
    excerpt = cite.get("excerpt") or cite.get("text") or ""
    shot = cite.get("screenshot") or cite.get("src") or ""
    bits = []
    if excerpt:
        bits.append(f'<blockquote cite="{e(url)}">{e(excerpt)}</blockquote>')
    if shot:
        src = safe_media_src(shot)
        if src and "/" not in src and not src.startswith("/api/"):
            src = "cite/" + src
        if not src:
            shot = ""
    if shot:
        w, h = cite.get("screenshot_size") or [cite.get("width") or 1200, cite.get("height") or 1500]
        alt = cite.get("alt") or ""
        cap_bits = []
        outlet = cite.get("outlet") or ""
        title = cite.get("title") or ""
        published = cite.get("published") or ""
        if outlet or title or published:
            cap_bits.append(f"{e(outlet)}: {e(title)}, {e(published)}.".replace(": ,", ":").strip())
        if cite.get("archive_copy"):
            cap_bits.append("the image is an archive copy.")
        if url:
            cap_bits.append(
                f'<a href="{e(url)}" target="_blank" rel="noopener noreferrer">{e(url)}</a>'
            )
        img = (
            f'<img src="{e(src)}" width="{safe_dim(w, 1200)}" height="{safe_dim(h, 1500)}" alt="{e(alt)}" loading="lazy" decoding="async">'
        )
        if url:
            img = f'<a href="{e(url)}" target="_blank" rel="noopener noreferrer">{img}</a>'
        bits.append(f'<figure class="ds-fig">{img}<figcaption>{" ".join(cap_bits)}</figcaption></figure>')
    elif url:
        bits.append(
            f'<p><a href="{e(url)}" target="_blank" rel="noopener noreferrer">{e(cite.get("title") or url)}</a></p>'
        )
    return "\n".join(bits)


def block_html(block, preview=False):
    kind = (block.get("type") or "p").lower()
    if kind in ("p", "paragraph"):
        html = sanitize_html(block.get("html") or block.get("text") or "")
        if html.lstrip().startswith("<table"):
            return f'<div class="ds-table-wrap">{html}</div>'
        return f"<p>{html}</p>"
    if kind in ("h2", "heading"):
        return f"<h2>{sanitize_html(block.get('html') or block.get('text') or '')}</h2>"
    if kind in ("h3",):
        return f"<h3>{sanitize_html(block.get('html') or block.get('text') or '')}</h3>"
    if kind in ("quote", "blockquote"):
        cite = block.get("cite") or ""
        cite_attr = f' cite="{e(cite)}"' if cite else ""
        return f"<blockquote{cite_attr}>{sanitize_html(block.get('html') or block.get('text') or '')}</blockquote>"
    if kind == "table":
        return f'<div class="ds-table-wrap">{sanitize_html(block.get("html") or "")}</div>'
    if kind in ("ul", "ol", "list"):
        tag = "ol" if block.get("ordered") or kind == "ol" else "ul"
        items = []
        for item in block.get("items") or []:
            html = item if isinstance(item, str) else (item.get("html") or item.get("text") or "")
            items.append(f"<li>{sanitize_html(html)}</li>")
        return f"<{tag}>{''.join(items)}</{tag}>"
    if kind in ("image", "figure", "map"):
        if kind == "map":
            block = dict(block)
            block["class"] = block.get("class") or "sig-map"
        return figure_html(block, preview)
    if kind == "video":
        return video_html(block, preview)
    if kind == "embed":
        return embed_html(block)
    if kind in ("citation", "source"):
        if block.get("src") or block.get("screenshot"):
            fig = dict(block)
            fig["src"] = block.get("src") or (
                block["screenshot"] if "/" in str(block.get("screenshot")) else "cite/" + Path(block["screenshot"]).name
            )
            fig["class"] = block.get("class") or "ds-fig"
            return figure_html(fig, preview)
        return citation_block_html(block)
    if kind == "html":
        return sanitize_html(block.get("html") or "")
    return f"<p>{sanitize_html(block.get('html') or block.get('text') or '')}</p>"


SUPPORT_LINE = "Supporting the site keeps it free."
OLD_SUPPORT_LINES = {
    "support the mission.",
    "support my mission.",
    "support the duck",
    "support the duck.",
}


def is_support_line(html):
    text = plain_text(html).strip()
    return text == SUPPORT_LINE or text.lower() in OLD_SUPPORT_LINES


def story_html(doc, preview=False):
    parts = []
    for block in doc.get("blocks") or []:
        parts.append(block_html(block, preview))
    while parts and is_support_line(parts[-1]):
        parts.pop()
    citations = doc.get("citations") or []
    has_source_heading = any(
        (b.get("type") in ("h2", "heading") and plain_text(b.get("html") or b.get("text") or "").lower() == "sources")
        for b in (doc.get("blocks") or [])
    )
    cite_blocks = [b for b in (doc.get("blocks") or []) if b.get("type") in ("citation", "source")]
    if citations and not cite_blocks and not has_source_heading:
        parts.append("<h2>sources</h2>")
        for cite in citations:
            parts.append(citation_block_html(cite))
    parts.append(
        '<p>keep your eyes open, check the receipts and the timestamps before you accept a headline, and browse the full archive in the <a href="https://therubberduck.net/newsroom.html">THE SIGNAL newsroom</a>.</p>'
    )
    parts.append(f"<p>{SUPPORT_LINE}</p>")
    return "\n".join(parts)


def citations_for_schema(doc):
    cites = list(doc.get("citations") or [])
    for block in doc.get("blocks") or []:
        if block.get("type") in ("citation", "source") and block.get("url"):
            cites.append(block)
    out = []
    seen = set()
    for cite in cites:
        url = cite.get("url") or ""
        if url in seen:
            continue
        seen.add(url)
        if cite.get("outlet") and cite.get("title"):
            out.append(BRK.citation_schema(cite))
        elif url:
            out.append({"@type": "CreativeWork", "name": cite.get("title") or url, "url": url})
    return out


def render_article(doc, preview=False, asset_prefix="../../"):
    slug = doc["slug"]
    url = f"{SITE}/newsroom/{slug}/"
    headline = doc.get("headline") or ""
    summary = doc.get("dek") or doc.get("summary") or ""
    status = doc.get("status") or "reported claim"
    iso = safe_stamp(doc.get("article_published"), now_et())
    modified = safe_stamp(doc.get("updated"), iso)
    wc = word_count_doc(doc)
    ver = hero_ver(doc)
    img = f"{SITE}/newsroom/{slug}/hero.png?v={ver}"
    alt = hero_alt(doc, iso)
    cites = citations_for_schema(doc)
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
    robots = "noindex,nofollow,noarchive" if preview else "index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1"
    hero_src = (doc.get("hero") or {}).get("preview_src") if preview else f"hero.png?v={ver}"
    if preview:
        hero_src = safe_media_src(hero_src) or safe_media_src((doc.get("hero") or {}).get("src") or "")
    elif not hero_src:
        hero_src = f"hero.png?v={ver}"
    hero_cap = (doc.get("hero") or {}).get("caption") or f"THE SIGNAL · {BRK.fmt_et_short(iso)}. graphic: The Rubber Duck newsroom."
    extra_scripts = ""
    if any((b.get("type") == "embed" and (b.get("provider") or detect_provider(b.get("url") or "")) in ("x", "twitter")) for b in (doc.get("blocks") or [])):
        extra_scripts = '\n<script async src="https://platform.twitter.com/widgets.js" charset="utf-8"></script>'
    head_assets = BRK.HEAD_ASSETS
    nav = BRK.NAV
    foot = BRK.FOOT
    if preview:
        head_assets = head_assets.replace("../../", asset_prefix)
        nav = nav.replace("../../", asset_prefix)
        foot = foot.replace("../../", asset_prefix)
    page = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(headline)} | THE SIGNAL | The Rubber Duck™</title>
<meta name="description" content="{e(summary)}">
<meta name="robots" content="{robots}">
<link rel="canonical" href="{e(url)}">
<link rel="alternate" type="application/rss+xml" title="THE SIGNAL" href="{SITE}/newsroom/feed.xml">
<meta name="author" content="The Rubber Duck">
<meta property="og:type" content="article">
<meta property="og:site_name" content="The Rubber Duck™">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="{e(headline)}">
<meta property="og:description" content="{e(summary)}">
<meta property="og:url" content="{e(url)}">
<meta property="og:image" content="{e(img)}">
<meta property="og:image:width" content="1600"><meta property="og:image:height" content="900"><meta property="og:image:alt" content="{e(alt)}">
<meta property="article:published_time" content="{e(iso)}">
<meta property="article:modified_time" content="{e(modified)}">
<meta property="article:section" content="news">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@TheRubberDuck79">
<meta name="twitter:creator" content="@TheRubberDuck79">
<meta name="twitter:title" content="{e(headline)}">
<meta name="twitter:description" content="{e(summary)}">
<meta name="twitter:image" content="{e(img)}">
<meta name="twitter:image:alt" content="{e(alt)}">
<meta name="theme-color" content="#0C1020">
{head_assets}
<style>.sheet h1.asis{{font-size:46px;line-height:1.06;margin:14px 0 12px}}@media(max-width:700px){{.sheet h1.asis{{font-size:30px;margin:12px 0 10px}}}}.story figure.ds-hero img,.story figure.ds-fig img{{width:100%;height:auto;display:block;border:1px solid rgba(208,175,108,.55)}}.story a{{color:#8FB8FF;text-decoration:underline}}</style>
<script type="application/ld+json">{json.dumps(graph, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")}</script>
</head>
<body>
{nav}
<main class="nr-room"><div class="nr-bg" aria-hidden="true"></div><div class="nr-wrap">
<nav class="crumbs" aria-label="Breadcrumb"><a href="{asset_prefix}">Home</a><span aria-hidden="true">&rsaquo;</span><a href="{asset_prefix}newsroom.html">THE SIGNAL</a><span aria-hidden="true">&rsaquo;</span><a href="{asset_prefix}newsroom.html#breaking">Breaking</a></nav>
<article class="sheet"><p class="sheet-compact"><a href="{asset_prefix}newsroom.html">THE SIGNAL · breaking · {e(BRK.fmt_et_short(iso))} · {wc} words</a></p><p class="ear"><span>Breaking</span><span>{e(status)}</span></p><p class="mast"><a href="{asset_prefix}newsroom.html">THE SIGNAL</a></p><p class="strip"><span>Article</span><span><time datetime="{e(iso)}">published {e(BRK.fmt_et(iso))}</time></span><span>{wc} words</span></p><h1 class="asis">{e(headline)}</h1><p class="byline">By The Rubber Duck™ &middot; <a href="https://x.com/TheRubberDuck79">@TheRubberDuck79</a></p>{BRK.READ_KEY}
<div class="story nodrop"><figure class="ds-hero"><img src="{e(hero_src)}" width="1600" height="900" alt="{e(alt)}" decoding="async"><figcaption>{e(hero_cap)}</figcaption></figure>
<p class="ds-dek">{e(summary)}</p>
<p class="sig-status"><b>{e(status)}</b></p>
{story_html(doc, preview)}
</div>
<aside class="ds-support" id="ds-support" aria-label="Supporting the site keeps it free.">
  <img class="ds-support-coin" src="/assets/trd/img/mission-coin-320.webp?v=20261122a" width="56" height="56" alt="" decoding="async">
  <div class="ds-support-copy">
    <p class="ds-support-p">Supporting the site keeps it free.</p>
    <a class="ds-support-go" href="https://buymeacoffee.com/re7l3hzgju" target="_blank" rel="noopener">Supporting the site keeps it free.</a>
  </div>
</aside>
<section class="dx-share" aria-label="Share this piece"><p class="dx-share-h">Share this dispatch <small>Front page · platforms below</small></p><div class="dx-share-row" data-share-id="{e(slug)}" data-share-page="{e(url)}" data-share-card="{e(img)}" data-share-label="Share {e(headline)}" data-share-text="{e(headline)} · The Rubber Duck™"></div></section><p class="after"><a href="{asset_prefix}newsroom.html">&lsaquo; Back to THE SIGNAL</a></p></article>
</div></main>
{foot}{extra_scripts}
</body>
</html>
'''
    return page


class StoryParser(HTMLParser):
    """Turn a published .story nodrop fragment into editor blocks."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.blocks = []
        self.hero = {}
        self.dek = ""
        self.status = ""
        self._capture = None
        self._buf = []
        self._attrs = {}
        self._in_story = False
        self._skip_until = None
        self._fig = None
        self._in_caption = False
        self._caption_buf = []
        self._list = None
        self._cite = None

    def handle_starttag(self, tag, attrs):
        ad = {k: v for k, v in attrs}
        if tag == "div" and "story" in (ad.get("class") or "").split():
            self._in_story = True
            return
        if not self._in_story:
            return
        if self._skip_until:
            return
        if tag == "figure":
            self._fig = {"class": ad.get("class") or "ds-fig", "caption": "", "src": "", "alt": ""}
            self._in_caption = False
            self._caption_buf = []
            return
        if self._fig is not None:
            if tag == "figcaption":
                self._in_caption = True
                self._caption_buf = []
                return
            if self._in_caption and tag == "a":
                href = ad.get("href") or ""
                self._caption_buf.append(f'<a href="{htmlmod.escape(href, quote=True)}">')
                return
            if tag == "img":
                self._fig["src"] = ad.get("src") or ""
                self._fig["alt"] = ad.get("alt") or ""
                if ad.get("width"):
                    self._fig["width"] = int(ad["width"])
                if ad.get("height"):
                    self._fig["height"] = int(ad["height"])
            elif tag == "a" and ad.get("href") and not self._fig.get("href"):
                self._fig["href"] = ad.get("href")
            elif tag == "blockquote" and "twitter-tweet" in (ad.get("class") or ""):
                self._fig["embed"] = True
            elif tag == "a" and self._fig.get("embed") and ad.get("href"):
                self._fig["url"] = ad.get("href")
            elif tag == "source" and ad.get("src"):
                self._fig["src"] = ad.get("src")
                self._fig["video"] = True
            elif tag == "video":
                self._fig["video"] = True
            elif tag == "iframe" and ad.get("src"):
                self._fig["embed"] = True
                self._fig["url"] = ad.get("src")
            return
        if tag in ("p", "h2", "h3", "blockquote", "ul", "ol", "table"):
            self._capture = tag
            self._buf = []
            self._attrs = ad
            if tag in ("ul", "ol"):
                self._list = {"type": tag, "items": []}
            return
        if self._capture in ("p", "h2", "h3", "blockquote", "li") or (self._list and tag == "li"):
            if tag == "li":
                self._capture = "li"
                self._buf = []
            elif tag == "a":
                href = ad.get("href") or ""
                self._buf.append(f'<a href="{htmlmod.escape(href, quote=True)}">')
            elif tag in ("strong", "b", "em", "i", "br"):
                self._buf.append(f"<{tag}>" if tag != "br" else "<br>")
            return
        if tag == "aside" and ad.get("id") == "ds-support":
            self._skip_until = "aside"

    def handle_endtag(self, tag):
        if tag == "div" and self._in_story:
            self._in_story = False
            return
        if not self._in_story:
            return
        if self._skip_until:
            if tag == self._skip_until:
                self._skip_until = None
            return
        if self._fig is not None:
            if tag == "a" and self._in_caption:
                self._caption_buf.append("</a>")
                return
            if tag == "figcaption":
                self._in_caption = False
                html = "".join(self._caption_buf).strip()
                self._fig["caption_html"] = html
                self._fig["caption"] = plain_text(html)
                return
            if tag == "figure":
                self._flush_figure()
            return
        if tag in ("strong", "b", "em", "i", "a") and self._capture:
            self._buf.append(f"</{tag}>")
            return
        if tag == "li" and self._list is not None:
            self._list["items"].append("".join(self._buf).strip())
            self._buf = []
            self._capture = self._list["type"]
            return
        if tag in ("ul", "ol") and self._list is not None:
            self.blocks.append(self._list)
            self._list = None
            self._capture = None
            return
        if tag == self._capture:
            html = "".join(self._buf).strip()
            self._flush_text(tag, html)
            self._capture = None
            self._buf = []

    def handle_data(self, data):
        if not self._in_story or self._skip_until:
            return
        if self._fig is not None:
            if self._in_caption:
                self._caption_buf.append(data)
            return
        if self._capture:
            self._buf.append(data)

    def _flush_figure(self):
        fig = self._fig
        self._fig = None
        cap = re.sub(r"\s+", " ", fig.get("caption") or "").strip()
        src = fig.get("src") or ""
        klass = fig.get("class") or ""
        if "ds-hero" in klass:
            self.hero = {
                "src": src.split("?")[0],
                "alt": fig.get("alt") or "",
                "caption": cap,
            }
            m = re.search(r"[?&]v=([^&]+)", src)
            if m:
                self.hero["v"] = m.group(1)
            return
        if fig.get("embed") or "sig-embed" in klass:
            url = fig.get("url") or fig.get("href") or ""
            self.blocks.append({
                "type": "embed",
                "provider": detect_provider(url),
                "url": url,
                "caption": cap,
            })
            return
        if fig.get("video"):
            self.blocks.append({
                "type": "video",
                "src": src,
                "caption": cap,
                "alt": fig.get("alt") or "",
            })
            return
        kind = "map" if "sig-map" in klass else "image"
        block = {
            "type": kind,
            "src": src,
            "alt": fig.get("alt") or "",
            "caption": cap,
            "class": klass,
        }
        if fig.get("href"):
            block["href"] = fig["href"]
        if fig.get("width"):
            block["width"] = fig["width"]
        if fig.get("height"):
            block["height"] = fig["height"]
        if fig.get("caption_html"):
            block["caption_html"] = fig["caption_html"]
        if src.startswith("cite/"):
            block["type"] = "citation"
            block["screenshot"] = src
        self.blocks.append(block)

    def _flush_text(self, tag, html):
        text = plain_text(html)
        if tag == "p" and "ds-dek" in (self._attrs.get("class") or ""):
            self.dek = text
            return
        if tag == "p" and "sig-status" in (self._attrs.get("class") or ""):
            self.status = text
            return
        if text.startswith("keep your eyes open, check the receipts"):
            return
        if text == SUPPORT_LINE or text.lower() in OLD_SUPPORT_LINES:
            return
        if tag == "p":
            self.blocks.append({"type": "p", "html": html})
        elif tag in ("h2", "h3"):
            self.blocks.append({"type": tag, "html": html, "text": text})
        elif tag == "blockquote":
            block = {"type": "quote", "html": html, "text": text}
            if self._attrs.get("cite"):
                block["cite"] = self._attrs["cite"]
            self.blocks.append(block)


def extract_slug(slug):
    slug = safe_slug(slug)
    path = ROOT / "newsroom" / slug / "index.html"
    raw = path.read_text(encoding="utf-8")
    parser = StoryParser()
    parser.feed(raw)
    title = re.search(r"<title>(.*?)</title>", raw, re.S)
    headline = ""
    h1 = re.search(r'<h1 class="asis">(.*?)</h1>', raw, re.S)
    if h1:
        headline = htmlmod.unescape(re.sub(r"<[^>]+>", "", h1.group(1)))
    desc = re.search(r'<meta name="description" content="([^"]*)"', raw)
    published = re.search(r'article:published_time" content="([^"]+)"', raw)
    modified = re.search(r'article:modified_time" content="([^"]+)"', raw)
    status = parser.status or "reported claim"
    ear = re.search(r'<p class="ear"><span>Breaking</span><span>(.*?)</span>', raw)
    if ear:
        status = htmlmod.unescape(ear.group(1))
    dek = parser.dek or (htmlmod.unescape(desc.group(1)) if desc else "")
    citations = []
    brk_path = ROOT / "newsroom" / "breaking.json"
    if brk_path.exists():
        data = json.loads(brk_path.read_text(encoding="utf-8"))
        for item in data.get("items") or []:
            if item.get("slug") == slug:
                citations = item.get("citations") or []
                if not published and item.get("article_published"):
                    published = type("M", (), {"group": lambda self, n: item["article_published"]})()
                break
    hero = parser.hero or {"src": "hero.png"}
    hero_v = hero.pop("v", None) or "ed1"
    doc = {
        "slug": slug,
        "headline": headline,
        "dek": dek,
        "status": status if status in STATUSES else "reported claim",
        "article_published": published.group(1) if published else now_et(),
        "updated": modified.group(1) if modified else "",
        "hero_v": hero_v,
        "hero": hero,
        "blocks": parser.blocks,
        "citations": citations,
        "canonical": f"{SITE}/newsroom/{slug}/",
        "kind": "breaking",
    }
    return doc


def write_hero(doc, dest: Path):
    dest.mkdir(parents=True, exist_ok=True)
    hero = doc.get("hero") or {}
    src = hero.get("src") or ""
    custom = None
    if src and not str(src).startswith("http") and Path(str(src)).name != "hero.png":
        name = Path(str(src).replace("\\", "/")).name
        if re.fullmatch(r"[A-Za-z0-9._-]+", name or ""):
            cand = (dest / name).resolve()
            if inside(dest, cand) and cand.is_file():
                custom = cand
    uploaded = dest / "hero-upload.png"
    if (dest / "hero-custom.png").exists():
        custom = dest / "hero-custom.png"
    if custom and custom.exists() and custom.name != "hero.png":
        from PIL import Image
        im = Image.open(custom).convert("RGB")
        im = im.resize((1600, 900))
        im.save(dest / "hero.png", optimize=True)
        return
    iso = doc.get("article_published") or now_et()
    item = {
        "headline": doc.get("headline") or "",
        "summary": doc.get("dek") or doc.get("summary") or "",
        "status": doc.get("status") or "reported claim",
        "citations": doc.get("citations") or [{"outlet": "THE SIGNAL"}],
    }
    if not item["citations"]:
        item["citations"] = [{"outlet": "THE SIGNAL"}]
    BRK.render_hero(item, dest, iso)


def bump_sw():
    path = ROOT / "sw.js"
    text = path.read_text(encoding="utf-8")
    stamp = dt.datetime.now(ET).strftime("%Y%m%d")
    m = re.search(r"var VERSION = 'trd-shell-([^']+)'", text)
    cur = m.group(1) if m else stamp
    nxt = stamp + "ed"
    if cur.startswith(stamp):
        nxt = cur + "a" if not cur.endswith("a") else cur[:-1] + "b"
        if nxt == cur:
            nxt = stamp + "ed2"
    text2 = re.sub(r"var VERSION = '[^']+'", f"var VERSION = 'trd-shell-{nxt}'", text, count=1)
    path.write_text(text2, encoding="utf-8")
    return nxt


def load_breaking_json():
    path = ROOT / "newsroom" / "breaking.json"
    return json.loads(path.read_text(encoding="utf-8"))


def save_breaking_json(data):
    path = ROOT / "newsroom" / "breaking.json"
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def upsert_breaking_item(doc):
    data = load_breaking_json()
    body = []
    for block in doc.get("blocks") or []:
        if block.get("type") in ("p", "paragraph", "h2", "heading", "quote"):
            body.append(plain_text(block.get("html") or block.get("text") or ""))
    item = {
        "slug": doc["slug"],
        "kind": "new",
        "canonical": f"{SITE}/newsroom/{doc['slug']}/",
        "headline": doc.get("headline") or "",
        "status": doc.get("status") or "reported claim",
        "summary": doc.get("dek") or "",
        "body": body or [doc.get("dek") or doc.get("headline") or ""],
        "citations": doc.get("citations") or [],
        "article_published": safe_stamp(doc.get("article_published"), now_et()),
        "editor": True,
    }
    if doc.get("updated"):
        item["updated"] = doc["updated"]
    items = data.get("items") or []
    found = False
    for i, old in enumerate(items):
        if old.get("slug") == doc["slug"]:
            if old.get("article_published") and not doc.get("republish_keep_time") is False:
                item["article_published"] = old["article_published"]
            items[i] = item
            found = True
            break
    if not found:
        items.insert(0, item)
    data["items"] = items
    save_breaking_json(data)
    return data


def remove_breaking_item(slug):
    data = load_breaking_json()
    data["items"] = [it for it in data.get("items") or [] if it.get("slug") != slug]
    save_breaking_json(data)
    return data


def patch_listings(data, now):
    BRK.patch_newsroom(data, now)
    # Drop cards for unpublished editor articles.
    path = ROOT / "newsroom.html"
    text = path.read_text(encoding="utf-8")
    live = {it["slug"] for it in data.get("items") or [] if it.get("kind") == "new"}
    # Remove grid cards whose article folder is gone.
    def keep_card(m):
        slug = m.group(1)
        folder = ROOT / "newsroom" / slug / "index.html"
        if folder.exists():
            return m.group(0)
        return ""
    text = re.sub(
        r'<a class="np" href="newsroom/([^"]+)/".*?</a>',
        keep_card,
        text,
        flags=re.S,
    )
    path.write_text(text, encoding="utf-8")
    BRK.patch_sitemaps(data)
    pages = (ROOT / "sitemaps" / "pages.xml").read_text(encoding="utf-8")
    lines = []
    for line in pages.splitlines(True):
        m = re.search(r"<loc>https://therubberduck.net/newsroom/([^/<]+)/</loc>", line)
        if m and not (ROOT / "newsroom" / m.group(1) / "index.html").exists():
            continue
        lines.append(line)
    (ROOT / "sitemaps" / "pages.xml").write_text("".join(lines), encoding="utf-8")
    allu = (ROOT / "sitemaps" / "all-urls.txt").read_text(encoding="utf-8")
    kept = []
    for ln in allu.splitlines():
        m = re.search(r"https://therubberduck.net/newsroom/([^/<]+)/$", ln)
        if m and not (ROOT / "newsroom" / m.group(1) / "index.html").exists():
            continue
        kept.append(ln)
    (ROOT / "sitemaps" / "all-urls.txt").write_text("\n".join(kept) + "\n", encoding="utf-8")
    BRK.patch_llms(data)
    for fname in ("llms.txt", "llms-full.txt"):
        p = ROOT / fname
        rows = []
        for ln in p.read_text(encoding="utf-8").splitlines():
            m = re.search(r"https://therubberduck.net/newsroom/([^/\s\)]+)/", ln)
            if m and not (ROOT / "newsroom" / m.group(1) / "index.html").exists():
                continue
            rows.append(ln)
        p.write_text("\n".join(rows) + "\n", encoding="utf-8")
    BRK.run_feeds(now)


def rebuild_search():
    subprocess.check_call([sys.executable, str(ROOT / "tools" / "site-search-build.py")], cwd=ROOT)
    subprocess.check_call([sys.executable, str(ROOT / "tools" / "search-index-pointer.py")], cwd=ROOT)


def copy_media_into_article(doc, dest: Path, media_root: Path | None):
    dest.mkdir(parents=True, exist_ok=True)
    (dest / "cite").mkdir(exist_ok=True)
    media_base = media_root.resolve() if media_root else None

    def place(src, default_dir=""):
        if not src:
            return src
        if str(src).startswith("https://"):
            return safe_https_url(src) or ""
        raw = str(src).replace("\\", "/")
        if raw.startswith("/") or ".." in raw.split("/"):
            return ""
        name = Path(raw).name
        if not name or name in (".", "..") or not re.match(r"^[A-Za-z0-9._-]+$", name):
            return ""
        candidates = []
        if media_base:
            candidates.append(media_base / name)
            candidates.append(media_base / "cite" / name)
        if SAFE_MEDIA_RE.match(raw):
            candidates.append(dest / raw)
        for cand in candidates:
            if not cand.exists() or not cand.is_file():
                continue
            allowed = inside(dest, cand) or (media_base is not None and inside(media_base, cand))
            if not allowed:
                continue
            target_dir = dest / default_dir if default_dir else dest
            target_dir.mkdir(parents=True, exist_ok=True)
            target = target_dir / name
            if not inside(dest, target):
                continue
            if cand.resolve() != target.resolve():
                shutil.copy2(cand, target)
            return f"{default_dir}{name}" if default_dir else name
        return ""

    hero = doc.setdefault("hero", {})
    if hero.get("src"):
        placed = place(hero["src"])
        hero["src"] = placed
        if placed.endswith((".png", ".jpg", ".jpeg", ".webp")) and Path(placed).name != "hero.png":
            src_path = dest / Path(placed).name
            if src_path.exists():
                shutil.copy2(src_path, dest / "hero-custom.png")
    for block in doc.get("blocks") or []:
        if block.get("src"):
            sub = "cite/" if str(block.get("src")).startswith("cite/") or block.get("type") == "citation" else ""
            block["src"] = place(block["src"], sub)
        if block.get("screenshot"):
            block["screenshot"] = place(block["screenshot"], "cite/")
            block["src"] = block["screenshot"]
        if block.get("poster"):
            block["poster"] = place(block["poster"])
    for cite in doc.get("citations") or []:
        shot = cite.get("screenshot") or ""
        if shot:
            cite["screenshot"] = "screenshots/" + Path(place(shot, "cite/")).name
    return doc


def publish(doc, media_root=None, rebuild=True):
    slug = safe_slug(doc.get("slug") or slugify(doc.get("headline") or "article"))
    doc["slug"] = slug
    doc["headline"] = str(doc.get("headline") or "")
    doc["dek"] = str(doc.get("dek") or doc.get("summary") or "")
    doc["article_published"] = safe_stamp(doc.get("article_published"), now_et())
    doc["updated"] = safe_stamp(doc.get("updated"), "")
    doc["hero_v"] = hero_ver(doc)
    for block in doc.get("blocks") or []:
        if block.get("html"):
            block["html"] = sanitize_html(block.get("html"))
        if block.get("caption_html"):
            block["caption_html"] = sanitize_html(block.get("caption_html"))
        if block.get("type") == "embed":
            block["url"] = allowed_embed_url(block.get("url") or "")
        if isinstance(block.get("items"), list):
            block["items"] = [sanitize_html(it if isinstance(it, str) else (it or {}).get("html") or "") for it in block["items"]]
    if not doc.get("headline"):
        raise SystemExit("headline is required")
    dest = (ROOT / "newsroom" / slug).resolve()
    if not inside(ROOT / "newsroom", dest):
        raise SystemExit("bad slug")
    republish = (dest / "index.html").exists()
    if republish:
        doc["updated"] = now_et()
        # bump share image version so X refetches the card
        prev = str(doc.get("hero_v") or "ed1")
        m = re.match(r"^(.*?)(\d+)$", prev)
        doc["hero_v"] = f"{m.group(1)}{int(m.group(2)) + 1}" if m else prev + "2"
    else:
        doc["article_published"] = doc.get("article_published") or now_et()
        doc["hero_v"] = doc.get("hero_v") or "ed1"
        doc["updated"] = ""
    copy_media_into_article(doc, dest, Path(media_root) if media_root else None)
    write_hero(doc, dest)
    html = render_article(doc, preview=False)
    (dest / "index.html").write_text(html, encoding="utf-8")
    public_doc = json.loads(json.dumps(doc))
    public_doc.pop("preview", None)
    (dest / "article.json").write_text(json.dumps(public_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    data = upsert_breaking_item(doc)
    now = now_et()
    if rebuild:
        patch_listings(data, now)
        rebuild_search()
        bump_sw()
    return {"slug": slug, "url": f"{SITE}/newsroom/{slug}/", "republish": republish, "hero_v": doc["hero_v"]}


def unpublish(slug, rebuild=True):
    slug = safe_slug(slug)
    dest = (ROOT / "newsroom" / slug).resolve()
    if not inside(ROOT / "newsroom", dest):
        raise SystemExit("bad slug")
    if dest.exists():
        shutil.rmtree(dest)
    data = remove_breaking_item(slug)
    now = now_et()
    if rebuild:
        # Rebuild breaking section from remaining items without rewriting editor pages.
        BRK.patch_newsroom(data, now)
        patch_listings(data, now)
        rebuild_search()
        bump_sw()
    return {"slug": slug, "unpublished": True}


def skip_editor_pages():
    """Used by newsroom-breaking.py so a rebuild does not overwrite editor HTML."""
    return {p.parent.name for p in (ROOT / "newsroom").glob("*/article.json")}


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    ex = sub.add_parser("extract")
    ex.add_argument("slug")
    ex.add_argument("--out")
    rd = sub.add_parser("render")
    rd.add_argument("json_path")
    rd.add_argument("--out")
    rd.add_argument("--preview", action="store_true")
    pb = sub.add_parser("publish")
    pb.add_argument("json_path")
    pb.add_argument("--media")
    pb.add_argument("--no-rebuild", action="store_true")
    up = sub.add_parser("unpublish")
    up.add_argument("slug")
    up.add_argument("--no-rebuild", action="store_true")
    sub.add_parser("listings")
    args = ap.parse_args()
    if args.cmd == "extract":
        doc = extract_slug(args.slug)
        out = Path(args.out) if args.out else ROOT / "newsroom" / args.slug / "article.json"
        out.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(out)
    elif args.cmd == "render":
        doc = json.loads(Path(args.json_path).read_text(encoding="utf-8"))
        html = render_article(doc, preview=args.preview)
        if args.out:
            Path(args.out).write_text(html, encoding="utf-8")
            print(args.out)
        else:
            sys.stdout.write(html)
    elif args.cmd == "publish":
        doc = json.loads(Path(args.json_path).read_text(encoding="utf-8"))
        print(json.dumps(publish(doc, media_root=args.media, rebuild=not args.no_rebuild)))
    elif args.cmd == "unpublish":
        print(json.dumps(unpublish(args.slug, rebuild=not args.no_rebuild)))
    elif args.cmd == "listings":
        data = load_breaking_json()
        patch_listings(data, now_et())
        rebuild_search()
        print("listings rebuilt")


if __name__ == "__main__":
    main()
