#!/usr/bin/env python3
"""SEO build for therubberduck.net.

Run from the repo root:  python3 tools/seo-build.py

What it does (idempotent, safe to re-run after any data change):
  1. Generates static, crawlable HTML pages from the data the rooms already use:
       /drops/            Q drops: index, one page per month, one page per drop
       /x/archive/        X archive: index and one page per month (original posts and quotes)
       /library/          SCI[F]: index and one page per PDF
       /watch/            Video Room: index and one page per video (VideoObject)
       /listen/           Listening Room: index and one page per volume
       /shop/<slug>/      one page per Rubber Duck Merch & Exchange Mall item (Product, real prices)
                          plus coming-soon pages from tools/premium_soon.py (no prices, no checkout)
       /book/anon-mission/  the book (Book + Product, real Gumroad price)
  2. Injects JSON-LD and invisible head tags into the existing room pages, between
     <!-- seo:begin --> and <!-- seo:end --> markers (nothing in <body> is touched).
  3. Writes sitemap.xml (a sitemap index) plus /sitemaps/*.xml, and robots.txt.
The rooms themselves are not changed visually; the new pages are separate URLs.
"""
import collections
import html, json, os, re, subprocess, sys, datetime
from zoneinfo import ZoneInfo
from collections import OrderedDict, defaultdict, Counter as collections_counter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
os.chdir(ROOT)
SITE = 'https://therubberduck.net'
ET = ZoneInfo('America/New_York')
TODAY = datetime.date.today().isoformat()
BRAND = 'The Rubber Duck\u2122'
SHARE = SITE + '/images/brand/trd-share-2026.jpg'
# Web app (PWA, owner approved 2026-10-30): head tags for pages that offer install + alerts, and the two small
# data files the push Worker (workers/trd-push.js) reads. Keep these in every rebuild.
PWA_HEAD = ('<link rel="manifest" href="/manifest.webmanifest"><meta name="apple-mobile-web-app-capable" content="yes">'
            '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="The Rubber Duck">'
            '<link rel="stylesheet" href="/assets/trd/pwa.css?v=20261030a" data-trd-keep><script src="/assets/trd/pwa.js?v=20261030a" defer data-trd-keep></script>\n')
def og_size(alt):
    return '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="%s">\n' % E(alt)
def ensure_pwa_head(h):
    return h if 'rel="manifest"' in h else h.replace('</head>', PWA_HEAD + '</head>', 1)
def write_pwa_data(arr):
    """arr: [n, unix_ts, ...] rows from data/drops.js. Writes data/drops-latest.json (new-drop alerts) and
    data/deltas-index.json (daily Deltas digest: MM-DD in New York time -> drop count and years)."""
    last = max(arr, key=lambda r: r[0])
    idx = {}
    for r in arr:
        dt = datetime.datetime.fromtimestamp(r[1], ET); k = dt.strftime('%m-%d')
        e = idx.setdefault(k, {'n': 0, 'years': set()}); e['n'] += 1; e['years'].add(dt.year)
    with open('data/deltas-index.json', 'w', encoding='utf-8') as f:
        json.dump({k: {'n': v['n'], 'years': sorted(v['years'])} for k, v in sorted(idx.items())}, f, separators=(',', ':'))
    with open('data/drops-latest.json', 'w', encoding='utf-8') as f:
        json.dump({'n': last[0], 'ts': last[1], 'url': '/drops/%d/' % last[0]}, f)
GUMROAD = 'https://rubberduck41.gumroad.com/l/ttmhx'
BOOK_PRICE = '19.99'
# Official profiles only (first 3 are reused by the short Organization node and MusicGroup: keep their order).
# The Spotify and Apple Music album URLs live on the MusicAlbum node in album.html, not here.
SAME_AS = [
    'https://x.com/TheRubberDuck79',
    'https://x.com/TheRubberDuck78',
    'https://rumble.com/user/TheRubberDuck78',
    'https://rubberduck41.gumroad.com/',
    'https://therubberduck78.substack.com/',
    'https://t.me/therubberducknet',
]
ORG_ALT = ['TRD', 'The Rubber Duck\u2122', 'Rubber Duck Merch & Exchange Mall', 'therubberduck', 'TheRubberDuck', 'therubberduck.net', 'TheRubberDuck.net']
WEBSITE_ALT = ['TRD', 'therubberduck.net', 'therubberduck', 'TheRubberDuck', 'TheRubberDuck.net', 'The Rubber Duck net']
ORG_ID = SITE + '/#org'
SITE_ID = SITE + '/#website'
E = lambda s: html.escape(str(s if s is not None else ''), quote=True)

def write(path, text):
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    old = open(path, encoding='utf-8').read() if os.path.exists(path) else None
    if old != text:
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)

def clip(s, n=155):
    s = re.sub(r'\s+', ' ', str(s or '')).strip()
    if len(s) <= n: return s
    cut = s[:n - 1].rsplit(' ', 1)[0]
    return cut.rstrip(' ,.;:-') + '\u2026'

def linkify(text):
    out = E(text)
    out = re.sub(r'(https?://[^\s<>"]+)', lambda m: '<a href="%s" rel="nofollow noopener" target="_blank">%s</a>' % (m.group(1), m.group(1)), out)
    return out.replace('\n', '<br>')

def iso_dur(s):
    p = [int(x) for x in re.findall(r'\d+', s or '')]
    if not p: return None
    while len(p) < 3: p.insert(0, 0)
    h, m, sec = p[-3:]
    return 'PT%dH%dM%dS' % (h, m, sec) if h else 'PT%dM%dS' % (m, sec)

def ts_iso(ts):
    return datetime.datetime.fromtimestamp(int(ts), ET).isoformat()

def git_date(path):
    try:
        d = subprocess.check_output(['git', 'log', '-1', '--format=%cs', '--', path], text=True).strip()
        return d or TODAY
    except Exception:
        return TODAY

# ---------------------------------------------------------------- JSON-LD helpers
def org():
    return {'@type': 'Organization', '@id': ORG_ID, 'name': 'The Rubber Duck', 'alternateName': ORG_ALT,
            'url': SITE + '/', 'logo': {'@type': 'ImageObject', 'url': SITE + '/favicon-192.png', 'width': 192, 'height': 192},
            'image': SHARE, 'description': 'An open archive of Trump and Q-era research: every Q drop, videos, X Spaces, PDFs, memes and the X archive, plus Rubber Duck Merch & Exchange Mall and the book anon mission.',
            'sameAs': SAME_AS}

def website():
    return {'@type': 'WebSite', '@id': SITE_ID, 'url': SITE + '/', 'name': 'The Rubber Duck', 'alternateName': WEBSITE_ALT,
            'publisher': {'@id': ORG_ID}, 'inLanguage': 'en',
            'potentialAction': {'@type': 'SearchAction', 'target': {'@type': 'EntryPoint', 'urlTemplate': SITE + '/ledger.html?q={search_term_string}'},
                                'query-input': 'required name=search_term_string'}}

def crumbs(items):
    return {'@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': SITE + u} for i, (n, u) in enumerate(items)]}

def ld_script(graph):
    data = {'@context': 'https://schema.org', '@graph': graph}
    s = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    s = s.replace('</', '<\\/')
    return '<script type="application/ld+json">' + s + '</script>'

def book_ld():
    return {'@type': ['Book', 'Product'], '@id': SITE + '/book/anon-mission/#book', 'name': 'anon mission, Volume 1',
            'alternateName': 'anon mission or all you need to know about q - and how they made you afraid to ask',
            'description': 'anon mission or all you need to know about q - and how they made you afraid to ask. A polished, printable PDF by The Rubber Duck.',
            'author': {'@id': ORG_ID}, 'publisher': {'@id': ORG_ID}, 'brand': {'@type': 'Brand', 'name': 'The Rubber Duck'},
            'bookFormat': 'https://schema.org/EBook', 'inLanguage': 'en', 'url': SITE + '/book/anon-mission/',
            'image': SITE + '/assets/trd/img/anon-mission-book-face@2x.webp', 'sameAs': GUMROAD,
            'offers': {'@type': 'Offer', 'url': GUMROAD, 'price': BOOK_PRICE, 'priceCurrency': 'USD', 'availability': 'https://schema.org/InStock',
                       'seller': {'@id': ORG_ID}}}

# ---------------------------------------------------------------- page shell for generated pages
CSS_HREF = '/assets/seo/archive.css?v=2c7e4dc25a'

# ---------------------------------------------------------------- email signup (Substack handoff; therubberduck78.substack.com is the one newsletter)
# No-JS: GET /subscribe with name=email in a new tab. With JS, /assets/seo/signup.js opens the same URL.
# Rollback: set SIGNUP_ON = False and re-run (or git revert).
SIGNUP_ON = True
SIGNUP_ACTION = 'https://therubberduck78.substack.com/subscribe'
SIGNUP_JS = '<script src="/assets/seo/signup.js?v=nl3" defer></script>\n'
def signup_form(uid, big=False):
    return ('<form class="signup-form" action="%s" method="get" target="_blank" rel="noopener" accept-charset="utf-8">'
            '<label class="sr" for="%s">Email address</label>'
            '<input id="%s" type="email" name="email" placeholder="you@example.com" autocomplete="email" required maxlength="254">'
            '<input type="hidden" name="utm_source" value="therubberduck.net"><input type="hidden" name="utm_medium" value="inline">'
            '<button type="submit">Join the list</button></form>'
            '<p class="signup-msg" role="status" aria-live="polite"></p>'
            '<p class="signup-fine">We use your email only to send The Rubber Duck updates; unsubscribe any time with one click; we never sell or share it. you finish on substack: press subscribe in the new tab.</p>'
            ) % (SIGNUP_ACTION, uid, uid)
def signup_block():
    if not SIGNUP_ON: return ''
    return ('<aside class="wrap signup" aria-labelledby="signup-h"><div class="signup-box">'
            '<p class="signup-h" id="signup-h">Get The Rubber Duck updates by email</p>'
            '<p class="signup-p">One short note when something new lands: drops, videos, books and collectibles.</p>'
            + signup_form('signup-email') + '</div></aside>\n')
NAV = [('/', 'Home'), ('/ledger.html', 'Q-drop Ledger'), ('/videos.html', 'Video Room'), ('/listening-room.html', 'Listening Room'),
       ('/pdfs.html', 'SCI[F]'), ('/x/', 'X Archive'), ('/memes.html', 'Meme Dump'), ('/album.html', 'Red Pill Album')]

DROP_OG = 'https://memes.therubberduck.net/drops/og2/%d.jpg'   # right-sized share cards on R2 (tools/drop-cards/rightsize.py); old 1200x630 in drops/og/
_V2 = os.path.join(ROOT, 'tools', 'drop-cards', 'cards-v2.json')   # drops re-rendered with their real attached images (2026-10-27)
DROP_V2 = json.load(open(_V2)) if os.path.exists(_V2) else {'prefix': 'v2/', 'drops': {}}
_V3 = os.path.join(ROOT, 'tools', 'drop-cards', 'cards-v3.json')   # no-board previews (2026-10-30)
DROP_V3 = json.load(open(_V3)) if os.path.exists(_V3) else {'prefix': 'v3/', 'drops': {}}
_V4P = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'drop-cards', 'cards-v4.json')
DROP_V4 = json.load(open(_V4P)) if os.path.exists(_V4P) else {'prefix': 'v4/', 'drops': {}}


def drop_og(n):
    if str(n) in DROP_V4['drops']: return 'https://memes.therubberduck.net/drops/v4/og/%d.jpg' % n   # fixed 1200x630 (2026-11-02)
    if str(n) in DROP_V3['drops']: return DROP_OG.replace('/drops/', '/drops/' + DROP_V3['prefix'], 1) % n
    return DROP_OG.replace('/drops/', '/drops/' + DROP_V2['prefix'], 1) % n if str(n) in DROP_V2['drops'] else DROP_OG % n


