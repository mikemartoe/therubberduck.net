#!/usr/bin/env python3
"""Build /newsletter/index.html, the archive of Duck Sauce.

Duck Sauce is the weekly Sunday recap from The Rubber Duck, published on
Substack at https://therubberduck78.substack.com. It is separate from the daily
THE SIGNAL newsroom (/newsroom.html). Do not describe the newsletter as breaking news.

Data:   newsletter/issues.json   (weekly recap issues only, not the daily Substack posts)
Output: newsletter/index.html

Add a new weekly issue
---------------------
1. Add one object to "issues" in newsletter/issues.json (any position):
     {
       "week": "Dec 21 – 27, 2026",
       "week_start": "2026-12-21",
       "week_end": "2026-12-27",
       "published": "2026-12-27",
       "url": "https://therubberduck78.substack.com/p/<slug>",
       "original_title": "<the Substack title, exactly as posted>",
       "published_as": "Duck Sauce",
       "summary": "<one or two factual sentences drawn from that issue>"
     }
   "published_as" is the name printed on that issue (older issues were published as THE SAUCE).
   Dates are YYYY-MM-DD. "published" is the date in Eastern time.
2. Run:  python3 tools/newsletter-archive-build.py
   Add --check to confirm newsletter/index.html is up to date without writing it.
3. The same run points the "read the latest Duck Sauce newsletter" link in the
   .sig-letter block of newsroom.html at the newest issue in issues.json. A small
   script on newsroom.html also reads /newsletter/issues.json in the browser, so the
   link follows the newest issue even before the next build.

The page header and footer are copied from newsroom.html on every build, so the archive
keeps the site's current chrome. This script does not touch sitemaps, sw.js or locale pages.
"""
import argparse
import datetime as dt
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "newsletter", "issues.json")
OUT = os.path.join(ROOT, "newsletter", "index.html")
CHROME = os.path.join(ROOT, "newsroom.html")

SITE = "https://therubberduck.net"
PAGE = SITE + "/newsletter/"
SUBSTACK = "https://therubberduck78.substack.com/"
SUBSCRIBE = "https://therubberduck78.substack.com/subscribe"
COVER = SITE + "/brand/the-signal/duck-sauce-cover.png"
OG = SITE + "/brand/the-signal/duck-sauce-og.png"  # 1200x630 share image derived from the Duck Sauce cover
TITLE = "Duck Sauce | the weekly Sunday recap from The Rubber Duck™"
DESC = ("Duck Sauce is the weekly Sunday recap from The Rubber Duck: the week's stories, "
        "what's new on the site, merch, the broadcast schedule, and scripture. Every weekly issue, newest first.")
COVER_ALT = ("Duck Sauce newsletter cover: cream letter paper with a sealed envelope, The Rubber Duck avatar in a gold ring in the middle of the envelope, the wordmark DUCK SAUCE NEWSLETTER, and the line a weekly letter from The Rubber Duck.")

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def esc(s):
    return html.escape(s, quote=True)


def nice_date(iso):
    d = dt.date.fromisoformat(iso)
    return f"{d.strftime('%A')}, {MONTHS[d.month - 1]} {d.day}, {d.year}"


def rootify(fragment):
    """Turn newsroom.html's links into ../ links, which resolve to the site root from /newsletter/
    and also work when the branch is viewed through a path-prefixed preview host."""
    def fix(m):
        attr, q, url = m.group(1), m.group(2), m.group(3)
        if url.startswith(("./")):
            url = "../" + url[2:]
        elif url.startswith("#"):
            url = "../" + url
        elif url.startswith("/") and not url.startswith("//"):
            url = ".." + url
        elif not re.match(r"^(?:[a-z]+:|//)", url, re.I):
            url = "../" + url
        return f"{attr}={q}{url}{q}"
    return re.sub(r"\b(href|src|action)=(['\"])([^'\"]*)\2", fix, fragment)


def chrome():
    s = open(CHROME, encoding="utf-8").read()
    b = s.find("<body")
    m = s.find("<main", b)
    k = s.find("</main>")
    e = s.rfind("</body>")
    if min(b, m, k, e) < 0:
        sys.exit("newsroom.html chrome not found")
    header = rootify(s[b:m])
    header = header.replace(' aria-current="page"', "")
    footer = rootify(s[k + len("</main>"):e])
    return header, footer


