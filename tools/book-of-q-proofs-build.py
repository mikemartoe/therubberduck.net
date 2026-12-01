#!/usr/bin/env python3
"""The Book of Q Proofs page (2026-11-28): /library/book-of-q-proofs/ with the section hub.

Surgical and idempotent. Reads data/q-proofs-book.json (sections, page ranges), data/q-proofs.json (the proofs that
have their own page, matched to a section by first page) and data/drops.js. It rewrites only:
  library/book-of-q-proofs/index.html   (whole page; the shell is the page itself once it exists)
  data/q-proofs-book.json               (the proof slug and drops of each section, kept in sync)
Run it after tools/q-proofs-room-build.py whenever a proof is added; the section list then shows the new proof page.
Run from the repo root: python3 tools/book-of-q-proofs-build.py
"""
import json, re, os, html, subprocess, datetime
from zoneinfo import ZoneInfo
ET = ZoneInfo('America/New_York')
SITE = 'https://therubberduck.net'
SLUG = 'book-of-q-proofs'
URL = '/library/%s/' % SLUG
E = lambda s: html.escape(str(s), quote=True)
BOOK = json.load(open('data/q-proofs-book.json', encoding='utf-8'))
PROOFS = json.load(open('data/q-proofs.json', encoding='utf-8'))['proofs']
CAT = BOOK['catalog']
PDF = BOOK['pdf']
OG = SITE + '/images/brand/og-book-of-q-proofs.jpg'
THUMB_PNG = SITE + '/scif/assets/thumbs/book-of-q-proofs.png'
SHELL_REF = '768a3dab4b:library/book-of-q-proofs-v1-5-2/index.html'   # the old Copy 2 page, used only if the new page does not exist yet
TODAY = datetime.datetime.now(ET).strftime('%Y-%m-%d')

def viewer(p): return '/pdfs.html?open=%s&amp;p=%d' % (CAT, p)
def pg(a, b): return ('page %d' % a) if a == b else ('pages %d&ndash;%d' % (a, b))

# sync proofs -> sections by first page
by_start = {int(str(p['book_pages']).split('-')[0]): p for p in PROOFS}
for s in BOOK['sections']:
    p = by_start.get(s['start'])
    s['proof'] = p['slug'] if p else None
    s['drops'] = p['drops'] if p else []