# Footer Substack embed (lazy-loaded). Kept out of the page() f-string because the
# IntersectionObserver options object uses {braces} that would be read as f-string fields.
FOOTER_SUBSTACK = (
    '  <iframe data-src="https://therubberduck78.substack.com/embed" width="480" height="260" '
    'style="border: 1px solid #EEE; background: white; max-width: 100%; width: 480px; height: 260px;" '
    'frameborder="0" scrolling="no" loading="lazy" title="Subscribe to The Rubber Duck on Substack"></iframe>'
    '<noscript><iframe src="https://therubberduck78.substack.com/embed" width="480" height="260" '
    'style="border: 1px solid #EEE; background: white; max-width: 100%; width: 480px; height: 260px;" '
    'frameborder="0" scrolling="no" loading="lazy" title="Subscribe to The Rubber Duck on Substack"></iframe></noscript>'
    '<script>(function(){var f=document.querySelector(".sf-substack iframe[data-src]");if(!f)return;'
    'function go(){if(!f.src||f.src==="about:blank"){f.src=f.getAttribute("data-src");}}'
    'if(!("IntersectionObserver" in window)){go();return;}'
    'var o=new IntersectionObserver(function(e){if(e[0].isIntersecting){o.disconnect();go();}},'
    '{rootMargin:"400px 0px"});o.observe(f);})();</script>'
)