def load_issues():
    data = json.load(open(DATA, encoding="utf-8"))
    issues = data["issues"]
    seen = set()
    for it in issues:
        for key in ("week", "week_start", "week_end", "published", "url", "summary"):
            if not it.get(key):
                sys.exit(f"issue missing {key}: {it}")
        if not (it["url"].startswith(SUBSTACK + "p/") or it["url"].startswith(SITE + "/newsletter/")):
            sys.exit(f"issue url is not a Substack post or an on-site newsletter page: {it['url']}")
        if it["url"] in seen:
            sys.exit(f"duplicate issue url: {it['url']}")
        seen.add(it["url"])
        dt.date.fromisoformat(it["week_start"]); dt.date.fromisoformat(it["week_end"]); dt.date.fromisoformat(it["published"])
    issues.sort(key=lambda it: it["week_end"], reverse=True)
    return issues


def jsonld(issues):
    series_id = PAGE + "#newsletter"
    items = []
    for n, it in enumerate(issues, 1):
        items.append({
            "@type": "ListItem",
            "position": n,
            "item": {
                "@type": "Article",
                "@id": it["url"],
                "url": it["url"],
                "name": f"Duck Sauce, week of {it['week']}",
                "headline": f"Duck Sauce, week of {it['week']}",
                "alternativeHeadline": it.get("original_title", ""),
                "datePublished": it["published"],
                "description": it["summary"],
                "isPartOf": {"@id": series_id},
                "author": {"@id": SITE + "/#org"},
                "publisher": {"@id": SITE + "/#org"},
                "inLanguage": "en",
            },
        })
        if not items[-1]["item"]["alternativeHeadline"]:
            del items[-1]["item"]["alternativeHeadline"]
    graph = [
        {
            "@type": "Organization",
            "@id": SITE + "/#org",
            "name": "The Rubber Duck",
            "url": SITE + "/",
            "logo": {"@type": "ImageObject", "url": SITE + "/favicon-192.png", "width": 192, "height": 192},
            "sameAs": ["https://x.com/TheRubberDuck79", "https://x.com/TheRubberDuck78"],
        },
        {
            "@type": "WebSite",
            "@id": SITE + "/#website",
            "url": SITE + "/",
            "name": "The Rubber Duck",
            "publisher": {"@id": SITE + "/#org"},
            "inLanguage": "en",
        },
        {
            "@type": "Periodical",
            "@id": series_id,
            "name": "Duck Sauce",
            "alternateName": ["Duck Sauce newsletter", "Duck Sauce, the weekly Sunday recap", "THE SAUCE"],
            "url": SUBSTACK,
            "description": "The weekly Sunday recap from The Rubber Duck, published on Substack.",
            "publisher": {"@id": SITE + "/#org"},
            "inLanguage": "en",
        },
        {
            "@type": "CollectionPage",
            "@id": PAGE + "#page",
            "url": PAGE,
            "name": TITLE,
            "description": DESC,
            "isPartOf": {"@id": SITE + "/#website"},
            "publisher": {"@id": SITE + "/#org"},
            "about": {"@id": series_id},
            "primaryImageOfPage": {"@type": "ImageObject", "url": COVER, "width": 1456, "height": 816},
            "inLanguage": "en",
            "mainEntity": {
                "@type": "ItemList",
                "name": "Duck Sauce issues",
                "itemListOrder": "https://schema.org/ItemListOrderDescending",
                "numberOfItems": len(issues),
                "itemListElement": items,
            },
        },
        {
            "@type": "BreadcrumbList",
            "itemListElement": [
                {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE + "/"},
                {"@type": "ListItem", "position": 2, "name": "THE SIGNAL", "item": SITE + "/newsroom.html"},
                {"@type": "ListItem", "position": 3, "name": "Duck Sauce", "item": PAGE},
            ],
        },
    ]
    return json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")