placed = {s['proof'] for s in BOOK['sections'] if s['proof']}
assert placed == {p['slug'] for p in PROOFS}, 'proof without a section: %s' % ({p['slug'] for p in PROOFS} - placed)
json.dump(BOOK, open('data/q-proofs-book.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
N = len(BOOK['sections']); NP = len(placed)
size_mb = '74.3 MB'

def before_li(i, b):
    return ('<li id="b%d" class="qb-i"><a class="qb-p" href="%s">p.&nbsp;%d</a><div class="qb-b"><span class="qb-t">%s</span>'
            '<span class="qb-d">%s%s</span></div></li>'
            % (i, viewer(b['start']), b['start'], E(b['title']), (E(b['date']) + ' &middot; ') if b.get('date') else '', pg(b['start'], b['end'])))
def section_li(s):
    d = s.get('date') or ''
    meta = '%s%s' % ((E(d) + ' &middot; ') if d else '', pg(s['start'], s['end']))
    links = ['<a href="%s">Read in the book</a>' % viewer(s['start'])]
    cls = 'qb-i'
    if s['proof']:
        cls += ' qb-has'
        links.append('<a href="/q-proofs/%s/#dots"><b>Proof page</b></a>' % s['proof'])
        links.append('Drops: ' + ', '.join('<a href="/ledger.html#drop-%d">#%d</a>' % (n, n) for n in s['drops']))
    else:
        links.append('<span class="qb-soon">Not on its own page yet</span>')
    return ('<li id="s%d" class="%s"><a class="qb-p" href="%s">p.&nbsp;%d</a><div class="qb-b"><span class="qb-t">%d. %s</span>'
            '<span class="qb-d">%s</span><span class="qb-l">%s</span></div></li>'
            % (s['n'], cls, viewer(s['start']), s['start'], s['n'], E(s['title']), meta, ' &middot; '.join(links)))

def more_html():
    # sibling Q DROPS documents from the shelf (pdfs.html DOCS), as on every other library page
    h = open('pdfs.html', encoding='utf-8').read(); i = h.index('var DOCS = ') + len('var DOCS = ')
    docs, _ = json.JSONDecoder().raw_decode(h[i:])
    slugs = json.load(open('tools/library-slugs.json', encoding='utf-8'))
    names = json.load(open('tools/library-names.json', encoding='utf-8'))
    li = ''.join('<li><a href="/library/%s/">%s</a></li>' % (slugs[d['id']], E(names.get(d['id'], {}).get('title') or d['title']))
                 for d in docs if d['topic'] == 'Q DROPS' and d['id'] != CAT and d['id'] in slugs)
    return ('<h2>More on Q DROPS</h2><ul class="list">%s</ul>' % li) if li else ''

def main_html():
    first_b, last_b = BOOK['before'][0]['start'], BOOK['before'][-1]['end']
    first_p, last_p = BOOK['sections'][0]['start'], BOOK['sections'][-1]['end']
    lede = ('The Book of Q Proofs, version 1.5, dated October 26, 2018: %d pages that set Q drops beside the public record that answered them. '
            'It runs from a timeline of the years before Q to %d numbered proofs.' % (BOOK['pages'], N))
    return (
        '<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">&rsaquo;</span> <a href="/pdfs.html">SCI[F]</a> '
        '<span aria-hidden="true">&rsaquo;</span> <a href="/library/">PDF library</a> <span aria-hidden="true">&rsaquo;</span> <span aria-current="page">The Book of Q Proofs</span></nav>\n'
        '<h1>The Book of Q Proofs</h1>'
        '<div class="doc"><img class="thumb" src="/scif/assets/thumbs/w480/book-of-q-proofs.webp" srcset="/scif/assets/thumbs/w240/book-of-q-proofs.webp 240w, /scif/assets/thumbs/w480/book-of-q-proofs.webp 480w" '
        'sizes="240px" alt="Cover of The Book of Q Proofs" width="240" height="310" loading="eager" decoding="async"><div>'
        '<p class="lede">%s</p>'
        '<dl class="facts"><dt>Topic</dt><dd>Q DROPS</dd><dt>Version</dt><dd>1.5, October 26, 2018</dd><dt>Pages</dt><dd>%d</dd><dt>Size</dt><dd>%s</dd>'
        '<dt>File</dt><dd>book-of-q-proofs.pdf</dd><dt>Catalog no.</dt><dd>%s</dd></dl>'
        '<p class="cta"><a class="btn" href="/pdfs.html?open=%s">Read it in SCI[F]</a> <a href="%s">Download the PDF (%d pages, %s)</a> <a href="/q-proofs/">All Q proofs</a></p></div></div>'
        '<p class="jump qb-jump"><b>Jump to:</b> <a href="#how">How it connects</a> <a href="#before">The timeline</a> <a href="#proofs">The %d proofs</a></p>'
        '<h2 id="how">How the book connects to the site</h2>'
        '<p>Every proof below links to its first page in the book. The proofs that have their own page here (%d of %d so far) go further: they show the Q drops from <a href="/ledger.html">The Drop Ledger</a>, '
        'the tweets, and the book&rsquo;s own saved captures of news stories, maps and references, in time order with the time between each one. '
        'Each drop in the Ledger that belongs to a proof carries a gold Q Proof button back to it. The site holds the whole trail, so it can be followed without the PDF.</p>'
        '<p class="dx-note">Proofs are added as each one is documented, and this list updates with them. Times on the proof pages are US Eastern.</p>'
        '<h2 id="before">The timeline before Q (%s)</h2>'
        '<p class="dx-note">The background the book lays out before the proofs begin.</p>'
        '<ol class="qb-list">%s</ol>'
        '<h2 id="proofs">The %d proofs, in book order (%s)</h2>'
        '<p class="dx-note">Highlighted entries have their own proof page.</p>'
        '<ol class="qb-list">%s</ol>'
        '%s'
        '<p class="dx-more"><a href="/q-proofs/">All Q proofs</a> &middot; <a href="/ledger.html">The Drop Ledger</a> &middot; <a href="/library/">SCI[F] library</a> &middot; <a href="/pdfs.html">SCI[F]</a></p>\n'
        % (lede, BOOK['pages'], size_mb, CAT, CAT, PDF, BOOK['pages'], size_mb, N, NP, N,
           pg(first_b, last_b).replace('pages ', 'pp. '),
           ''.join(before_li(i + 1, b) for i, b in enumerate(BOOK['before'])),
           N, pg(first_p, last_p).replace('pages ', 'pp. '),
           ''.join(section_li(s) for s in BOOK['sections']), more_html()))

def clip(s, n=300):
    s = re.sub(r'\s+', ' ', s).strip()
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0].rstrip(',.;:') + '\u2026'

def build():
    f = 'library/%s/index.html' % SLUG
    if os.path.exists(f): shell = open(f, encoding='utf-8').read()
    else: shell = subprocess.check_output(['git', 'show', SHELL_REF], text=True)
    title = 'The Book of Q Proofs (PDF) | The Rubber Duck\u2122'
    desc = clip('The Book of Q Proofs, version 1.5 (October 26, 2018): %d pages and %d proofs that set Q drops beside the public record that answered them. '
                'Read it free, with each proof linked to its drops in The Drop Ledger and to its own page. %d proofs have pages so far.' % (BOOK['pages'], N, NP))
    s = shell
    s = re.sub(r'(<main class="wrap">\n).*?(</main>)', lambda m: m.group(1) + main_html() + m.group(2), s, count=1, flags=re.S)
    s = re.sub(r'<title>.*?</title>', lambda m: '<title>%s</title>' % E(title), s, count=1)
    for prop in ('og:title', 'twitter:title'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + E(title), s, count=1)
    for prop in ('description', 'og:description', 'twitter:description'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + E(desc), s, count=1)
    s = re.sub(r'(<link rel="canonical" href=")[^"]*', lambda m: m.group(1) + SITE + URL, s, count=1)
    s = re.sub(r'(<meta property="og:url" content=")[^"]*', lambda m: m.group(1) + SITE + URL, s, count=1)
    for prop in ('og:image', 'twitter:image'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + OG, s, count=1)
    if 'og:image:width' not in s:
        s = s.replace('<meta name="twitter:card"', '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
                      '<meta property="og:image:alt" content="Cover of The Book of Q Proofs"><meta name="twitter:card"', 1)
    s = re.sub(r'(<meta property="og:image:alt" content=")[^"]*', lambda m: m.group(1) + 'Cover of The Book of Q Proofs', s, count=1)
    if 'qp-book.css' not in s:
        s = re.sub(r'(<link rel="stylesheet" href="/assets/seo/archive\.css[^"]*">)', lambda m: m.group(1) + '\n<link rel="stylesheet" href="/assets/seo/qp-dots.css?v=20261128a">\n<link rel="stylesheet" href="/assets/seo/qp-book.css?v=20261128a">', s, count=1)
    # JSON-LD
    m = re.search(r'<script type="application/ld\+json">(.*?)</script>', s, re.S)
    ld = json.loads(m.group(1)); g = ld['@graph']
    for n in g:
        t = n['@type']
        types = t if isinstance(t, list) else [t]
        if 'WebPage' in types:
            n.update({'@id': SITE + URL + '#page', 'url': SITE + URL, 'name': title, 'description': desc, 'breadcrumb': {'@id': SITE + URL + '#crumbs'}})
        elif 'DigitalDocument' in types:
            n.clear()
            n.update({'@type': ['DigitalDocument', 'Book'], '@id': SITE + URL + '#book', 'name': 'The Book of Q Proofs', 'description': desc, 'url': SITE + URL, 'encodingFormat': 'application/pdf',
                      'bookEdition': '1.5', 'dateCreated': BOOK['dated'], 'keywords': 'book of q proofs q anon proofs trump tweets q drops', 'numberOfPages': BOOK['pages'], 'contentSize': size_mb,
                      'about': 'Q DROPS', 'inLanguage': 'en', 'isAccessibleForFree': True, 'provider': {'@id': SITE + '/#org'},
                      'associatedMedia': {'@type': 'MediaObject', 'contentUrl': PDF, 'encodingFormat': 'application/pdf'},
                      'thumbnailUrl': THUMB_PNG, 'image': OG,
                      'hasPart': {'@type': 'ItemList', 'name': 'Proofs with their own page', 'numberOfItems': NP,
                                  'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': SITE + '/q-proofs/%s/' % x['proof'], 'name': 'Q Proof: ' + x['title']}
                                                      for i, x in enumerate(sx for sx in BOOK['sections'] if sx['proof'])]}})
        elif 'BreadcrumbList' in types:
            n['@id'] = SITE + URL + '#crumbs'; n['itemListElement'][-1].update({'name': 'The Book of Q Proofs', 'item': SITE + URL})
    s = s[:m.start(1)] + json.dumps(ld, ensure_ascii=False, separators=(',', ':')) + s[m.end(1):]
    os.makedirs(os.path.dirname(f), exist_ok=True)
    open(f, 'w', encoding='utf-8').write(s)

if __name__ == '__main__':
    build()
    print('book page built: %d sections, %d with proof pages, %d timeline entries' % (N, NP, len(BOOK['before'])))
