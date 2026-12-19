#!/usr/bin/env python3
"""Build /phrases/ pages (well-known Q phrases) from data/drops.js. Standalone; touches only phrases/ and sitemaps/phrases.xml."""
import json, re, html, os, datetime
from zoneinfo import ZoneInfo
from urllib.parse import quote
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ET = ZoneInfo("America/New_York")
BASE = "https://therubberduck.net"
TODAY = datetime.date.today().isoformat()
OG = BASE + "/images/brand/room-drops-20261103.jpg?v=20261103"

PHRASES = [
 ("trust-the-plan", "Trust the Plan", "trust the plan", r"trust the plan"),
 ("where-we-go-one-we-go-all", "Where We Go One We Go All (WWG1WGA)", "where we go one we go all", r"where we go one,? we go all|wwg1wga"),
 ("future-proves-past", "Future Proves Past", "future proves past", r"future proves past"),
 ("nothing-can-stop-what-is-coming", "Nothing Can Stop What Is Coming", "nothing can stop what is coming", r"nothing can stop what is coming"),
 ("the-storm", "The Storm", "the storm", r"the storm\b"),
 ("enjoy-the-show", "Enjoy the Show", "enjoy the show", r"enjoy the show"),
 ("dark-to-light", "Dark to Light", "dark to light", r"dark to light"),
 ("disinformation-is-necessary", "Disinformation Is Necessary", "disinformation is necessary", r"disinformation is necessary"),
 ("the-great-awakening", "The Great Awakening", "the great awakening", r"the great awakening|great awakening"),
 ("these-people-are-sick", "These People Are Sick", "these people are sick", r"these people are sick"),
 ("follow-the-money", "Follow the Money", "follow the money", r"follow the money"),
 ("shall-we-play-a-game", "Shall We Play a Game", "shall we play a game", r"shall we play a game"),
]

def load():
    s = open(os.path.join(ROOT, "data/drops.js"), encoding="utf-8").read()
    return json.loads(s[s.index("=") + 1:s.rindex("]") + 1])

def norm(t): return t.replace("\u2019", "'").replace("\u2018", "'")
def dt(ts): return datetime.datetime.fromtimestamp(ts, ET)
def dlong(d): return f"{d:%B} {d.day}, {d.year}"
def e(s): return html.escape(s, quote=True)

def snippet(text, rx):
    t = norm(text)
    m = re.search(rx, t, re.I)
    flat = re.sub(r"\s+", " ", t).strip()
    m = re.search(rx, flat, re.I)
    a, b = m.start(), m.end()
    s0, s1 = max(0, a - 110), min(len(flat), b + 110)
    if s0 > 0:
        sp = flat.find(" ", s0); s0 = sp + 1 if 0 <= sp < a else s0
    if s1 < len(flat):
        sp = flat.rfind(" ", b, s1); s1 = sp if sp > b else s1
    pre = ("\u2026" if s0 > 0 else "") + flat[s0:a]
    post = flat[b:s1] + ("\u2026" if s1 < len(flat) else "")
    return e(pre) + "<b>" + e(flat[a:b]) + "</b>" + e(post)

ORG = {"@type": "Organization", "@id": BASE + "/#org", "name": "The Rubber Duck", "url": BASE + "/",
       "sameAs": ["https://x.com/TheRubberDuck79", "https://x.com/TheRubberDuck78", "https://rumble.com/user/TheRubberDuck78"]}
SITE = {"@type": "WebSite", "@id": BASE + "/#website", "url": BASE + "/", "name": "The Rubber Duck",
        "alternateName": ["TRD", "therubberduck.net"], "publisher": {"@id": BASE + "/#org"}, "inLanguage": "en",
        "potentialAction": {"@type": "SearchAction", "target": {"@type": "EntryPoint", "urlTemplate": BASE + "/ledger.html?q={search_term_string}"}, "query-input": "required name=search_term_string"}}

NAV = '''<header class="top"><div class="wrap"><a class="brand" href="/">THE RUBBER DUCK&trade;</a>
<nav aria-label="Rooms"><a href="/">Home</a><a href="/ledger.html">Q-drop Ledger</a><a href="/videos.html">Video Room</a><a href="/listening-room.html">Listening Room</a><a href="/pdfs.html">SCI[F]</a><a href="/x/">X Archive</a><a href="/memes.html">Meme Dump</a><a href="/album.html">Red Pill Album</a><a class="shop" href="/merch.html">Rubber Duck Gear & Swap Shop</a><a class="book" href="/book/anon-mission/">anon mission</a></nav></div></header>'''

FOOT = '''<footer class="wrap foot">
<p>The Rubber Duck&trade; &middot; <a href="/">therubberduck.net</a> &middot; <a href="https://x.com/TheRubberDuck79" rel="me">@TheRubberDuck79</a> &middot; <a href="https://x.com/TheRubberDuck78" rel="me">@TheRubberDuck78</a> &middot; <a href="https://rumble.com/user/TheRubberDuck78" rel="me">Rumble</a> &middot; <a href="/drops/">Q drops by month</a> &middot; <a href="/phrases/">Q phrases</a> &middot; <a href="/x/archive/">X posts by month</a> &middot; <a href="/library/">PDF library</a> &middot; <a href="/watch/">Videos</a> &middot; <a href="/listen/">Spaces and shows</a> &middot; <a href="/suggest.html">suggestion box</a></p></footer>'''