def issue_href(url):
    """On-site issues stay on this host with a relative href; Substack issues open in a new tab."""
    prefix = SITE + "/newsletter/"
    if url.startswith(prefix):
        return url[len(prefix):], "", ""
    return url, ' target="_blank" rel="noopener"', " on Substack"


def render(issues):
    header, footer = chrome()
    rows = []
    for n, it in enumerate(issues):
        latest = ' <span class="nl-latest">latest issue</span>' if n == 0 else ""
        label = f"Duck Sauce, week of {it['week']}"
        meta = f"published {esc(nice_date(it['published']))}"
        if it.get("published_as") and it["published_as"] != "Duck Sauce":
            meta += f" · published as {esc(it['published_as'])}"
        href, extra, where = issue_href(it["url"])
        rows.append(
            f'<li class="nl-issue">\n'
            f'<img src="../brand/the-signal/duck-sauce-logo-square.png" width="1024" height="1024" alt="" loading="lazy" decoding="async">\n'
            f'<div>\n'
            f'<p class="nl-week">week of {esc(it["week"])}{latest}</p>\n'
            f'<h3><a href="{esc(href)}"{extra}>{esc(label)}</a></h3>\n'
            f'<p class="nl-meta">{meta}</p>\n'
            f'<p class="nl-sum">{esc(it["summary"])}</p>\n'
            f'<a class="nl-read" href="{esc(href)}"{extra}>read the week of {esc(it["week"])} issue{where}</a>\n'
            f'</div>\n</li>'
        )
    count = len(issues)
    count_txt = f"{count} weekly issue{'s' if count != 1 else ''}, newest first."
    latest_url, latest_extra, _latest_where = issue_href(issues[0]["url"] if issues else SUBSTACK)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(TITLE)}</title>