def page(path, title, desc, body, graph, crumb_items, og_image=SHARE, og_type='website', extra_head='', og_desc=None, signup=False, robots='index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1', support_strip=None, tail_graph=None):
    url = SITE + path
    full_title = title if title.endswith(BRAND) else title + ' | ' + BRAND
    graph = [{'@type': 'Organization', '@id': ORG_ID, 'name': 'The Rubber Duck', 'url': SITE + '/', 'sameAs': SAME_AS[:3]},
             {'@type': 'WebSite', '@id': SITE_ID, 'url': SITE + '/', 'name': 'The Rubber Duck', 'alternateName': ['TRD', 'therubberduck.net'], 'publisher': {'@id': ORG_ID}, 'inLanguage': 'en', 'potentialAction': {'@type': 'SearchAction', 'target': {'@type': 'EntryPoint', 'urlTemplate': SITE + '/ledger.html?q={search_term_string}'}, 'query-input': 'required name=search_term_string'}},
             {'@type': 'WebPage', '@id': url + '#page', 'url': url, 'name': full_title, 'description': desc,
                                 'isPartOf': {'@id': SITE_ID}, 'publisher': {'@id': ORG_ID}, 'inLanguage': 'en',
                                 'breadcrumb': {'@id': url + '#crumbs'}}] + graph
    bc = crumbs(crumb_items); bc['@id'] = url + '#crumbs'; graph.append(bc)
    if tail_graph:
        graph.extend(tail_graph)
    nav = ''.join('<a href="%s">%s</a>' % (u, E(n)) for u, n in NAV)
    crumb_html = ' <span aria-hidden="true">&rsaquo;</span> '.join(
        ('<a href="%s">%s</a>' % (u, E(n)) if i < len(crumb_items) - 1 else '<span aria-current="page">%s</span>' % E(n))
        for i, (n, u) in enumerate(crumb_items))
    ss_head = ''
    if support_strip:
        ss_kind, ss_id, ss_label = support_strip
        ss_head = (
            '<link rel="stylesheet" href="/assets/trd/share.css?v=20261030c">\n'
            '<link rel="stylesheet" href="/assets/trd/support-strip.css?v=20261120a">\n'
            '<script src="/assets/trd/share.js?v=7861f370e4" data-trd-keep></script>\n'
            '<script src="/assets/trd/support-strip.js?v=20261226qdl" data-trd-keep></script>\n'
        )
        support_html = (
            '<aside class="wrap trd-ss" id="trdSupportStrip" data-ss-kind="%s" data-ss-id="%s" aria-label="Supporting the site keeps it free.">\n'
            '<div class="trd-ss-in">\n'
            '<div class="trd-ss-acts">\n'
            '<a class="trd-ss-b" href="/merch.html">👉🏼 Grab a shirt in the store</a>\n'
            '<span class="trd-ss-dot" aria-hidden="true">·</span>\n'
            '<a class="trd-ss-b" href="https://buymeacoffee.com/re7l3hzgju" target="_blank" rel="noopener">☕ Supporting the site keeps it free.</a>\n'
            '<span class="trd-ss-dot" aria-hidden="true">·</span>\n'
            '<button type="button" class="trd-ss-b trd-ss-share" aria-expanded="false" aria-controls="trdSsShareRow">🔗 %s</button>\n'
            '</div>\n'
            '<div class="trd-ss-share-row" id="trdSsShareRow" hidden></div>\n'
            '</div>\n'
            '</aside>'
        ) % (E(str(ss_kind)), E(str(ss_id)), E(ss_label))
    else:
        support_html = (
            '<aside class="wrap support" aria-label="Supporting the site keeps it free.">\n'
            '<p>Keep the archive running: pick up a signed cap or tee at '
            '<a href="/#stores">Rubber Duck Merch &amp; Exchange Mall</a>, or get the book '
            '<a href="/book/anon-mission/">anon mission, Volume 1</a> ($19.99 on Gumroad).</p>\n'
            '</aside>'
        )
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{E(full_title)}</title>
<meta name="description" content="{E(desc)}">
<meta name="robots" content="{robots}">
<link rel="canonical" href="{url}">
<meta name="theme-color" content="#0d0b08">
<meta property="og:type" content="{og_type}">
<meta property="og:site_name" content="{E(BRAND)}">
<meta property="og:title" content="{E(full_title)}">
<meta property="og:description" content="{E(og_desc or desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{og_image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@TheRubberDuck79">
<meta name="twitter:title" content="{E(full_title)}">
<meta name="twitter:description" content="{E(og_desc or desc)}">
<meta name="twitter:image" content="{og_image}">
<link rel="icon" href="/favicon-duck-white.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-duck-white-32.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="stylesheet" href="{CSS_HREF}">
{ss_head}{extra_head}{SIGNUP_JS if signup and SIGNUP_ON else ''}{ld_script(graph)}
<script data-goatcounter="https://therubberduck.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>
<script src="/assets/trd/analytics.js?v=20261121a" data-trd-keep></script>
</head>
<body>
<header class="top"><div class="wrap"><a class="brand" href="/">THE RUBBER DUCK&trade;</a>
<nav aria-label="Rooms">{nav}<a class="shop" href="/#stores">Rubber Duck Merch &amp; Exchange Mall</a><a class="book" href="/book/anon-mission/">anon mission</a></nav></div></header>
<main class="wrap">
<nav class="crumbs" aria-label="Breadcrumb">{crumb_html}</nav>
{body}
</main>
{signup_block() if signup else ''}{support_html}
<footer class="wrap foot">
<div class="sf-substack" role="region" aria-label="Subscribe by email on Substack">
{FOOTER_SUBSTACK}
</div>
<p>{E(BRAND)} &middot; <a href="/">therubberduck.net</a> &middot; <a href="https://x.com/TheRubberDuck79" rel="me">@TheRubberDuck79</a> &middot; <a href="https://x.com/TheRubberDuck78" rel="me">@TheRubberDuck78</a> &middot; <a href="https://rumble.com/user/TheRubberDuck78" rel="me">Rumble</a> &middot; <a href="/drops/">Q drops by month</a> &middot; <a href="/x/archive/">X posts by month</a> &middot; <a href="/library/">PDF library</a> &middot; <a href="/watch/">Videos</a> &middot; <a href="/listen/">Spaces and shows</a> &middot; <a href="mailto:therubberduk@gmail.com">therubberduk@gmail.com</a> &middot; <a href="https://therubberduck78.substack.com/subscribe" target="_blank" rel="noopener">email updates</a> &middot; <a href="/suggest.html">suggestion box</a></p></footer>
<script src="/assets/trd/drop-view.js?v=20261112b" data-trd-keep></script>
</body>
</html>
'''

SITEMAPS = defaultdict(list)   # name -> [(loc, lastmod, images[], videos[])]
def add_sm(name, path, lastmod=TODAY, images=None, videos=None):
    SITEMAPS[name].append((SITE + path, lastmod, images or [], videos or []))

# ---------------------------------------------------------------- 1. Q drops
BOARD_HOSTS = r'(?:8kun\.top|8ch\.net|archive\.4plebs\.org|qalerts\.app|4chan\.org|4channel\.org)'
POST_HEADER = re.compile(r'^&ldquo;(?:Anonymous|Q !)[^&]*?No\. \d+&rdquo;$')


def strip_board_credit(w):
    """No board credit (2026-10-30): context blocks on drop pages keep their quotes but lose the
    board names, the original-board / 4plebs / qalerts.app links, and quotes that are only a post header."""
    if not w:
        return w
    w = re.sub(r'<br><span>Source: <a href="https?://qalerts\.app/[^"]*"[^>]*>.*?</a>.*?</span>', '', w)

    def bq(m):
        p, ft = m.group(1), m.group(2)
        if not re.search(r'href="https?://(?:www\.)?' + BOARD_HOSTS, ft) and not re.search(r'8chan /|8kun /|4chan /', ft):
            return m.group(0)
        if POST_HEADER.match(p):
            return ''            # a bare post header (ID, time, post number) is a board credit, nothing else
        t = re.sub(r'\s*&middot;\s*<a href="https?://(?:www\.)?' + BOARD_HOSTS + r'[^"]*"[^>]*>.*?</a>', '', ft)
        t = re.sub(r',?\s*(?:4plebs archive of )?(?:4chan|8chan|8kun) /\w+/(?: thread| post)?', '', t)
        t = t.replace(', the original posting board', '')
        t = re.sub(r'\(time in UTC; ', '(', t)
        t = re.sub(r'^\s*,\s*', '', t).strip()
        t = re.sub(r'^\(', 'Original post (', t)
        t = re.sub(r'^No\. ', 'Post No. ', t)
        return '<blockquote class="sbs-q"><p>%s</p><footer>%s</footer></blockquote>' % (p, t or 'Original post')
    return re.sub(r'<blockquote class="sbs-q"><p>(.*?)</p><footer>(.*?)</footer></blockquote>', bq, w)


def source_label(d):
    """Plain-language label for a drop's original-source link (work order step 5): says which board and which host it points to."""
    host = re.sub(r'^https?://([^/]+)/.*$', r'\1', d['link'])
    board = '/%s/' % d['board'].strip('/')
    if host == 'archive.4plebs.org':
        return 'Q drop #%d in the 4plebs archive of %s %s' % (d['n'], d['site'], board)
    return 'Original %s %s link for Q drop #%d (%s)' % (d['site'], board, d['n'], host)

def build_drops():
    src = open('data/drops.js', encoding='utf-8').read()
    arr = json.loads(src[src.index('['):src.rindex(']') + 1])
    write_pwa_data(arr)
    drops = []
    for n, ts, site, board, link, text in arr:
        dt = datetime.datetime.fromtimestamp(ts, ET)
        drops.append({'n': n, 'ts': ts, 'dt': dt, 'site': site, 'board': board, 'link': link, 'text': text or ''})
    drops.sort(key=lambda d: d['n'])
    months = OrderedDict()
    for d in drops:
        months.setdefault(d['dt'].strftime('%Y-%m'), []).append(d)
    mkeys = list(months)
    lm = git_date('data/drops.js')

    def drop_card(d, own_link=True):
        h = ('<h2 id="drop-%d"><a href="/drops/%d/">Q drop #%d</a></h2>' % (d['n'], d['n'], d['n'])) if own_link else ''
        # No board credit (2026-10-30): the date line shows the date only, no site/board name.
        meta = '<p class="meta"><time datetime="%s">%s</time></p>' % (d['dt'].isoformat(), d['dt'].strftime('%B %-d, %Y, %-I:%M %p ET'))
        return '<article class="item">%s%s<div class="text">%s</div></article>' % (h, meta, linkify(d['text']) or '<em>(image or link only)</em>')

    # per drop
    for i, d in enumerate(drops):
        n = d['n']; mk = d['dt'].strftime('%Y-%m'); mname = d['dt'].strftime('%B %Y')
        first = re.sub(r'\s+', ' ', re.sub(r'https?://\s?\S+', '', d['text'])).strip()
        title = 'Q Drop #%d, %s: Full Text' % (n, d['dt'].strftime('%B %-d, %Y'))
        desc = clip('Q drop #%d, posted %s. %s' % (n, d['dt'].strftime('%B %-d, %Y'), ('"' + clip(first, 110) + '"') if first else 'Full text and date.'))
        prev = drops[i - 1] if i else None; nxt = drops[i + 1] if i + 1 < len(drops) else None
        pn = '<nav class="pn">%s%s</nav>' % (
            ('<a rel="prev" href="/drops/%d/">&lsaquo; Previous: Q drop #%d, %s</a>' % (prev['n'], prev['n'], prev['dt'].strftime('%B %-d, %Y'))) if prev else '<span></span>',
            ('<a rel="next" href="/drops/%d/">Next: Q drop #%d, %s &rsaquo;</a>' % (nxt['n'], nxt['n'], nxt['dt'].strftime('%B %-d, %Y'))) if nxt else '<span></span>')
        # Context (witness) block, if one exists: tools/witness-blocks/<n>.html goes right after the drop card.
        # Rollback: delete that file and re-run --only drops.
        wpath = 'tools/witness-blocks/%d.html' % n
        witness = open(wpath, encoding='utf-8').read().strip() if os.path.exists(wpath) else ''
        witness = strip_board_credit(witness)
        body = ('<h1>Q Drop #%d</h1>' % n + drop_card(d, own_link=False) + witness +
                '<ul class="links"><li><a href="/ledger.html#drop-%d">Open Q drop #%d in The Q-drop Ledger</a></li>' % (n, n) +
                # No board credit (2026-10-30): no original-board, 4plebs or qalerts.app links on drop pages.
                '<li><a href="/drops/%s/">All Q drops from %s</a></li></ul>' % (mk, mname) + pn)
        g = [{'@type': 'CreativeWork', '@id': SITE + '/drops/%d/#drop' % n, 'name': 'Q drop #%d' % n, 'text': d['text'][:5000],
              'dateCreated': d['dt'].isoformat(), 'datePublished': d['dt'].isoformat(), 'author': {'@type': 'Person', 'name': 'Q'},
              'isPartOf': {'@id': SITE + '/drops/#archive'}, 'url': SITE + '/drops/%d/' % n,
              **({'isBasedOn': d['link']} if d.get('link') else {})}]
        write('drops/%d/index.html' % n, page('/drops/%d/' % n, title, desc, body, g,
              [('Home', '/'), ('Q Drops', '/drops/'), (mname, '/drops/%s/' % mk), ('Q drop #%d' % n, '/drops/%d/' % n)], og_type='article', signup=True,
              og_desc='Q drop #%d \u00b7 %s' % (n, d['dt'].strftime('%B %-d, %Y')),   # tease only
              og_image=drop_og(n), support_strip=('drop', n, 'Share this drop')))
        add_sm('drops', '/drops/%d/' % n, lm)

    # per month
    for j, mk in enumerate(mkeys):
        ds = months[mk]; mname = ds[0]['dt'].strftime('%B %Y')
        title = 'Q Drops, %s: #%d to #%d, Full Text' % (mname, ds[0]['n'], ds[-1]['n'])
        desc = clip('All %d Q drops posted in %s (#%d to #%d), in order, with full text and dates.' % (len(ds), mname, ds[0]['n'], ds[-1]['n']))
        pn = '<nav class="pn">%s%s</nav>' % (
            ('<a rel="prev" href="/drops/%s/">&lsaquo; Q drops from %s</a>' % (mkeys[j - 1], months[mkeys[j - 1]][0]['dt'].strftime('%B %Y'))) if j else '<span></span>',
            ('<a rel="next" href="/drops/%s/">Q drops from %s &rsaquo;</a>' % (mkeys[j + 1], months[mkeys[j + 1]][0]['dt'].strftime('%B %Y'))) if j + 1 < len(mkeys) else '<span></span>')
        body = ('<h1>Q Drops, %s</h1><p class="lede">%d drops, #%d to #%d, as originally posted. Search them all in <a href="/ledger.html">The Q-drop Ledger</a>.</p>' % (mname, len(ds), ds[0]['n'], ds[-1]['n'])
                + pn + ''.join(drop_card(d) for d in ds) + pn)
        g = [{'@type': 'CollectionPage', '@id': SITE + '/drops/%s/#c' % mk, 'name': title, 'url': SITE + '/drops/%s/' % mk, 'isPartOf': {'@id': SITE + '/drops/#archive'}}]
        write('drops/%s/index.html' % mk, page('/drops/%s/' % mk, title, desc, body, g, [('Home', '/'), ('Q Drops', '/drops/'), (mname, '/drops/%s/' % mk)]))
        add_sm('drops', '/drops/%s/' % mk, lm)

    # index
    rows = ''.join('<li><a href="/drops/%s/">%s</a> <span class="n">%d drops &middot; #%d&ndash;#%d</span></li>' % (mk, months[mk][0]['dt'].strftime('%B %Y'), len(months[mk]), months[mk][0]['n'], months[mk][-1]['n']) for mk in mkeys)
    title = 'Every Q Drop by Month: #1 to #%d, Full Text Archive' % drops[-1]['n']
    desc = clip('All %s numbered Q drops, %s to %s, by month and by number, with full text and dates. From The Rubber Duck.' % (format(len(drops), ','), drops[0]['dt'].strftime('%B %Y'), drops[-1]['dt'].strftime('%B %Y')))
    global DROP_RANGE
    DROP_RANGE = (drops[0]['dt'], drops[-1]['dt'])
    body = ('<h1>Every Q Drop, by Month</h1><p class="lede">All %s numbered drops, #1 to #%d, as originally posted. Each month has its own page, and every drop has its own page. For search and filters, open <a href="/ledger.html">The Q-drop Ledger</a>; for how a drop was worked, read <a href="/process.html">The Process</a>.</p>' % (format(len(drops), ','), drops[-1]['n'])
            + '<p class="dx-more">Read the drops by phrase in <a href="/phrases/">Well-Known Q Phrases</a>, every drop that uses lines like &ldquo;trust the plan&rdquo; and &ldquo;future proves past&rdquo;.</p>'
            + '<ul class="months">' + rows + '</ul>'
            + '<h2>Jump to a drop</h2><p class="jump">' + ' &middot; '.join('<a href="/drops/%d/">Q drop #%d</a>' % (k, k) for k in [1, 2, 3, 4, 34, 100, 500, 1000, 1061, 1500, 2000, 2500, 3000, 3500, 4000, 4500, drops[-1]['n']] if k <= drops[-1]['n']) + '</p>')
    g = [{'@type': 'CollectionPage', '@id': SITE + '/drops/#archive', 'name': 'Every Q drop, #1 to #%d' % drops[-1]['n'], 'url': SITE + '/drops/', 'about': 'Q drops'}]
    write('drops/index.html', page('/drops/', title, desc, body, g, [('Home', '/'), ('Q Drops', '/drops/')]))
    add_sm('drops', '/drops/', lm)
    return len(drops), len(mkeys)

# ---------------------------------------------------------------- 2. X archive months

def x_posting_ld(p, mk, permalink):
    """SocialMediaPosting node for a month-page ItemList (same shape as tools/back-catalog-schema.py)."""
    dt_et = datetime.datetime.fromisoformat(p['c'].replace('Z', '+00:00')).astimezone(ET)
    if permalink:
        url = SITE + '/x/status/%s/' % p['i']
        nid = url + '#post'
    else:
        url = SITE + '/x/archive/%s/#p%s' % (mk, p['i'])
        nid = url
    obj = {
        '@type': 'SocialMediaPosting',
        '@id': nid,
        'url': url,
        'datePublished': dt_et.isoformat(),
        'author': {'@type': 'Person', '@id': 'https://x.com/TheRubberDuck79'},
        'isPartOf': {'@id': SITE_ID},
        'identifier': p['i'],
        'sharedContent': {'@type': 'SocialMediaPosting', 'url': 'https://x.com/TheRubberDuck79/status/%s' % p['i']},
        'inLanguage': p.get('l') or 'en',
    }
    if p.get('m'):
        imgs = [m[1] for m in p['m'] if len(m) > 1 and str(m[1]).startswith('http')]
        if imgs:
            obj['image'] = imgs
    return obj


def build_x():
    meta = json.load(open('x/data/meta.json', encoding='utf-8'))
    months = [m[0] for m in meta['months']]
    counts = {}
    lm = meta.get('built', TODAY)
    keep_months = []
    for mk in months:
        posts = json.load(open('x/data/p/%s.json' % mk, encoding='utf-8'))
        # Skip posts that carry third-party contact details (emails / phone numbers): keep private details off indexable pages.
        sel = [p for p in posts if p.get('y') in ('o', 'q') and len(re.sub(r'https?://\S+', '', p.get('x', '')).strip()) >= 3 and not PII.search(p.get('x', ''))]
        if not sel: continue
        keep_months.append((mk, sel))
    for j, (mk, sel) in enumerate(keep_months):
        d0 = datetime.date(int(mk[:4]), int(mk[5:]), 1); mname = d0.strftime('%B %Y')
        counts[mk] = len(sel)
        items = []
        for p in sel:
            dt = datetime.datetime.fromisoformat(p['c'].replace('Z', '+00:00')).astimezone(ET)
            media = ''
            if p.get('m'):
                kinds = {'p': 'photo', 'v': 'video', 'g': 'GIF'}
                ks = sorted(set(kinds.get(m[0], 'media') for m in p['m']))
                media = ' &middot; with ' + ' and '.join(ks)
            # crawlable link down to the post's own permalink page (only when that page exists), so /x/status/ pages are not orphans
            perm = (' &middot; <a href="/x/status/%s/">Permalink to this post</a>' % p['i']) if os.path.isdir('x/status/%s' % p['i']) else ''
            items.append('<article class="item" id="p%s"><p class="meta"><time datetime="%s">%s</time>%s%s &middot; <a href="/x/post.html?id=%s">Open this post in the X Archive</a>%s &middot; <a href="https://x.com/TheRubberDuck79/status/%s" rel="nofollow noopener" target="_blank">View this post on X</a></p><div class="text">%s</div></article>'
                         % (p['i'], dt.isoformat(), dt.strftime('%B %-d, %Y, %-I:%M %p ET'), ' &middot; quote post' if p['y'] == 'q' else '', media, p['i'], perm, p['i'], linkify(p['x'])))
        pn = '<nav class="pn">%s%s</nav>' % (
            ('<a rel="prev" href="/x/archive/%s/">&lsaquo; X posts from %s</a>' % (keep_months[j - 1][0], datetime.date(int(keep_months[j - 1][0][:4]), int(keep_months[j - 1][0][5:]), 1).strftime('%B %Y'))) if j else '<span></span>',
            ('<a rel="next" href="/x/archive/%s/">X posts from %s &rsaquo;</a>' % (keep_months[j + 1][0], datetime.date(int(keep_months[j + 1][0][:4]), int(keep_months[j + 1][0][5:]), 1).strftime('%B %Y'))) if j + 1 < len(keep_months) else '<span></span>')
        # Work order step 7: each month's title and description lead with what is unique to it (month, post count,
        # first and last post dates, most-used hashtags), so no two month pages share a title or description pattern.
        title = '@TheRubberDuck79 on X, %s: %s Posts, X Archive' % (mname, format(len(sel), ','))
        first = clip(re.sub(r'https?://\S+', '', sel[0]['x']), 80)
        dts = sorted(datetime.datetime.fromisoformat(p['c'].replace('Z', '+00:00')).astimezone(ET) for p in sel)
        if dts[0].date() == dts[-1].date(): span = dts[0].strftime('%B %-d, %Y')
        elif dts[0].year != dts[-1].year: span = '%s to %s' % (dts[0].strftime('%B %-d, %Y'), dts[-1].strftime('%B %-d, %Y'))
        else: span = '%s to %s' % (dts[0].strftime('%B %-d'), dts[-1].strftime('%B %-d, %Y'))
        raw = [t for p in sel for t in re.findall(r'#(\w{2,})', p.get('x', ''))]
        tags = collections_counter(t.lower() for t in raw)
        top = [collections_counter(r for r in raw if r.lower() == t).most_common(1)[0][0] for t, _ in tags.most_common(3)]
        desc = '%s posts and quote posts by The Rubber Duck on X (@TheRubberDuck79), %s.%s' % (
            format(len(sel), ','), span, (' Top hashtags: ' + ', '.join('#' + t for t in top) + '.') if top else '')
        if first and len(desc) + len(first) + 10 <= 155: desc += ' First: "%s"' % first
        desc = clip(desc)
        body = ('<h1>@TheRubberDuck79 on X, %s</h1><p class="lede">%d original posts and quote posts from %s, oldest first. Replies and reposts are in the full, searchable <a href="/x/">X Archive</a>.</p>' % (mname, len(sel), mname)
                + pn + ''.join(items) + pn)
        # ItemList + CollectionPage dates/counts belong in the generator so a later
        # month-page rebuild (or nightly sync) does not wipe the back-catalog SEO layer.
        list_id = SITE + '/x/archive/%s/#post-list' % mk
        itemlist = {
            '@type': 'ItemList',
            '@id': list_id,
            'name': 'Original @TheRubberDuck79 posts, %s' % mk,
            'numberOfItems': len(sel),
            'itemListOrder': 'https://schema.org/ItemListOrderAscending',
            'itemListElement': [
                {'@type': 'ListItem', 'position': i, 'item': x_posting_ld(p, mk, os.path.isdir('x/status/%s' % p['i']))}
                for i, p in enumerate(sel, 1)
            ],
        }
        g = [{
            '@type': 'CollectionPage', 'name': title, 'url': SITE + '/x/archive/%s/' % mk,
            'about': {'@id': ORG_ID},
            'author': {'@type': 'Person', 'name': 'The Rubber Duck', 'url': 'https://x.com/TheRubberDuck79'},
            'mainEntity': {'@id': list_id},
            'numberOfItems': len(sel),
            'datePublished': dts[0].isoformat(),
            'dateModified': dts[-1].isoformat(),
        }]
        write('x/archive/%s/index.html' % mk, page('/x/archive/%s/' % mk, title, desc, body, g, [('Home', '/'), ('X Archive', '/x/'), ('X posts by month', '/x/archive/'), (mname, '/x/archive/%s/' % mk)], tail_graph=[itemlist]))
        add_sm('x', '/x/archive/%s/' % mk, lm)
    rows = ''.join('<li><a href="/x/archive/%s/">%s</a> <span class="n">%s posts</span></li>' % (mk, datetime.date(int(mk[:4]), int(mk[5:]), 1).strftime('%B %Y'), format(counts[mk], ',')) for mk, _ in keep_months)
    total = sum(counts.values())
    title = 'The X Archive by Month: Every @TheRubberDuck79 Post'
    desc = clip('Every original post by The Rubber Duck (@TheRubberDuck79) on X, %s to %s, by month with full text. %s posts in all, out of %s in the searchable archive.' % (
        datetime.date(int(keep_months[0][0][:4]), int(keep_months[0][0][5:]), 1).strftime('%B %Y'), datetime.date(int(keep_months[-1][0][:4]), int(keep_months[-1][0][5:]), 1).strftime('%B %Y'), format(total, ','), format(meta['n'], ',')))
    body = '<h1>The X Archive, by Month</h1><p class="lede">%s original posts and quote posts by @TheRubberDuck79, one page per month. Search all %s posts, including replies and reposts, in <a href="/x/">The X Archive</a>.</p><ul class="months">%s</ul>' % (format(total, ','), format(meta['n'], ','), rows)
    write('x/archive/index.html', page('/x/archive/', title, desc, body, [], [('Home', '/'), ('X Archive', '/x/'), ('X posts by month', '/x/archive/')],
                    extra_head='<link rel="alternate" type="application/atom+xml" title="The Rubber Duck X Archive" href="https://therubberduck.net/x/feed.xml">\n'))
    add_sm('x', '/x/archive/', lm)
    return total, len(keep_months)


def library_provenance(title, desc):
    """JSON-LD-only source fields for a library PDF. Does not change visible page text."""
    extra = {}
    blob = ' '.join(filter(None, [title or '', desc or '']))
    urls = re.findall(r'https?://[^\s<>"\')]+', blob)
    if urls:
        extra['isBasedOn'] = urls[0].rstrip('.,;)')
    ym = re.search(r'\(((?:19|20)\d{2})\)', title or '')
    if ym:
        extra['datePublished'] = ym.group(1)
    if re.search(r'\bFBI Records\b', title or '') or (re.search(r'\bFBI\b', title or '') and 'Epstein' in (title or '')):
        extra['creator'] = {'@type': 'Organization', 'name': 'Federal Bureau of Investigation'}
    elif re.search(r'State Dept', title or ''):
        extra['creator'] = {'@type': 'Organization', 'name': 'U.S. Department of State'}
    elif 'Department of the Army' in (desc or '') or re.search(r'^FM \d', title or ''):
        extra['creator'] = {'@type': 'Organization', 'name': 'U.S. Department of the Army'}
    elif 'US Army War College' in (desc or '') or 'Strategic Studies Institute' in (desc or ''):
        extra['creator'] = {'@type': 'Organization', 'name': 'Strategic Studies Institute, U.S. Army War College'}
    elif '7th Psychological Operations Group' in (desc or ''):
        extra['creator'] = {'@type': 'Organization', 'name': '7th Psychological Operations Group'}
    return extra

# ---------------------------------------------------------------- 3. SCIF library
def slugify(s):
    s = re.sub(r'\.pdf$', '', s, flags=re.I)
    s = re.sub(r'[^a-zA-Z0-9]+', '-', s).strip('-').lower()
    return s[:80].strip('-') or 'doc'

def build_library():
    h = open('pdfs.html', encoding='utf-8').read()
    docs = json.loads(re.search(r'var DOCS = (\[.*?\]);\n', h, re.S).group(1))
    lm = git_date('pdfs.html')
    used = set(); topics = OrderedDict()
    # tools/library-slugs.json freezes each catalog id's URL slug so retitling a document (tools/scif-labels.json) never moves its page.
    _fz = os.path.join(ROOT, 'tools', 'library-slugs.json')
    frozen = json.load(open(_fz, encoding='utf-8')) if os.path.exists(_fz) else {}
    used.update(frozen.values())
    for d in docs:
        if d['id'] in frozen:
            d['slug'] = frozen[d['id']]
        else:
            s = slugify(d.get('title') or d['name'])
            base = s; k = 2
            while s in used: s = '%s-%d' % (base, k); k += 1
            used.add(s); d['slug'] = s
        # Group typo/duplicate shelves together on the index only; item pages keep the original topic label.
        _topic = {'Epstein': 'EPSTEIN', 'Q': 'Q DROPS'}.get(d.get('topic') or 'Other', d.get('topic') or 'Other')
        topics.setdefault(_topic, []).append(d)
    # Real document names (work order step 6): tools/library-names.json maps catalog id -> the name read from the PDF itself
    # (JSTOR cover page, report cover, PDF metadata or page 1 text; the 'source' field says which). Slugs/URLs above are
    # computed from the original title first, so no URL changes. Rollback: delete tools/library-names.json and re-run --only library.
    _names = os.path.join(ROOT, 'tools', 'library-names.json')
    names = json.load(open(_names, encoding='utf-8')) if os.path.exists(_names) else {}
    for d in docs:
        nm = names.get(d['id'])
        if nm:
            d['title'] = nm['title']; d['about'] = nm['about']
    for d in docs:
        url = '/library/%s/' % d['slug']
        # Some DOCS entries are already %-encoded and a few are full https URLs (media host).
        # Full URLs are used as is; everything else is decoded once, then encoded once.
        if re.match(r'https?://', d['file']):
            pdf_q = pdf_abs = d['file']
        else:
            pdf = '/' + __import__('urllib.parse').parse.unquote(d['file']).lstrip('/')
            pdf_q = '/'.join(__import__('urllib.parse').parse.quote(x) for x in pdf.split('/'))
            pdf_abs = SITE + pdf_q
        thumb = ('/' + d['thumb'].lstrip('/')) if d.get('thumb') else ''
        thumb_q = '/'.join(__import__('urllib.parse').parse.quote(x) for x in thumb.split('/')) if thumb else ''
        size = ('%d KB' % max(1, round(d['bytes'] / 1024))) if d['mb'] < 0.1 else '%.1f MB' % d['mb']
        title = '%s (PDF)' % d['title']
        desc = clip('%s %s Read or download: %s pages, %s.' % (d['title'] + ('' if d['title'].endswith(('.', '?', '!')) else '.'), d.get('about') or d.get('desc', ''), d.get('pages', '?'), size), 158)
        # Resized WebP copies of the same first-page render (w240/ and w480/ beside the PNG) for the 240px thumb; the PNG stays for og:image and pdfs.html.
        _wq = lambda w: thumb_q.rsplit('/', 1)[0] + '/w%d/' % w + re.sub(r'\.png$', '.webp', thumb_q.rsplit('/', 1)[1])
        if thumb and thumb.endswith('.png') and os.path.exists(os.path.join(ROOT, thumb.lstrip('/').rsplit('/', 1)[0], 'w480', thumb.rsplit('/', 1)[1][:-4] + '.webp')):
            img = '<img class="thumb" src="%s" srcset="%s 240w, %s 480w" sizes="240px" alt="First page of %s" width="240" height="310" loading="lazy" decoding="async">' % (_wq(480), _wq(240), _wq(480), E(d['title']))
        else:
            img = '<img class="thumb" src="%s" alt="First page of %s" width="240" height="310" loading="lazy" decoding="async">' % (thumb_q, E(d['title'])) if thumb else ''
        body = ('<h1>%s</h1><div class="doc">%s<div><p class="lede">%s</p><dl class="facts"><dt>Topic</dt><dd>%s</dd><dt>Pages</dt><dd>%s</dd><dt>Size</dt><dd>%s</dd><dt>File</dt><dd>%s</dd><dt>Catalog no.</dt><dd>%s</dd></dl>'
                '<p class="cta"><a class="btn" href="%s">Read or download this PDF (%s, %s)</a> <a href="/pdfs.html">Search every document in SCI[F]</a></p></div></div>'
                % (E(d['title']), img, E(d.get('about') or d.get('desc', '')), E(d.get('topic', '')), E(d.get('pages', '')), size, E(d['name']), E(d['id']), pdf_q,
                   ('1 page' if str(d.get('pages')) == '1' else '%s pages' % E(d.get('pages', '?'))), size))
        _shelf = {'Epstein': 'EPSTEIN', 'Q': 'Q DROPS'}.get(d.get('topic') or 'Other', d.get('topic') or 'Other')
        rel = [x for x in topics[_shelf] if x is not d][:12]
        if rel:
            body += '<h2>More on %s</h2><ul class="list">%s</ul>' % (E(d.get('topic')), ''.join('<li><a href="/library/%s/">%s</a></li>' % (x['slug'], E(x['title'])) for x in rel))
        g = [{'@type': 'DigitalDocument', 'name': d['title'], 'description': d.get('about') or d.get('desc', ''), 'url': SITE + url, 'encodingFormat': 'application/pdf',
              **({'keywords': d['kw']} if d.get('kw') else {}),
              'numberOfPages': d.get('pages'), 'contentSize': size, 'about': d.get('topic'),
              'provider': {'@id': ORG_ID},
              'associatedMedia': {'@type': 'MediaObject', 'contentUrl': pdf_abs, 'encodingFormat': 'application/pdf'},
              **({'thumbnailUrl': SITE + thumb_q, 'image': SITE + thumb_q} if thumb else {})}]
        g[0].update(library_provenance(d['title'], d.get('about') or d.get('desc', '')))
        write('library/%s/index.html' % d['slug'], page(url, title, desc, body, g, [('Home', '/'), ('SCI[F]', '/pdfs.html'), ('PDF library', '/library/'), (d['title'], url)],
              og_image=(SITE + thumb_q) if thumb else SHARE, signup=True))
        add_sm('library', url, lm, images=[(SITE + thumb_q, d['title'])] if thumb else [])
    secs = ''.join('<h2>%s</h2><ul class="list">%s</ul>' % (E(t), ''.join('<li><a href="/library/%s/">%s</a> <span class="n">%s pages</span></li>' % (d['slug'], E(d['title']), d.get('pages', '?')) for d in ds)) for t, ds in topics.items())
    title = 'SCI[F] Library: %d PDFs' % len(docs)
    desc = clip('%d public documents and books to read or download: PSYOP doctrine, Q drops, the Epstein files and more, grouped by topic, each with a summary.' % len(docs))
    body = '<h1>SCI[F] Library</h1><p class="lede">%d documents, grouped by topic. Each has its own page with a summary. Search and read them all in <a href="/pdfs.html">SCI[F]</a>.</p>%s' % (len(docs), secs)
    write('library/index.html', page('/library/', title, desc, body, [{'@type': 'CollectionPage', '@id': SITE + '/library/#collection', 'url': SITE + '/library/', 'name': title, 'description': desc, 'isPartOf': {'@id': SITE_ID}, 'inLanguage': 'en', 'breadcrumb': {'@id': SITE + '/library/#crumbs'}}], [('Home', '/'), ('SCI[F]', '/pdfs.html'), ('PDF library', '/library/')], signup=True))
    add_sm('library', '/library/', lm)
    return len(docs)

# ---------------------------------------------------------------- 4. videos
def video_ld(v, url, desc):
    o = {'@type': 'VideoObject', '@id': SITE + url + '#video', 'name': v['t'], 'description': clip(desc, 2000) or v['t'],
         'thumbnailUrl': [v['th'] if v['th'].startswith('http') else SITE + v['th']], 'uploadDate': ts_iso(v['ts']),
         'publisher': {'@id': ORG_ID}, 'url': SITE + url}
    if v.get('e'): o['embedUrl'] = v['e']
    if v.get('mediaUrl'): o['contentUrl'] = v['mediaUrl']
    dur = iso_dur(v.get('dur') or v.get('len'))
    if dur: o['duration'] = dur
    if isinstance(v.get('vn'), int) and v['vn'] > 0:
        o['interactionStatistic'] = {'@type': 'InteractionCounter', 'interactionType': {'@type': 'WatchAction'}, 'userInteractionCount': v['vn']}
    return o

def build_videos():
    h = open('videos.html', encoding='utf-8').read()
    allv = json.loads(re.search(r'const ALL = (\[.*?\]);\n', h, re.S).group(1))
    # The local-archive features (data/video-room-local.json) are left out on purpose: they have
    # placeholder dates, a generic poster and filename-based notes, and many are third-party films.
    vids = [v for v in allv if not v.get('rp')]
    seen = set(); out = []
    for v in vids:
        if v['id'] in seen: continue
        seen.add(v['id']); out.append(v)
    lm = git_date('videos.html')
    out.sort(key=lambda v: -int(v.get('ts') or 0))
    for v in out:
        url = '/watch/%s/' % v['id']
        desc_full = v.get('desc') or v['t']
        when = (datetime.datetime.fromtimestamp(int(v['ts']), ET).strftime('%B %-d, %Y') if v.get('source') != 'local' else '')
        title = '%s%s' % (v['t'], ' (Video)' if not v.get('live') else ' (Livestream)')
        desc = clip('%s%s' % ((v['t'] + ': ') if not desc_full.startswith(v['t']) else '', desc_full))
        if desc_full.strip() == v['t'].strip():
            # No description beyond the title: give search a factual one built from the date and length (metadata only; page text unchanged).
            desc = clip('%s%s Video%s%s in The Rubber Duck Drive-In archive.' % (v['t'].strip(), '' if v['t'].strip().endswith(('.', '!', '?')) else '.', (' posted ' + when) if when else '', (' (' + v['dur'] + ')') if v.get('dur') else ''), 158)
        th = v['th'] if v['th'].startswith('http') else SITE + v['th']
        if v.get('e'):
            player = '<div class="player"><iframe src="%s" title="%s" allowfullscreen allow="autoplay; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' % (E(v['e']), E(v['t']))
        elif v.get('mediaUrl'):
            player = '<div class="player"><video controls preload="none" poster="%s" src="%s"></video></div>' % (E(th), E(v['mediaUrl']))
        else:
            player = ''
        facts = '<p class="meta">%s%s%s</p>' % ((when + ' &middot; ') if when else '', ('Length ' + E(v['dur'])) if v.get('dur') else '', (' &middot; ' + E(v['v']) + ' views on Rumble') if v.get('v') else '')
        links = '<ul class="links"><li><a href="/videos.html#v=%s">Watch at The Rubber Duck Drive-In</a></li>%s</ul>' % (E(v['id']), ('<li><a href="%s" rel="noopener" target="_blank">Watch on Rumble</a></li>' % E(v['u'])) if 'rumble.com' in (v.get('u') or '') else '')
        body = '<h1>%s</h1>%s%s<div class="text">%s</div>%s' % (E(v['t']), player, facts, linkify(desc_full), links)
        write('watch/%s/index.html' % v['id'], page(url, title, desc, body, [video_ld(v, url, desc_full)], [('Home', '/'), ('Video Room', '/videos.html'), ('All videos', '/watch/'), (clip(v['t'], 60), url)],
              og_image=th, og_type='video.other'))
        vid_sm = {'thumb': th, 'title': v['t'], 'desc': clip(desc_full, 2000) or v['t'], 'player': v.get('e') or '', 'content': v.get('mediaUrl') or '',
                  'dur': None, 'date': ts_iso(v['ts'])}
        add_sm('media', url, lm, videos=[vid_sm] if (vid_sm['player'] or vid_sm['content']) else [])
    rows = ''.join('<li><a href="/watch/%s/">%s</a> <span class="n">%s%s</span></li>' % (v['id'], E(v['t']), E(v.get('dur', '')), (' &middot; ' + datetime.datetime.fromtimestamp(int(v['ts']), ET).strftime('%b %-d, %Y')) if v.get('source') != 'local' else '') for v in out)
    title = 'Videos and Livestreams: All %d Features' % len(out)
    desc = clip('Every video and livestream in The Rubber Duck Drive-In: %d features, each with its own page, a summary, the player and a link to Rumble.' % len(out))
    body = '<h1>All Videos and Livestreams</h1><p class="lede">%d features, newest first. Watch them the fun way at <a href="/videos.html">The Rubber Duck Drive-In</a>.</p><ul class="list">%s</ul>' % (len(out), rows)
    write('watch/index.html', page('/watch/', title, desc, body, [{'@type': 'CollectionPage', '@id': SITE + '/watch/#collection', 'url': SITE + '/watch/', 'name': title, 'description': desc, 'isPartOf': {'@id': SITE_ID}, 'inLanguage': 'en', 'breadcrumb': {'@id': SITE + '/watch/#crumbs'}}], [('Home', '/'), ('Video Room', '/videos.html'), ('All videos', '/watch/')], og_image=SITE + '/assets/trd/img/share-videos.jpg'))
    add_sm('media', '/watch/', lm)
    return len(out)

def build_listen():
    h = open('listening-room.html', encoding='utf-8').read()
    D = json.loads(re.search(r'const DATA = (\{.*?\});\n', h, re.S).group(1))
    SER = {s['k']: s['name'] for s in D['series']}
    lm = git_date('listening-room.html')
    vols = []; seen = set()
    for v in D['vols']:
        if v['id'] in seen: continue
        seen.add(v['id']); vols.append(v)
    base_n = collections.Counter('%s, %s' % (v['t'], v.get('ds') or v.get('d')) for v in vols)
    for v in vols:
        url = '/listen/%s/' % v['id']
        mn = v.get('min') or {}
        summ = mn.get('sum') or v.get('sum') or ''
        title = '%s, %s' % (v['t'], v.get('ds') or v.get('d'))
        if base_n[title] > 1 and v.get('lenl'): title += ' (%s)' % v['lenl']   # same show twice on one day: keep titles unique
        desc = clip('%s (%s, %s). %s' % (v['t'], v.get('d'), 'Rumble' if v['src'] == 'rumble' else 'X Space', summ))
        player = ''
        if v.get('embed'):
            player = '<div class="player"><iframe src="%s" title="%s" allowfullscreen allow="autoplay; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' % (E(v['embed']), E(v['t']))
        facts = '<dl class="facts"><dt>Date</dt><dd>%s</dd><dt>Series</dt><dd>%s</dd><dt>Source</dt><dd>%s</dd>%s%s%s</dl>' % (
            E(v.get('d')), E(SER.get(v.get('ser'), '')), 'Rumble' if v['src'] == 'rumble' else 'X Space', ('<dt>Length</dt><dd>%s</dd>' % E(v['lenl'])) if v.get('len') else '',
            ('<dt>Host</dt><dd>%s</dd>' % E(v['host'])) if v.get('host') else '', ('<dt>Topics</dt><dd>%s</dd>' % E(', '.join(v.get('topics') or []))) if v.get('topics') else '')
        mins = ''
        if mn.get('tops'):
            mins = '<h2>Minutes</h2>' + (('<p class="meta">%s</p>' % E(mn['att'])) if mn.get('att') else '') + '<ol class="minutes">' + ''.join(
                '<li><b>%s %s</b><p>%s</p></li>' % (E(t.get('at', '')), E(t.get('t', '')), E(t.get('x', ''))) for t in mn['tops']) + '</ol>'
            if mn.get('closing'): mins += '<p>%s</p>' % E(mn['closing'])
            if v.get('note'): mins += '<p class="meta">%s</p>' % E(v['note'])
        if mn.get('bul'):
            mins = '<h2>What to know</h2><ul>' + ''.join('<li>%s</li>' % E(b) for b in mn['bul']) + '</ul>' + mins
        if v.get('clips'):
            mins += '<h2>Clips from this Space</h2>' + ''.join(
                '<figure><video controls preload="none" playsinline width="420" poster="%s" src="%s"></video><figcaption>%s (%s, starts at %s in the replay)</figcaption></figure>' % (
                    E(c['p']), E(c['v']), E(c['t']), E(c['len']), E(c['at'])) for c in v['clips'])
        links = '<ul class="links"><li><a href="/listening-room.html#vol=%s">Take it down from the shelf in The Listening Room</a></li><li><a href="%s" rel="noopener" target="_blank">%s</a></li></ul>' % (
            E(v['id']), E(v['url']), 'Listen on Rumble' if v['src'] == 'rumble' else 'Open the Space on X')
        body = '<h1>%s</h1><p class="meta">%s</p>%s<p class="lede">%s</p>%s%s%s' % (E(v['t']), E(v.get('orig', '')), player, E(summ), facts, mins, links)
        g = []
        if v['src'] == 'rumble' and v.get('embed') and v.get('th'):
            vv = {'t': v['t'], 'e': v['embed'], 'th': v['th'], 'ts': v['ts'], 'len': v.get('len'), 'vn': int(v['views']) if str(v.get('views', '')).isdigit() else 0}
            g.append(video_ld(vv, url, summ))
        else:
            g.append({'@type': 'CreativeWork', 'name': v['t'], 'description': summ, 'dateCreated': ts_iso(v['ts']), 'url': SITE + url, 'sameAs': v['url'], 'author': {'@id': ORG_ID}})
        th = v['th'] if v.get('th') else SITE + '/assets/trd/img/share-listening.jpg'
        write('listen/%s/index.html' % v['id'], page(url, title, desc, body, g, [('Home', '/'), ('Listening Room', '/listening-room.html'), ('All volumes', '/listen/'), (clip(title, 60), url)],
              og_image=th, og_type='video.other' if v['src'] == 'rumble' else 'article'))
        vids = []
        if v['src'] == 'rumble' and v.get('embed') and v.get('th'):
            vids = [{'thumb': v['th'], 'title': v['t'], 'desc': clip(summ, 2000) or v['t'], 'player': v['embed'], 'content': '', 'date': ts_iso(v['ts'])}]
        add_sm('media', url, lm, videos=vids)
    by = OrderedDict((k, []) for k in SER)
    for v in vols: by.setdefault(v.get('ser'), []).append(v)
    secs = ''.join('<h2>%s</h2><ul class="list">%s</ul>' % (E(SER.get(k, k)), ''.join('<li><a href="/listen/%s/">%s</a> <span class="n">%s &middot; %s</span></li>' % (v['id'], E(v['t']), E(v.get('ds', '')), 'Rumble' if v['src'] == 'rumble' else 'X Space') for v in vs)) for k, vs in by.items() if vs)
    title = 'X Spaces and Shows: All %d Listening Room Volumes' % len(vols)
    desc = clip('Every X Space and Rumble show with The Rubber Duck in The Listening Room: %d volumes by series, each with a written summary and minutes.' % len(vols))
    body = '<h1>X Spaces and Shows</h1><p class="lede">%d conversations, shelved by series. Each has its own page with a summary. Listen the fun way in <a href="/listening-room.html">The Listening Room</a>.</p>%s' % (len(vols), secs)
    write('listen/index.html', page('/listen/', title, desc, body, [{'@type': 'CollectionPage', '@id': SITE + '/listen/#collection', 'url': SITE + '/listen/', 'name': title, 'description': desc, 'isPartOf': {'@id': SITE_ID}, 'inLanguage': 'en', 'breadcrumb': {'@id': SITE + '/listen/#crumbs'}}], [('Home', '/'), ('Listening Room', '/listening-room.html'), ('All volumes', '/listen/')], og_image=SITE + '/assets/trd/img/share-listening.jpg'))
    add_sm('media', '/listen/', lm)
    return len(vols)

# ---------------------------------------------------------------- 5. merch
def parse_merch():
    h = open('merch.html', encoding='utf-8').read()
    items = []
    for m in re.finditer(r'<article class="item([^"]*)" data-slug="([^"]+)"[^>]*>(.*?)</article>', h, re.S):
        cls, slug, b = m.group(1), m.group(2), m.group(3)
        g = lambda p: (re.search(p, b, re.S).group(1).strip() if re.search(p, b, re.S) else '')
        name = html.unescape(re.sub('<[^>]+>', '', g(r'<span class="nm">(.*?)</span>')))
        price = g(r'class="amt">\$([0-9.]+)')
        ship = g(r'<td class="amt">\$[0-9.]+</td><td>\$([0-9.]+)</td>')
        img = g(r'<img src="([^"]+)"')
        alt = html.unescape(g(r'<img src="[^"]+" alt="([^"]*)"'))
        buy = g(r'<a class="buy" href="([^"]+)"')
        bio = [(html.unescape(re.sub('<[^>]+>', '', a)), html.unescape(re.sub('<[^>]+>', '', c))) for a, c in re.findall(r'<li><b>(.*?)</b><span>(.*?)</span></li>', g(r'<ul class="bio">(.*?)</ul>'))]
        shipin = html.unescape(g(r'<p class="bk-ship">(.*?)</p>'))
        colors = [html.unescape(c) for c in re.findall(r'<option value="([^"]+)" data-img=', b)]
        # special-order colors (umbrella rule, tools/umbrella_lineup.py): <option ... data-special="1"> in the card's color picker
        special_colors = [html.unescape(c) for c, a in re.findall(r'<option value="([^"]+)" data-img=("[^>]*)>', b) if 'data-special="1"' in a]
        sizes = [(a, l, int(p)) for a, l, p in re.findall(r'<option value="([^"]+)" data-link="([^"]+)" data-price="(\d+)"', b)]
        special = dict(re.findall(r'<option value="([^"]+)" data-link="[^"]+" data-price="\d+" data-special-link="([^"]+)"', b))
        # hat listings (Oct 26 2026): every swatch on the card = (label, image key, special?, swatch colors) + the special-order link
        swatches = [(html.unescape(c), k, bool(sp), a, z) for c, k, sp, a, z in re.findall(
            r'<button type="button" class="sw(?: on)?" data-color="([^"]+)" data-img="([^"]+)"( data-special="1")?[^>]*style="--sa:([^;]+);--sb:([^"]+)"', b)]
        special_base = g(r'<a class="buy"[^>]*data-special-base="([^"]+)"')
        # the fixed SIZE (the card's "Size" line), not the first fixed line (which is the color on one-color items: mug "White")
        fix = html.unescape(re.sub('<[^>]+>', '', g(r'<span class="lbl">Size</span>\s*<p class="fix">(.*?)</p>')))
        items.append({'slug': slug, 'signed': 'signed' in cls, 'name': name, 'price': price, 'ship': ship, 'img': img, 'alt': alt, 'buy': buy,
                      'bio': bio, 'shipin': shipin, 'colors': colors, 'sizes': sizes, 'fix': fix, 'special': special,
                      'special_colors': special_colors, 'swatches': swatches, 'special_base': special_base})
    return items

def card_photo(src):
    """A store card image made only to fill the card frame (store-img/demo/*_card.jpg, the Red Pill Tee) -> the photo itself (*_mock.jpg)."""
    return re.sub(r'(store-img/demo/[^"]+)_(card|front)\.jpg$', r'\1_mock.jpg', src)

def page_photo(src):
    """A card-sized store photo (store-img/*-800.jpg, e.g. the Koozie 6-Pack, Oct 26 2026) -> its full-size version for the listing page,
    og:image, Product JSON-LD and sitemaps, when that file exists (store-img/*.jpg without -800)."""
    big = re.sub(r'-800\.jpg$', '.jpg', src)
    return big if big != src and os.path.exists(big.lstrip('/')) else src

def product_ld(it, url):
    desc = '%s from Rubber Duck Merch & Exchange Mall by The Rubber Duck. %s.' % (it['name'], '; '.join('%s: %s' % b for b in it['bio']))
    if it['signed']: desc += ' Hand-signed and numbered out of 500.'
    ship = {'@type': 'OfferShippingDetails', 'shippingRate': {'@type': 'MonetaryAmount', 'value': it['ship'], 'currency': 'USD'},
            'shippingDestination': {'@type': 'DefinedRegion', 'addressCountry': 'US'}} if it['ship'] else None
    def offer(price, link, name=None):
        o = {'@type': 'Offer', 'url': link or (SITE + url), 'price': price, 'priceCurrency': 'USD', 'availability': 'https://schema.org/MadeToOrder',
             'itemCondition': 'https://schema.org/NewCondition', 'seller': {'@id': ORG_ID}}
        if name: o['name'] = name
        if ship: o['shippingDetails'] = ship
        return o
    if it['sizes']:
        offers = [offer('%.2f' % (p / 100), l, 'Size ' + s) for s, l, p in it['sizes']]
    else:
        offers = offer('%.2f' % float(it['price']), it['buy'])
    imgs = [SITE + '/' + page_photo(card_photo(it['img'])).lstrip('/')]
    return {'@type': 'Product', '@id': SITE + url + '#product', 'name': it['name'], 'description': desc, 'sku': 'TRD-' + it['slug'],
            'image': imgs, 'brand': {'@type': 'Brand', 'name': 'The Rubber Duck'}, 'url': SITE + url, 'offers': offers,
            **({'color': ', '.join(it['colors'])} if it['colors'] else {})}

def build_shop():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from shop_demo_media import demo_block, gallery_block, gallery_images, order_block, promise_block, sig_preview, sig_example_block, hat_order_block
    import umbrella_lineup as U
    items = parse_merch()
    lm = git_date('merch.html')
    for it in items:
        url = '/shop/%s/' % it['slug']
        img = '/' + page_photo(it['img']).lstrip('/')
        webp = re.sub(r'\.jpg$', '.webp', img)
        price_txt = '$' + it['price'] + (' and up' if it['sizes'] and len(set(p for _, _, p in it['sizes'])) > 1 else '')
        title = '%s, %s | Rubber Duck Merch & Exchange Mall' % (it['name'], price_txt)
        desc = clip('%s from The Rubber Duck, %s plus $%s US shipping. %s%s Made to order. %s.' % (it['name'], price_txt, it['ship'],
                    '; '.join('%s: %s' % b for b in it['bio'][:3]) + '.', ' Hand-signed and numbered out of 500.' if it['signed'] else '', it['shipin'] or 'Ships in 3 to 8 business days'))
        sizes = ''
        bio = it['bio']
        if it['sizes']:   # the per-size price row replaces the card's own "Sizes" line (no duplicate Sizes row)
            bio = [(x, y) for x, y in bio if x not in ('Size', 'Sizes')]
            sizes = '<dt>Sizes</dt><dd>%s</dd>' % ', '.join('%s $%s' % (s, ('%.2f' % (p / 100)).rstrip('0').rstrip('.')) for s, _, p in it['sizes'])
        elif it['fix'] and not any(x in ('Size', 'Sizes', 'Fit', 'Fits') for x, _ in bio):
            sizes = '<dt>Size</dt><dd>%s</dd>' % E(it['fix'])
        sp_ship = U.SPECIAL_SHIP.get(it['slug']) if it['special_colors'] else None
        ship_txt = '$' + it['ship'] + ('; special orders $%s' % sp_ship if sp_ship and sp_ship != it['ship'] else '')
        facts = '<dl class="facts"><dt>Price</dt><dd>%s</dd><dt>US shipping</dt><dd>%s</dd>%s%s%s</dl>' % (
            E(price_txt), E(ship_txt), ''.join('<dt>%s</dt><dd>%s</dd>' % (E(a), E(c)) for a, c in bio), sizes,
            (('<dt>Colors</dt><dd>%s</dd>' % E(', '.join(c for c in it['colors'] if c not in it['special_colors']))) +
             ('<dt>Special order</dt><dd>%s (up to 7 extra days)</dd>' % E(', '.join(it['special_colors'])) if it['special_colors'] else '')) if it['colors'] else '')
        # Listings with a color gallery (tools/shop_demo_media.py GALLERY) show it full width as the main photo, in place of the square store photo.
        gal, gimgs = gallery_block(it['slug']), gallery_images(it['slug'])
        order = order_block(it['slug'], [(z, l, c, it['special'].get(z)) for z, l, c in it['sizes']]) if gal else ''
        hat = hat_order_block(it['slug'], it) if not gal else ''   # hat listings: color picker + the right Stripe link per color
        order = order or hat
        pic = ('<picture><source srcset="%s" type="image/webp"><img class="prod" src="%s" alt="%s" width="800" height="800" decoding="async"></picture>'
               % (E(webp), E(img), E(it['alt'] or it['name']))) if not gal else ''
        body = ('<h1>%s</h1>%s<div class="doc%s%s">%s<div>'
                '<p class="lede">%s%s</p>%s%s'
                '<p class="meta">%s. Made to order and paid securely through Stripe.</p></div></div>'
                % (E(it['name']), gal, ' tg-doc' if gal else '', ' ho-doc' if hat else '', pic, E(it['name']), ', signed and numbered by hand out of 500.' if it['signed'] else ' from Rubber Duck Merch & Exchange Mall.',
                   sig_preview(it['slug']) + facts, order or '<p class="cta"><a class="btn" href="/merch.html">Choose color and size in the store</a> <a href="%s" rel="noopener">Buy now through Stripe</a></p>' % E(it['buy']),
                   E(it['shipin'] or 'Ships in 3 to 8 business days')))
        # the umbrella special-order promise, on every listing (tools/umbrella_lineup.py)
        # signed listings: the example photo of the hand-written number + signature (tools/shop_demo_media.py SIG_EXAMPLE)
        body += sig_example_block(it['slug'])
        body += promise_block(it['slug'], it['special_colors'], it['signed'], bool(gal))
        body += demo_block(it['slug'])
        others = [o for o in items if o is not it]
        body += '<h2>More from Rubber Duck Merch & Exchange Mall</h2><ul class="list">%s</ul>' % ''.join('<li><a href="/shop/%s/">%s</a> <span class="n">$%s</span></li>' % (o['slug'], E(o['name']), o['price']) for o in others)
        ld = product_ld(it, url)
        if gimgs:
            ld['image'] = [SITE + u for u, _ in gimgs] + [u for u in ld['image'] if u not in [SITE + g for g, _ in gimgs]]
        og = SITE + (gimgs[0][0] if gimgs else img)
        write('shop/%s/index.html' % it['slug'], page(url, title, desc, body, [ld],
              [('Home', '/'), ('Rubber Duck Merch & Exchange Mall', '/merch.html'), (it['name'], url)], og_image=og, og_type='product'))
        add_sm('shop', url, lm, images=[(SITE + u, a) for u, a in gimgs] or [(SITE + img, it['name'])])
    return items

def build_soon():
    # Premium line, coming soon: pages + merch.html section, no prices or checkout (tools/premium_soon.py)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from premium_soon import build_soon as _bs
    _bs(page, write, add_sm, SITE, git_date('tools/premium_soon.py'))

def build_book():
    url = '/book/anon-mission/'
    title = 'anon mission, Volume 1: All You Need to Know About Q ($19.99 PDF)'
    desc = 'anon mission or all you need to know about q - and how they made you afraid to ask. Volume 1 of the book by The Rubber Duck, a polished printable PDF, $19.99 on Gumroad.'
    body = ('<h1>anon mission, Volume 1</h1><div class="doc"><picture><img class="prod" src="/assets/trd/img/anon-mission-book-face@2x.webp" alt="The cover of anon mission, Volume 1, by The Rubber Duck" width="560" height="872" decoding="async"></picture><div>'
            '<p class="lede"><b>anon mission</b> or <i>all you need to know about q - and how they made you afraid to ask</i>. A polished, printable PDF by The Rubber Duck.</p>'
            '<dl class="facts"><dt>Price</dt><dd>$19.99</dd><dt>Format</dt><dd>PDF, printable</dd><dt>Author</dt><dd>The Rubber Duck</dd><dt>Sold through</dt><dd>Gumroad</dd></dl>'
            '<p class="cta"><a class="btn" href="%s" rel="noopener">Get your copy on Gumroad, $19.99</a></p>'
            '<p>Want the background first? Read every drop in <a href="/ledger.html">The Q-drop Ledger</a> or <a href="/drops/">by month</a>, see <a href="/process.html">how a drop was worked</a>, and browse the <a href="/library/">SCI[F] library</a>.</p></div></div>') % GUMROAD
    write('book/anon-mission/index.html', page(url, title, desc, body, [book_ld()], [('Home', '/'), ('anon mission, Volume 1', url)],
          og_image=SITE + '/assets/trd/img/anon-mission-book-face@2x.webp', og_type='book'))
    add_sm('shop', url, TODAY, images=[(SITE + '/assets/trd/img/anon-mission-book-face@2x.webp', 'anon mission, Volume 1')])

# ---------------------------------------------------------------- 6. existing room pages: head only
ROOMS = OrderedDict([
    ('index.html', {'path': '/', 'title': 'The Rubber Duck&trade; | Q Drops Archive, Videos, X Spaces, Merch and Books',
                    'desc': 'Welcome, curious minds. The Rubber Duck\'s open archive of the Q era: every Q drop, videos, X Spaces, PDFs, memes and 100,000+ Twitter/X posts, plus Rubber Duck Merch & Exchange Mall and the book anon mission.',
                    'crumbs': [('Home', '/')], 'img': '/images/brand/social-default-20261030.png'}),
    ('ledger.html', {'path': '/ledger.html', 'title': None, 'desc': None, 'crumbs': [('Home', '/'), ('The Q-drop Ledger', '/ledger.html')], 'img': None}),
    ('Qdrops/index.html', {'path': '/Qdrops/', 'title': None, 'desc': None, 'crumbs': [('Home', '/'), ('Q Drop Archive', '/Qdrops/')], 'img': None}),
    ('videos.html', {'path': '/videos.html', 'title': 'Videos and Livestreams | The Rubber Duck&trade; Drive-In on Rumble', 'desc': None,
                     'crumbs': [('Home', '/'), ('Video Room', '/videos.html')], 'img': '/assets/trd/img/share-videos.jpg'}),
    ('listening-room.html', {'path': '/listening-room.html', 'title': None, 'desc': None, 'crumbs': [('Home', '/'), ('Listening Room', '/listening-room.html')], 'img': '/assets/trd/img/share-listening.jpg'}),
    ('memes.html', {'path': '/memes.html', 'title': None, 'desc': None, 'crumbs': [('Home', '/'), ('The Meme Dump', '/memes.html')], 'img': None}),
    ('pdfs.html', {'path': '/pdfs.html', 'title': 'SCI[F] | PDF Library on Q, PSYOP and Epstein | The Rubber Duck&trade;', 'desc': None,
                   'crumbs': [('Home', '/'), ('SCI[F]', '/pdfs.html')], 'img': None}),
    ('eo-library/index.html', {'path': '/eo-library/', 'title': None, 'desc': None, 'crumbs': [('Home', '/'), ('Executive Order Library', '/eo-library/')], 'img': '/eo-library/img/signing.jpg'}),
    ('scif/rooms/oss/index.html', {'path': '/scif/rooms/oss/', 'title': None, 'desc': None, 'crumbs': [('Home', '/'), ('SCI[F]', '/pdfs.html'), ('OSS Secret Room', '/scif/rooms/oss/')], 'img': None}),
    ('x/index.html', {'path': '/x/', 'title': 'The X Archive: Every @TheRubberDuck79 Post | The Rubber Duck&trade;', 'desc': None, 'crumbs': [('Home', '/'), ('X Archive', '/x/')], 'img': None}),
    ('album.html', {'path': '/album.html', 'title': None, 'desc': None, 'crumbs': [('Home', '/'), ('The Red Pill Album', '/album.html')], 'img': None}),
    ('merch.html', {'path': '/merch.html', 'title': 'Rubber Duck Merch & Exchange Mall | Signed Caps, Tees and Merch | The Rubber Duck&trade;',
                    'desc': 'The Rubber Duck merch store: caps, tees, mugs, patches and stickers from $5, plus signed caps and tees numbered by hand out of 500.',
                    'crumbs': [('Home', '/'), ('Rubber Duck Merch & Exchange Mall', '/merch.html')], 'img': None}),
    ('process.html', {'path': '/process.html', 'title': None, 'desc': None, 'crumbs': [('Home', '/'), ('The Process', '/process.html')], 'img': None}),
])
PRECONNECT = {
    '*': ['https://therubberduck.goatcounter.com', 'https://gc.zgo.at', 'https://www.googletagmanager.com', 'https://www.google-analytics.com'],
    'videos.html': ['https://hugh.cdn.rumble.cloud', 'https://rumble.com'],
    'listening-room.html': ['https://hugh.cdn.rumble.cloud'],
    'memes.html': ['https://memes.therubberduck.net'],
    'x/index.html': ['https://pbs.twimg.com'],
}
IMG_ALT = {'/images/brand/social-default-20261030.png': 'The Rubber Duck: Q drops archive. Search the drops. Read the record.',
           '/assets/trd/img/share-videos.jpg': 'The Rubber Duck Drive-In: a lit Now Showing marquee reading Videos and Livestreams above the screen, under a night sky with a full moon.',
           '/assets/trd/img/share-listening.jpg': 'The Listening Room: an open book on the reading desk under a green lamp, above a shelf of numbered leather volumes.'}
# Lossless WebP twins of the heaviest PNGs (pixel-identical), and the exact src strings to point at them.
WEBP_SWAPS = {
    'Qdrops/index.html': [('"../images/hero.png"', '"../images/hero.webp"'), ('"../images/drop-index.png"', '"../images/drop-index.webp"'), ('"../images/reading-room.png"', '"../images/reading-room.webp"')],
    'ledger.html': [('"images/hero.png"', '"images/hero.webp"'), ('"images/reading-room.png"', '"images/reading-room.webp"')],
}
PII = re.compile(r'[\w.+-]+@[\w-]+\.[a-z]{2,}|\(?\b\d{3}\)?[ .-]?\d{3}[ .-]\d{4}\b', re.I)
def ensure_webp():
    from PIL import Image
    for f in ['images/hero.png', 'images/drop-index.png', 'images/reading-room.png']:
        w = f[:-4] + '.webp'
        if not os.path.exists(w):
            Image.open(f).save(w, 'WEBP', lossless=True, quality=100, method=6, exact=True)
        a, b = Image.open(f).convert('RGBA'), Image.open(w).convert('RGBA')
        assert a.tobytes() == b.tobytes(), 'webp not pixel-identical: ' + w
ROBOTS_META = '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">'

def set_tag(h, pattern, new):
    return re.sub(pattern, lambda m: new, h, count=1, flags=re.I)

def room_extra(f, info, merch_items):
    url = SITE + info['path']
    g = []
    if f == 'index.html':
        g.append(book_ld())
        g.append({'@type': 'ItemList', 'name': 'Rooms at The Rubber Duck', 'itemListElement': [
            {'@type': 'SiteNavigationElement', 'position': i + 1, 'name': n, 'url': SITE + u} for i, (u, n) in enumerate([
                ('/videos.html', 'Video Room'), ('/listening-room.html', 'Listening Room'), ('/ledger.html', 'The Q-drop Ledger'), ('/memes.html', 'The Meme Dump'),
                ('/pdfs.html', 'SCI[F]'), ('/x/', 'Twitter / X Archive'), ('/album.html', 'Red Pill Album'), ('/merch.html', 'Rubber Duck Merch & Exchange Mall')])]})
    if f == 'merch.html':
        g.append({'@type': 'OnlineStore', '@id': SITE + '/merch.html#store', 'name': 'Rubber Duck Merch & Exchange Mall', 'url': url, 'parentOrganization': {'@id': ORG_ID}, 'brand': {'@type': 'Brand', 'name': 'The Rubber Duck'}})
        g.append({'@type': 'ItemList', 'name': 'Rubber Duck Merch & Exchange Mall', 'itemListElement': [
            {'@type': 'ListItem', 'position': i + 1, 'item': product_ld(it, '/shop/%s/' % it['slug'])} for i, it in enumerate(merch_items)]})
    if f == 'album.html':
        src = open('assets/trd/duckpod.js', encoding='utf-8').read()
        tracks = re.findall(r"\['(\d\d-[^']+)', '([^']+)', '(\d+:\d+)'\]", src)
        g.append({'@type': 'MusicAlbum', '@id': url + '#album', 'name': 'The Red Pill Album', 'byArtist': {'@type': 'MusicGroup', 'name': 'The Rubber Duck', 'sameAs': SAME_AS[:3]},
                  'datePublished': '2026-04-30', 'numTracks': len(tracks), 'image': SITE + '/images/opt/album-cover-card.jpg', 'url': url,
                  'sameAs': ['https://open.spotify.com/album/2zxmpLk7jYsvoEUAKTWbH4', 'https://music.apple.com/us/album/the-red-pill-album/1896233683'],
                  'track': [{'@type': 'MusicRecording', 'position': i + 1, 'name': html.unescape(t), 'duration': iso_dur(d), 'url': SITE + '/audio/' + s + '.mp3'} for i, (s, t, d) in enumerate(tracks)]})
    if f == 'eo-library/index.html':
        g.append({'@type': 'Dataset', '@id': url + '#dataset', 'name': 'The Executive Order Library: President Donald J. Trump',
                  'description': '518 official Federal Register executive orders signed by President Donald J. Trump, first term (220) and second term (296), with short summaries.',
                  'url': url, 'creator': {'@id': ORG_ID}, 'numberOfItems': 518,
                  'about': {'@type': 'Person', 'name': 'Donald J. Trump'}})
    if f in ('ledger.html', 'Qdrops/index.html'):
        g.append({'@type': 'Dataset', 'name': 'The Q-drop Ledger: every numbered Q drop, #1 to #4,966', 'description': 'Every numbered Q drop from %s to %s, in order, with dates and full text.' % (DROP_RANGE[0].strftime('%B %Y'), DROP_RANGE[1].strftime('%B %Y')),
                  'url': SITE + '/drops/', 'creator': {'@id': ORG_ID}, 'temporalCoverage': '%s/%s' % (DROP_RANGE[0].date().isoformat(), DROP_RANGE[1].date().isoformat()),
                  'distribution': {'@type': 'DataDownload', 'encodingFormat': 'application/javascript', 'contentUrl': SITE + '/data/drops.js'}})
    return g

def build_rooms(merch_items):
    for f, info in ROOMS.items():
        h = open(f, encoding='utf-8').read()
        h = re.sub(r'<!-- seo:begin -->.*?<!-- seo:end -->\n', '', h, flags=re.S)
        if f in ('index.html', 'ledger.html'): h = ensure_pwa_head(h)
        if info['title']:
            h = set_tag(h, r'<title>[^<]*</title>', '<title>%s</title>' % info['title'])
            h = set_tag(h, r'<meta property="og:title" content="[^"]*">', '<meta property="og:title" content="%s">' % info['title'])
            h = set_tag(h, r'<meta name="twitter:title" content="[^"]*">', '<meta name="twitter:title" content="%s">' % info['title'])
        if info['desc']:
            d = E(info['desc'])
            for p, t in [(r'<meta name="description" content="[^"]*">', '<meta name="description" content="%s">'),
                         (r'<meta property="og:description" content="[^"]*">', '<meta property="og:description" content="%s">'),
                         (r'<meta name="twitter:description" content="[^"]*">', '<meta name="twitter:description" content="%s">')]:
                h = set_tag(h, p, t % d)
        if info['img']:
            h = re.sub(r'(<meta property="og:image" content=")[^"]*(">)', r'\g<1>' + SITE + info['img'] + r'\2', h, count=1)
            h = re.sub(r'(<meta name="twitter:image" content=")[^"]*(">)', r'\g<1>' + SITE + info['img'] + r'\2', h, count=1)
            if info['img'] in IMG_ALT:
                h = re.sub(r'(<meta property="og:image:alt" content=")[^"]*(">)', lambda m: m.group(1) + E(IMG_ALT[info['img']]) + m.group(2), h, count=1)
                h = re.sub(r'(<meta name="twitter:image:alt" content=")[^"]*(">)', lambda m: m.group(1) + E(IMG_ALT[info['img']]) + m.group(2), h, count=1)
        for a, b in WEBP_SWAPS.get(f, []):
            h = h.replace(a, b)
        title = html.unescape(re.search(r'<title>([^<]*)</title>', h).group(1))
        desc = html.unescape((re.search(r'<meta name="description" content="([^"]*)"', h) or re.search(r'()', '')).group(1))
        url = SITE + info['path']
        bc = crumbs(info['crumbs']); bc['@id'] = url + '#crumbs'
        ptype = 'CollectionPage' if f not in ('index.html', 'process.html') else ('WebPage' if f == 'index.html' else 'Article')
        wp = {'@type': ptype, '@id': url + '#page', 'url': url, 'name': title, 'description': desc, 'isPartOf': {'@id': SITE_ID}, 'publisher': {'@id': ORG_ID},
              'inLanguage': 'en', 'breadcrumb': {'@id': url + '#crumbs'}}
        if f == 'process.html': wp.update({'headline': title[:110], 'author': {'@id': ORG_ID}, 'image': SHARE})
        if f == 'index.html': wp['about'] = {'@id': ORG_ID}
        graph = [org(), website(), wp, bc] + room_extra(f, info, merch_items)
        pcs = ''.join('<link rel="preconnect" href="%s" crossorigin>\n' % o for o in PRECONNECT['*'] + PRECONNECT.get(f, []) if ('href="%s"' % o) not in h)
        block = '<!-- seo:begin -->\n' + pcs + ('' if re.search(r'<meta name="robots"', h) else ROBOTS_META + '\n') + \
                ('' if re.search(r'twitter:image', h) else '<meta name="twitter:image" content="%s">\n' % (re.search(r'<meta property="og:image" content="([^"]*)"', h).group(1))) + \
                ld_script(graph) + '\n<!-- seo:end -->'
        h = h.replace('</head>', block + '\n</head>', 1)
        write(f, h)

# ---------------------------------------------------------------- 7. sitemaps + robots
def build_sitemaps():
    rooms = [('/', 'index.html'), ('/merch.html', 'merch.html'), ('/book/anon-mission/', None), ('/ledger.html', 'ledger.html'), ('/Qdrops/', 'Qdrops/index.html'),
             ('/videos.html', 'videos.html'), ('/listening-room.html', 'listening-room.html'), ('/memes.html', 'memes.html'), ('/pdfs.html', 'pdfs.html'),
             ('/x/', 'x/index.html'), ('/album.html', 'album.html'), ('/process.html', 'process.html')]
    pages = []
    for p, f in rooms:
        if f is None: continue
        imgs = []
        if f == 'merch.html':
            imgs = [(SITE + '/' + (card_photo(x) if '/demo/' in x else 'store-img/' + os.path.basename(page_photo(x))), None) for x in sorted(set(re.findall(r'src="(store-img/[^"]+\.jpg)"', open(f).read())))]
        if f == 'album.html':
            imgs = [(SITE + '/images/opt/album-cover-card.jpg', 'The Red Pill Album cover')]
        pages.append((SITE + p, git_date(f), imgs, []))
    SITEMAPS['pages'] = pages + SITEMAPS.get('pages', [])
    os.makedirs('sitemaps', exist_ok=True)
    names = []
    for name in ['pages', 'shop', 'drops', 'media', 'library', 'x']:
        urls = SITEMAPS.get(name) or []
        if not urls: continue
        out = ['<?xml version="1.0" encoding="UTF-8"?>',
               '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">']
        for loc, lm, imgs, vids in urls:
            s = '  <url><loc>%s</loc><lastmod>%s</lastmod>' % (E(loc), lm)
            for u, _t in imgs:
                s += '<image:image><image:loc>%s</image:loc></image:image>' % E(u)
            for v in vids:
                s += ('<video:video><video:thumbnail_loc>%s</video:thumbnail_loc><video:title>%s</video:title><video:description>%s</video:description>%s%s<video:publication_date>%s</video:publication_date></video:video>'
                      % (E(v['thumb']), E(v['title'][:100]), E(v['desc'][:2048]), ('<video:content_loc>%s</video:content_loc>' % E(v['content'])) if v.get('content') else '',
                         ('<video:player_loc>%s</video:player_loc>' % E(v['player'])) if v.get('player') else '', v['date']))
            out.append(s + '</url>')
        out.append('</urlset>\n')
        write('sitemaps/%s.xml' % name, '\n'.join(out))
        names.append(name)
    idx = ['<?xml version="1.0" encoding="UTF-8"?>', '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for n in names:
        lm = max(u[1] for u in SITEMAPS[n])
        idx.append('  <sitemap><loc>%s/sitemaps/%s.xml</loc><lastmod>%s</lastmod></sitemap>' % (SITE, n, lm))
    # Sitemaps written by other builders (tools/video-share-build.py): keep their index entry on every rebuild.
    for extra in ('deltas', 'q-proofs', 'video-share', 'locales', 'eo', 'news'):
        fp = os.path.join(ROOT, 'sitemaps', extra + '.xml')
        if extra not in names and os.path.exists(fp):
            body = open(fp, encoding='utf-8').read()
            # An empty Google News sitemap makes Search Console report an error; only
            # list it when it actually has article URLs.
            if extra == 'news' and not re.search(r'<url[\s>]', body):
                continue
            elm = max(re.findall(r'<lastmod>([^<]+)</lastmod>', body) or [TODAY])
            idx.append('  <sitemap><loc>%s/sitemaps/%s.xml</loc><lastmod>%s</lastmod></sitemap>' % (SITE, extra, elm))
    idx.append('</sitemapindex>\n')
    write('sitemap.xml', '\n'.join(idx))
    write('robots.txt', (
        'User-agent: *\nAllow: /\nDisallow: /tools/\nDisallow: /workers/\nDisallow: /archive/\n\n'
        'User-agent: OAI-SearchBot\nAllow: /\n\n'
        'User-agent: PerplexityBot\nAllow: /\n\n'
        'User-agent: Claude-SearchBot\nAllow: /\n\n'
        'User-agent: Claude-User\nAllow: /\n\n'
        'User-agent: Google-Extended\nAllow: /\n\n'
        'Sitemap: %s/sitemap.xml\n' % SITE))
    allurls = [u[0] for n in names for u in SITEMAPS[n]]
    write('sitemaps/all-urls.txt', '\n'.join(allurls) + '\n')
    return {n: len(SITEMAPS[n]) for n in names}

def build_join():
    """/join.html: standalone email signup page. Not added to the sitemap."""
    if not SIGNUP_ON: return 0
    body = ('<section class="join" aria-labelledby="join-h">'
            '<img class="join-duck" src="/images/brand/duck-hero-soft.webp" alt="" width="160" height="160" decoding="async">'
            '<h1 id="join-h">Get The Rubber Duck updates by email</h1>'
            '<p class="lede">One short note when something new lands on The Rubber Duck: new drops in the archive, videos, books and collectibles. Nothing else.</p>'
            '<div class="signup-box join-box">' + signup_form('join-email') + '</div>'
            '<ul class="join-points"><li><b>One field.</b> Just your email address.</li><li><b>finish on substack.</b> a new tab opens so you can press subscribe there.</li><li><b>Leave any time.</b> Every email has a one-click unsubscribe link.</li></ul>'
            '<p class="join-more">Not ready? Browse <a href="/drops/">every Q drop by month</a>, the <a href="/library/">PDF library</a> or <a href="/watch/">the video archive</a>.</p>'
            '</section>')
    write('join.html', page('/join.html', 'Get The Rubber Duck updates by email',
          'Sign up for short email updates from The Rubber Duck when something new lands. One field, confirm by email, unsubscribe any time. We never sell or share your email.',
          body, [], [('Home', '/'), ('Join the list', '/join.html')], extra_head=SIGNUP_JS))
    return 1

if __name__ == '__main__':
    stats = {}
    if '--only' in sys.argv:   # e.g. --only drops,library,join  (regenerates just those; rooms and sitemaps untouched)
        parts = sys.argv[sys.argv.index('--only') + 1].split(',')
        fns = {'drops': build_drops, 'x': build_x, 'library': build_library, 'watch': build_videos, 'listen': build_listen, 'join': build_join}
        for k in parts: stats[k] = fns[k]()
        print(json.dumps(stats, indent=1)); sys.exit(0)
    stats['drops'] = build_drops()
    stats['x'] = build_x()
    stats['library'] = build_library()
    stats['watch'] = build_videos()
    stats['listen'] = build_listen()
    items = build_shop(); stats['shop'] = len(items)
    build_soon()
    build_book()
    stats['join'] = build_join()
    ensure_webp()
    build_rooms(items)
    stats['sitemaps'] = build_sitemaps()
    print(json.dumps(stats, indent=1))