CSS = '<style>.ph-stats{display:grid;grid-template-columns:max-content 1fr;gap:6px 16px;margin:14px 0 8px;padding:12px 16px;background:var(--panel);border:1px solid var(--line);border-radius:8px}.ph-stats dt{font-weight:800;color:var(--gold)}.ph-stats dd{margin:0;min-width:0}.ph-list{list-style:none;margin:16px 0;padding:0}.ph-list li{padding:12px 0;border-top:1px solid var(--line);overflow-wrap:anywhere}.ph-list .meta{margin:2px 0 4px}.ph-list b{color:var(--gold)}.ph-idx{list-style:none;padding:0}.ph-idx li{padding:10px 0;border-top:1px solid var(--line)}.ph-idx .n{color:var(--muted);font-size:15px}</style>'

def head(title, desc, url, ld):
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#0d0b08">
<meta property="og:type" content="website">
<meta property="og:site_name" content="The Rubber Duck&trade;">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{OG}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@TheRubberDuck79">
<meta name="twitter:title" content="{e(title)}">
<meta name="twitter:description" content="{e(desc)}">
<meta name="twitter:image" content="{OG}">
<link rel="icon" href="/favicon-duck-white.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-duck-white-32.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="/assets/seo/archive.css?v=2c7e4dc25a">
{CSS}
<script src="/assets/trd/appbar.js?v=20261219qdl"></script>
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")}</script>
<script data-goatcounter="https://therubberduck.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>
<script src="/assets/trd/analytics.js?v=20261117b" data-trd-keep></script>
</head>
<body>
{NAV}
<main class="wrap">
'''

def ledger_url(q): return "/ledger.html?q=" + quote('"' + q + '"')

def main():
    drops = load()
    total = len(drops)
    out = []
    for slug, name, q, rx in PHRASES:
        hits = [x for x in drops if re.search(rx, norm(x[5]), re.I)]
        hits.sort(key=lambda x: x[0])
        occ = sum(len(re.findall(rx, norm(x[5]), re.I)) for x in hits)
        first, last = hits[0], hits[-1]
        fd, ld_ = dt(first[1]), dt(last[1])
        years = sorted({dt(x[1]).year for x in hits})
        url = f"{BASE}/phrases/{slug}/"
        title = f"\u201c{name}\u201d in the Q Drops: All {len(hits)} Drops | The Rubber Duck\u2122"
        desc = (f"every q drop that says \u201c{q}\u201d: {len(hits)} of {total:,} drops, first in drop #{first[0]} on {dlong(fd)}, "
                f"last in #{last[0]} on {dlong(ld_)}. full list with dates and links.")
        items = [{"@type": "ListItem", "position": i + 1, "url": f"{BASE}/drops/{x[0]}/", "name": f"Q drop #{x[0]}"} for i, x in enumerate(hits)]
        ld = {"@context": "https://schema.org", "@graph": [ORG, SITE,
              {"@type": "CollectionPage", "@id": url + "#page", "url": url, "name": title, "description": desc,
               "isPartOf": {"@id": BASE + "/#website"}, "publisher": {"@id": BASE + "/#org"}, "inLanguage": "en",
               "about": {"@type": "DefinedTerm", "name": q}, "dateModified": TODAY,
               "breadcrumb": {"@id": url + "#crumbs"},
               "mainEntity": {"@type": "ItemList", "numberOfItems": len(hits), "itemListOrder": "https://schema.org/ItemListOrderAscending", "itemListElement": items}},
              {"@type": "BreadcrumbList", "@id": url + "#crumbs", "itemListElement": [
                  {"@type": "ListItem", "position": 1, "name": "Home", "item": BASE + "/"},
                  {"@type": "ListItem", "position": 2, "name": "Q Phrases", "item": BASE + "/phrases/"},
                  {"@type": "ListItem", "position": 3, "name": name, "item": url}]}]}
        span = f"{years[0]}" if len(years) == 1 else f"{years[0]} to {years[-1]}"
        p = [head(title, desc, url, ld)]
        p.append(f'<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">&rsaquo;</span> <a href="/phrases/">Q Phrases</a> <span aria-hidden="true">&rsaquo;</span> <span aria-current="page">{e(name)}</span></nav>\n')
        p.append(f'<h1>\u201c{e(name)}\u201d in the Q Drops</h1>')
        p.append(f'<p class="lede">\u201c{e(q)}\u201d shows up in {len(hits)} of the {total:,} numbered q drops ({occ} times in all), from {span}. '
                 f'the first one is <a href="/drops/{first[0]}/">drop #{first[0]}</a> on {dlong(fd)}. every drop that uses it is listed below, oldest first, each linked to its own page with the full text. '
                 f'to search it yourself, open <a href="{e(ledger_url(q))}">\u201c{e(q)}\u201d in the Q-drop Ledger</a>.</p>')
        p.append(f'<dl class="ph-stats"><dt>drops</dt><dd>{len(hits)} of {total:,}</dd><dt>times used</dt><dd>{occ}</dd>'
                 f'<dt>first use</dt><dd><a href="/drops/{first[0]}/">#{first[0]}</a>, {dlong(fd)}</dd>'
                 f'<dt>last use</dt><dd><a href="/drops/{last[0]}/">#{last[0]}</a>, {dlong(ld_)}</dd></dl>')
        p.append(f'<h2>All {len(hits)} drops with \u201c{e(name)}\u201d</h2><ol class="ph-list">')
        for x in hits:
            d = dt(x[1])
            p.append(f'<li id="drop-{x[0]}"><a href="/drops/{x[0]}/"><strong>Q drop #{x[0]}</strong></a>'
                     f'<p class="meta"><time datetime="{d.isoformat()}">{dlong(d)}</time></p><div class="text">{snippet(x[5], rx)}</div></li>')
        p.append('</ol>')
        p.append(f'<ul class="links"><li><a href="{e(ledger_url(q))}">search \u201c{e(q)}\u201d in the Q-drop Ledger</a></li><li><a href="/phrases/">more well-known q phrases</a></li><li><a href="/drops/">every q drop, by month</a></li></ul>\n</main>\n{FOOT}\n</body>\n</html>\n')
        os.makedirs(os.path.join(ROOT, "phrases", slug), exist_ok=True)
        open(os.path.join(ROOT, "phrases", slug, "index.html"), "w", encoding="utf-8").write("".join(p))
        out.append((slug, name, q, len(hits), occ, first[0], fd, last[0], ld_))
    # index
    url = BASE + "/phrases/"
    title = "Well-Known Q Phrases: Every Drop That Uses Them | The Rubber Duck\u2122"
    desc = f"the best-known lines from the q drops, like \u201ctrust the plan\u201d and \u201cwhere we go one we go all\u201d, with every drop that uses each one, counts and first use."
    ld = {"@context": "https://schema.org", "@graph": [ORG, SITE,
          {"@type": "CollectionPage", "@id": url + "#page", "url": url, "name": title, "description": desc,
           "isPartOf": {"@id": BASE + "/#website"}, "publisher": {"@id": BASE + "/#org"}, "inLanguage": "en", "dateModified": TODAY,
           "breadcrumb": {"@id": url + "#crumbs"},
           "mainEntity": {"@type": "ItemList", "numberOfItems": len(out), "itemListElement": [
               {"@type": "ListItem", "position": i + 1, "url": f"{BASE}/phrases/{o[0]}/", "name": o[1]} for i, o in enumerate(out)]}},
          {"@type": "BreadcrumbList", "@id": url + "#crumbs", "itemListElement": [
              {"@type": "ListItem", "position": 1, "name": "Home", "item": BASE + "/"},
              {"@type": "ListItem", "position": 2, "name": "Q Phrases", "item": url}]}]}
    p = [head(title, desc, url, ld)]
    p.append('<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">&rsaquo;</span> <span aria-current="page">Q Phrases</span></nav>\n')
    p.append('<h1>Well-Known Q Phrases</h1>')
    p.append(f'<p class="lede">the lines people remember from the q drops, and every drop that uses each one. counts come straight from the {total:,} numbered drops in the archive. '
             f'for anything else, search the full text in <a href="/ledger.html">the Q-drop Ledger</a>.</p><ul class="ph-idx">')
    for o in sorted(out, key=lambda o: -o[3]):
        p.append(f'<li><a href="/phrases/{o[0]}/"><strong>{e(o[1])}</strong></a><br><span class="n">{o[3]} drops &middot; first in <a href="/drops/{o[5]}/">#{o[5]}</a>, {dlong(o[6])}</span></li>')
    p.append(f'</ul>\n<ul class="links"><li><a href="/drops/">every q drop, by month</a></li><li><a href="/ledger.html">the Q-drop Ledger</a></li></ul>\n</main>\n{FOOT}\n</body>\n</html>\n')
    open(os.path.join(ROOT, "phrases", "index.html"), "w", encoding="utf-8").write("".join(p))
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          f'  <url><loc>{url}</loc><lastmod>{TODAY}</lastmod></url>']
    sm += [f'  <url><loc>{BASE}/phrases/{o[0]}/</loc><lastmod>{TODAY}</lastmod></url>' for o in out]
    sm.append('</urlset>')
    open(os.path.join(ROOT, "sitemaps", "phrases.xml"), "w").write("\n".join(sm) + "\n")
    for o in out: print(f"{o[0]:34} drops={o[3]:4} uses={o[4]:4} first=#{o[5]} {o[6]:%Y-%m-%d} last=#{o[7]} {o[8]:%Y-%m-%d}")

main()