<meta name="description" content="{esc(DESC)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1">
<link rel="canonical" href="{PAGE}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="The Rubber Duck™">
<meta property="og:title" content="{esc(TITLE)}">
<meta property="og:description" content="{esc(DESC)}">
<meta property="og:url" content="{PAGE}">
<meta property="og:image" content="{OG}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="{esc(COVER_ALT)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@TheRubberDuck79">
<meta name="twitter:title" content="{esc(TITLE)}">
<meta name="twitter:description" content="{esc(DESC)}">
<meta name="twitter:image" content="{OG}">
<meta name="twitter:image:alt" content="{esc(COVER_ALT)}">
<meta name="theme-color" content="#0C1020">
<link rel="icon" href="../favicon-duck-white.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="../favicon-duck-white-32.png"><link rel="apple-touch-icon" href="../apple-touch-icon.png">
<link rel="stylesheet" href="../assets/trd/suggest.css" data-trd-keep>
<script src="../assets/trd/suggest.js?v=ctxfix1" data-trd-keep></script>
<link rel="stylesheet" href="../assets/trd/bookbanner.css?v=20261226ng" data-trd-keep>
<script src="../assets/trd/bookbanner.js?v=20261226d" data-trd-keep></script>
<link rel="stylesheet" href="../assets/trd/duckpod.css?v=20261123p" data-trd-keep>
<script src="../assets/trd/duckpod.js?v=20261123p" data-trd-keep></script>
<script src="../assets/trd/track.js?v=20261230sw1" data-trd-keep></script>
<script src="../assets/trd/visit.js?v=20261025s1" data-trd-keep></script>
<script data-goatcounter="https://therubberduck.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>
<script src="../assets/trd/appbar.js?v=20261219qdl"></script>
<link rel="stylesheet" href="../assets/trd/sitenav.css?v=20261226ng">
<link rel="stylesheet" href="newsletter.css?v=20261227ds2">
<script type="application/ld+json">{jsonld(issues)}</script>
<script src="../assets/trd/analytics.js?v=20261221sb" data-trd-keep></script>
</head>
{header}<main class="nl-room" id="main">
<div class="nl-wrap">
<nav class="nl-crumbs" aria-label="Breadcrumb"><a href="../">Home</a> <span aria-hidden="true">&rsaquo;</span> <a href="../newsroom.html">THE SIGNAL</a> <span aria-hidden="true">&rsaquo;</span> <span aria-current="page">Duck Sauce</span></nav>
<article class="nl-paper">
<img class="nl-cover" src="../brand/the-signal/duck-sauce-cover.png" width="1456" height="816" alt="{esc(COVER_ALT)}" decoding="async">
<p class="nl-kicker">the weekly letter · every Sunday</p>
<h1>Duck Sauce<small>the weekly Sunday recap</small></h1>
<span class="nl-rule" aria-hidden="true"></span>
<p class="nl-lede">Duck Sauce is the weekly Sunday recap from The Rubber Duck, sent to subscribers on Substack.</p>
<p class="nl-sub">Each issue gathers the week in review: the week's stories, what's new on therubberduck.net, merch, the broadcast schedule, and scripture. It is separate from THE SIGNAL newsroom, the daily narrative tracker.</p>
<div class="nl-actions">
<a class="nl-btn" href="{SUBSCRIBE}" target="_blank" rel="noopener">subscribe on Substack</a>
<a class="nl-btn alt" href="{esc(latest_url)}"{latest_extra}>read the latest issue</a>
</div>
<img class="nl-divider" src="../brand/the-signal/duck-sauce-divider.png" width="1200" height="48" alt="" aria-hidden="true" loading="lazy" decoding="async">
<section aria-labelledby="nl-issues-h">
<h2 id="nl-issues-h">every weekly issue</h2>
<p class="nl-count">{count_txt} Earlier issues were published as THE SAUCE.</p>
<ol class="nl-list">
{chr(10).join(rows)}
</ol>
</section>
<img class="nl-divider" src="../brand/the-signal/duck-sauce-divider.png" width="1200" height="48" alt="" aria-hidden="true" loading="lazy" decoding="async">
<p class="nl-about">Looking for the daily reporting? Visit <a href="../newsroom.html">THE SIGNAL newsroom</a>, a narrative tracker by The Rubber Duck. To get the weekly recap by email, <a href="{SUBSCRIBE}" target="_blank" rel="noopener">subscribe to Duck Sauce on Substack</a>.</p>
</article>
</div>
</main>
{footer}</body>
</html>
"""


def point_latest_link(newsroom, issues):
    """Point the static "read the latest Duck Sauce newsletter" href in newsroom.html at the newest issue."""
    if not issues:
        return newsroom
    latest = issues[0]["url"]
    pat = re.compile(r'(<a class="sig-letter-go" href=")([^"]*)("[^>]*>read the latest Duck Sauce newsletter</a>)')
    found = pat.findall(newsroom)
    if len(found) != 1:
        sys.exit(f"expected one 'read the latest Duck Sauce newsletter' link in newsroom.html, found {len(found)}")
    return pat.sub(lambda m: m.group(1) + html.escape(latest, quote=True) + m.group(3), newsroom, count=1)


def main():
    ap = argparse.ArgumentParser(description="Build /newsletter/index.html from newsletter/issues.json.")
    ap.add_argument("--check", action="store_true", help="exit 1 if newsletter/index.html is out of date; write nothing")
    args = ap.parse_args()
    issues = load_issues()
    page = render(issues)
    old = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else None
    newsroom_old = open(CHROME, encoding="utf-8").read()
    newsroom_new = point_latest_link(newsroom_old, issues)
    if args.check:
        stale = False
        if old != page:
            print("newsletter/index.html is out of date; run python3 tools/newsletter-archive-build.py")
            stale = True
        if newsroom_new != newsroom_old:
            print("the latest Duck Sauce link in newsroom.html is out of date; run python3 tools/newsletter-archive-build.py")
            stale = True
        if stale:
            sys.exit(1)
        print("newsletter/index.html and the newsroom.html latest link are up to date")
        return
    if newsroom_new != newsroom_old:
        open(CHROME, "w", encoding="utf-8").write(newsroom_new)
        print(f"updated the latest Duck Sauce link in newsroom.html ({issues[0]['url']})")
    if old == page:
        print(f"newsletter/index.html unchanged ({len(issues)} issues)")
        return
    open(OUT, "w", encoding="utf-8").write(page)
    print(f"wrote newsletter/index.html ({len(issues)} issues, latest: {issues[0]['url'] if issues else 'none'})")


if __name__ == "__main__":
    main()
