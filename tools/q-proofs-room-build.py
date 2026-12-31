#!/usr/bin/env python3
"""Q PROOFS room builder (2026-11-28).

Surgical: never regenerates whole pages, so asset versions and later patches on
the live pages stay exactly as they are. It only touches marked blocks:
  q-proofs/<slug>/index.html   <!-- qp-dots:begin --> ... <!-- qp-dots:end -->  (+ the qp-src line, prev/next)
  q-proofs/index.html          <!-- qp-room:begin --> ... <!-- qp-room:end -->  (+ the one-by-one list and counts)
  data/drop-proofs.js          drop number -> proofs, for the Q Proof chip in The Q-drop Ledger
New proofs in data/q-proofs.json get a page cloned from an existing proof page's shell.
Data: data/q-proofs.json, data/q-proofs-media.json, data/q-proofs-book.json, data/drops.js.
Run from the repo root: python3 tools/q-proofs-room-build.py
"""
import json, re, os, html, datetime
from zoneinfo import ZoneInfo
ET = ZoneInfo('America/New_York')
SITE = 'https://therubberduck.net'
E = lambda s: html.escape(str(s), quote=True)
QP = json.load(open('data/q-proofs.json', encoding='utf-8'))
PROOFS = QP['proofs']
MEDIA = json.load(open('data/q-proofs-media.json', encoding='utf-8'))
BOOK = json.load(open('data/q-proofs-book.json', encoding='utf-8'))
_s = open('data/drops.js', encoding='utf-8').read()
_arr, _ = json.JSONDecoder().raw_decode(_s[_s.index('['):])
DROPS = {a[0]: {'n': a[0], 'dt': datetime.datetime.fromtimestamp(a[1], ET), 'text': a[5] if len(a) > 5 else ''} for a in _arr}
BASE = MEDIA['base']
CAT = BOOK.get('catalog', 'TRD-0059')
def bookp(p): return '/pdfs.html?open=%s&amp;p=%d' % (CAT, p)

def et_long(dt): return dt.strftime('%B %-d, %Y, %-I:%M:%S %p') + ' ET'
def et_short(dt): return dt.strftime('%b %-d, %Y, %-I:%M %p') + ' ET'
def gap_text(sec):
    a = int(abs(sec)); d, r = divmod(a, 86400); h, r = divmod(r, 3600); m, s_ = divmod(r, 60)
    pl = lambda n, w: '%d %s%s' % (n, w, '' if n == 1 else 's')
    if d >= 365: y = d / 365.25; return ('%.1f years' % y).replace('.0 ', ' ')
    if d >= 30: return pl(d, 'day')
    if d: return pl(d, 'day') + ((' ' + pl(h, 'hour')) if h else '')
    if h: return pl(h, 'hour') + ((' ' + pl(m, 'minute')) if m else '')
    if m: return pl(m, 'minute') + ((' ' + pl(s_, 'second')) if s_ else '')
    return pl(s_, 'second')
def clip(s, n):
    s = re.sub(r'\s+', ' ', s or '').strip()
    return s if len(s) <= n else s[:n].rsplit(' ', 1)[0].rstrip(',.;:') + '\u2026'
def drop_list(ns):
    ns = ['#%d' % n for n in ns]
    return ns[0] if len(ns) == 1 else (', '.join(ns[:-1]) + ' and ' + ns[-1])
def tw_dt(t): return datetime.datetime.fromisoformat(t['created_at'].replace('Z', '+00:00')).astimezone(ET)
def tid_dt(tid): return datetime.datetime.fromtimestamp(((int(tid) >> 22) + 1288834974657) / 1000, ET)
def ans_date(p): return datetime.date.fromisoformat(p['answer']['date'])
def day_gap(d_dt, day):
    n = (day - d_dt.date()).days
    if n == 0: return None
    return '%d day%s' % (abs(n), '' if abs(n) == 1 else 's'), ('before' if n > 0 else 'after')
def ans_item(p):
    a = p.get('answer') or {}
    return MEDIA['items'].get(a.get('key')) if a.get('key') else None
def first_page(p): return int(str(p['book_pages']).split('-')[0])
def pages_txt(p):
    a = str(p['book_pages']).split('-')
    return ('page %s' % a[0]) if len(a) == 1 or a[0] == a[1] else ('pages %s&ndash;%s' % (a[0], a[1]))

KIND_LABEL = {'article': 'News', 'reference': 'Reference', 'map': 'Map', 'video': 'Video', 'archive': 'Archived page'}

def cap_img(it, page=None, cls='qpc-cap'):
    if not it: return ''
    caps = it.get('captures') or []
    if not caps: return ''
    c = next((c for c in caps if page is not None and c.get('page') == page), caps[0])
    label = clip(it.get('title') or it.get('text') or it.get('host') or 'Saved capture', 110)
    alt = it.get('alt') or c.get('alt') or (('The Book of Q Proofs, page %d: %s' % (c['page'], label)) if c.get('page') else label)
    return ('<a class="%s" href="%s%s" target="_blank" rel="noopener"><img loading="lazy" decoding="async" src="%s%s" width="%d" height="%d" alt="%s"></a>'
            % (cls, BASE, c['file'], BASE, c['file'], c['w'], c['h'], E(alt)))

def tweet_links(it, page):
    out = []
    if it.get('on_x'): out.append('<a href="%s" target="_blank" rel="noopener">On X</a>' % E(it['x_url']))
    else: out.append('<span class="qpc-gone">Deleted from X</span>')
    if it.get('wayback') and not it.get('on_x'): out.append('<a href="%s" target="_blank" rel="noopener">Archived copy (Wayback Machine)</a>' % E(it['wayback']))
    if page: out.append('<a href="%s">In the book, page %d</a>' % (bookp(page), page))
    return ' &middot; '.join(out)

def chain_for(p):
    """Timed dots (drops and tweets) in time order, plus the untimed record (news, maps, references)."""
    dots, record = [], []
    seen_t = set()
    for n in p['drops']:
        d = DROPS[n]; dots.append(('drop', d['dt'], d))
    mlist = MEDIA['proofs'].get(p['slug'], [])
    tw_items = {}
    for m in mlist:
        it = MEDIA['items'][m['key']]
        if it['kind'] == 'tweet': tw_items.setdefault(it['tid'], (it, m.get('page')))
        else: record.append((it, m.get('page')))
    for t in p['tweets']:
        it, pg = tw_items.get(t['id'], (None, None))
        dots.append(('tweet', tw_dt(t), {'t': t, 'it': it, 'page': pg, 'main': True})); seen_t.add(t['id'])
    for tid, (it, pg) in tw_items.items():
        if tid in seen_t: continue
        dots.append(('tweet', tid_dt(tid), {'t': None, 'it': it, 'page': pg, 'main': False})); seen_t.add(tid)
    dots.sort(key=lambda x: x[1])
    return dots, record

def dot_li(kind, dt, o):
    if kind == 'drop':
        d = o; txt = clip(d['text'], 260) or 'An image-only drop.'
        return ('<li class="qpc-i qpc-drop"><span class="qpc-k">Q drop</span><time datetime="%s">%s</time>'
                '<p class="qpc-h"><a href="/drops/%d/">Q drop #%d</a></p><p class="qpc-t">%s</p>'
                '<p class="qpc-l"><a href="/ledger.html#drop-%d">In The Q-drop Ledger</a> &middot; <a href="/drops/%d/">Drop page</a></p></li>'
                % (dt.isoformat(), et_long(dt), d['n'], d['n'], E(txt), d['n'], d['n']))
    it, t, pg = o['it'], o['t'], o['page']
    text = (t and t['text']) or (it and it.get('text')) or ''
    user = (t and t.get('user')) or (it and it.get('user')) or 'realDonaldTrump'
    who = 'President Trump' if user.lower() == 'realdonaldtrump' else '@' + user
    label = '%s&rsquo;s tweet' % E(who) if o['main'] else ('Tweet &middot; %s' % E(who))
    if it is None:
        url = t['url']; gone = t.get('source') == 'wayback'
        links = ('<span class="qpc-gone">Deleted from X</span> &middot; <a href="%s" target="_blank" rel="noopener">Archived copy (Wayback Machine)</a>' % E(t['wayback'])) if gone \
            else '<a href="%s" target="_blank" rel="noopener">On X</a>' % E(url)
        cap = ''
    else:
        links = tweet_links(it, pg); cap = cap_img(it, pg)
    return ('<li class="qpc-i qpc-tw%s"><span class="qpc-k">%s</span><time datetime="%s">%s</time>'
            '%s%s<p class="qpc-l">%s</p></li>'
            % (' qpc-main' if o['main'] else '', label, dt.isoformat(), et_long(dt),
               ('<blockquote class="qpc-q"><p>%s</p></blockquote>' % E(text).replace('\n', '<br>')) if text.strip() else
               '<p class="qpc-t">This tweet is no longer on X. The book&rsquo;s own capture below shows its words.</p>', cap, links))

def record_li(it, pg):
    k = KIND_LABEL.get(it['kind'], 'Link')
    title = it.get('title') or ('%s on %s' % ({'map': 'Map view', 'video': 'Video', 'reference': 'Reference page'}.get(it['kind'], 'Linked page'), it['host']))
    links = ['<a href="%s" target="_blank" rel="noopener">Original link</a>' % E(it['url'])]
    if it.get('wayback'): links.append('<a href="%s" target="_blank" rel="noopener">Archived copy (Wayback Machine)</a>' % E(it['wayback']))
    elif it.get('saved'): links.append('<a href="%s" target="_blank" rel="noopener">Saved copy</a>' % E(it['saved']))
    if pg: links.append('<a href="%s">In the book, page %d</a>' % (bookp(pg), pg))
    return ('<li class="qpr-i"><span class="qpc-k">%s &middot; %s</span><p class="qpc-h">%s</p>%s<p class="qpc-l">%s</p></li>'
            % (k, E(it['host']), E(title), cap_img(it, pg), ' &middot; '.join(links)))

def dots_html(p):
    dots, record = chain_for(p)
    uses_book_only = True
    for m in MEDIA['proofs'].get(p['slug'], []):
        for c in (MEDIA['items'][m['key']].get('captures') or []):
            if not c.get('page'):
                uses_book_only = False
    pic_note = ('Pictures are the book&rsquo;s own captures, saved here so the trail holds even if a link goes dark.'
                if uses_book_only else
                'Pictures are saved here so the trail holds even if a link goes dark.')
    lis = []
    for i, (k, dt, o) in enumerate(dots):
        if i:
            gap = (dt - dots[i - 1][1]).total_seconds()
            lis.append('<li class="qpc-gap" aria-hidden="true"><span>%s later</span></li>' % gap_text(gap) if gap >= 1 else '<li class="qpc-gap" aria-hidden="true"><span>same moment</span></li>')
        lis.append(dot_li(k, dt, o))
    nd = sum(1 for k, _, _ in dots if k == 'drop'); nt = len(dots) - nd
    s = ('<!-- qp-dots:begin --><section class="qp-dots" id="dots"><h2>The dots, connected</h2>'
         '<p class="dx-note">Every drop and tweet this proof uses, in time order, with the time between each one. '
         '%s Times are US Eastern.</p>' % pic_note +
         '<ol class="qpc">%s</ol>' % ''.join(lis))
    if record:
        s += ('<h3 class="qpr-h">The record around it</h3><p class="dx-note">News, maps and references the book sets beside this proof, each with its original link and an archived copy.</p>'
              '<ul class="qpr">%s</ul>' % ''.join(record_li(it, pg) for it, pg in record))
    s += ('<p class="qp-book"><a href="%s">Read this proof in The Book of Q Proofs, %s</a></p>' % (bookp(first_page(p)), pages_txt(p)) +
          '</section><!-- qp-dots:end -->')
    return s

SECTION_OF = {x['proof']: x['n'] for x in BOOK['sections'] if x.get('proof')}
def src_html(p):
    n = SECTION_OF.get(p['slug'])
    more = (' <a href="/library/book-of-q-proofs/#s%d">Section %d of %d in the book&rsquo;s list</a>.' % (n, n, len(BOOK['sections']))) if n else ''
    return ('<p class="qp-src">Compiled from <a href="%s">The Book of Q Proofs</a> v1.5, %s, in SCI[F].%s</p>'
            % (bookp(first_page(p)), pages_txt(p), more))

def nav_html(i):
    nav = []
    if i > 0: nav.append('Previous: <a href="/q-proofs/%s/">%s</a>' % (PROOFS[i - 1]['slug'], E(PROOFS[i - 1]['title'])))
    if i < len(PROOFS) - 1: nav.append('Next: <a href="/q-proofs/%s/">%s</a>' % (PROOFS[i + 1]['slug'], E(PROOFS[i + 1]['title'])))
    return '<p class="dx-more">%s</p>' % ' &middot; '.join(nav)

CHAIN_CSS = '<link rel="stylesheet" href="/assets/seo/qp-dots.css?v=20261128a">\n'

def ensure_css(s):
    if 'qp-dots.css' in s: return re.sub(r'/assets/seo/qp-dots\.css\?v=[^"]*', '/assets/seo/qp-dots.css?v=20261128a', s)
    return s.replace('<link rel="stylesheet" href="/assets/seo/qp.css?v=1">\n', '<link rel="stylesheet" href="/assets/seo/qp.css?v=1">\n' + CHAIN_CSS, 1)

def note_html(p):
    n = (p.get('note') or '').strip()
    if not n: return ''
    return ''.join('<p class="qp-note">%s</p>' % E(part.strip()) for part in n.split('\n\n') if part.strip())

def new_page(i, p, shell):
    """A page for a proof not yet on the site, built inside an existing proof page's shell."""
    url = '/q-proofs/%s/' % p['slug']
    if p.get('answer') or not p['tweets']: return new_page_answer(i, p, shell)
    tws = p['tweets']; t0 = tws[0]; t0dt = tw_dt(t0)
    trump = all(t.get('user', 'realDonaldTrump').lower() == 'realdonaldtrump' for t in tws)
    def who(t): return '%s (@%s)' % (t.get('author') or 'Donald J. Trump', t.get('user') or 'realDonaldTrump')
    drops = [DROPS[n] for n in p['drops']]
    title = 'Q Proof: %s' % p['title']
    seo_title = '%s (Q Drop %s) | The Rubber Duck\u2122' % (title, drop_list(p['drops']))
    fg = (t0dt - drops[0]['dt']).total_seconds()
    gone = t0.get('source') == 'wayback'
    desc = clip(('Q drop %s and ' + ('President Trump\u2019s tweet' if trump else 'the tweet') + ' of %s: \u201c%s\u201d Q drop #%d was posted %s %s the tweet.%s Compiled from The Book of Q Proofs v1.5.')
                % (drop_list(p['drops']), t0dt.strftime('%B %-d, %Y'), clip(t0['text'], 90), drops[0]['n'], gap_text(fg), 'before' if fg > 0 else 'after',
                   ' The tweet is gone from X; the archived copy is linked.' if gone else ''), 300)
    dl = ''.join('<li><a href="/drops/%d/">Q drop #%d</a> <span class="n"><time datetime="%s">%s</time></span><span class="dx-q">%s</span></li>'
                 % (d['n'], d['n'], d['dt'].isoformat(), et_long(d['dt']), E(clip(d['text'], 240) or 'An image-only drop.')) for d in drops)
    tl = ''
    for t in tws:
        dt = tw_dt(t); g = t.get('source') == 'wayback'
        gaps = ''.join('<li>Q drop <a href="/drops/%d/">#%d</a> was posted <b>%s %s</b> this tweet.</li>'
                       % (d['n'], d['n'], gap_text((dt - d['dt']).total_seconds()), 'before' if d['dt'] < dt else 'after') for d in drops)
        link = ('<a href="%s" target="_blank" rel="noopener">Archived copy (Wayback Machine)</a> &middot; <span class="qp-media">deleted from X</span>' % E(t['wayback'])) if g \
            else '<a href="%s" target="_blank" rel="noopener">View on X</a>' % E(t['url'])
        tl += ('<figure class="qp-tw"><blockquote cite="%s"><p>%s</p></blockquote>'
               '<figcaption>%s &middot; <time datetime="%s">%s</time> &middot; %s</figcaption><ul class="qp-gap">%s</ul></figure>'
               % (E(t['wayback'] if g else t['url']), E(t['text']).replace('\n', '<br>'), E(who(t)), dt.isoformat(), et_long(dt), link, gaps))
    crumbs = ('<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">&rsaquo;</span> <a href="/drops/">Q Drops</a> '
              '<span aria-hidden="true">&rsaquo;</span> <a href="/q-proofs/">Q Proofs</a> <span aria-hidden="true">&rsaquo;</span> <span aria-current="page">%s</span></nav>\n' % E(p['title']))
    body = (crumbs + '<h1>%s</h1>' % E(title) +
            '<p class="lede">Q drop %s set beside %s%s. Times are US Eastern.</p>'
            % (', '.join('<a href="/drops/%d/">#%d</a>' % (n, n) for n in p['drops']), 'President Trump&rsquo;s tweet' if trump else ('the tweet' if len(tws) == 1 else 'the tweets'), ', now kept by the Wayback Machine' if gone else ' on X') +
            '<div class="qp-grid"><section class="qp-col"><h2>The Q drop%s</h2><ol class="dx-list">%s</ol></section>' % ('' if len(drops) == 1 else 's', dl) +
            '<section class="qp-col"><h2>%s</h2>%s</section></div>' % ('President Trump&rsquo;s tweet' if trump else ('The tweet' if len(tws) == 1 else 'The tweets'), tl) +
            (note_html(p)) +
            dots_html(p) + src_html(p) + nav_html(i) +
            '<p class="dx-more"><a href="/q-proofs/">All Q proofs</a> &middot; <a href="/ledger.html">The Q-drop Ledger</a> &middot; <a href="/deltas/">Deltas</a></p>\n')
    s = shell
    s = re.sub(r'(<main class="wrap">\n).*?(</main>)', lambda m: m.group(1) + body + m.group(2), s, count=1, flags=re.S)
    s = re.sub(r'<title>.*?</title>', '<title>%s</title>' % E(seo_title).replace('&amp;', '&amp;'), s, count=1)
    for prop in ('og:title', 'twitter:title'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + E(seo_title), s, count=1)
    for prop in ('description', 'og:description', 'twitter:description'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + E(desc), s, count=1)
    s = re.sub(r'(<link rel="canonical" href=")[^"]*', lambda m: m.group(1) + SITE + url, s, count=1)
    s = re.sub(r'(<meta property="og:url" content=")[^"]*', lambda m: m.group(1) + SITE + url, s, count=1)
    og = 'https://memes.therubberduck.net/drops/v3/og2/%d.jpg' % drops[0]['n']
    for prop in ('og:image', 'twitter:image'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + og, s, count=1)
    s = re.sub(r'(<meta property="og:image:alt" content=")[^"]*', lambda m: m.group(1) + 'Q drop #%d. The Rubber Duck.' % drops[0]['n'], s, count=1)
    m = re.search(r'<script type="application/ld\+json">(.*?)</script>', s, re.S)
    ld = json.loads(m.group(1))
    for g in ld['@graph']:
        if g['@type'] == 'WebPage':
            g.update({'@id': SITE + url + '#page', 'url': SITE + url, 'name': seo_title, 'description': desc, 'breadcrumb': {'@id': SITE + url + '#crumbs'}})
        elif g['@type'] == 'CreativeWork':
            g.update({'@id': SITE + url + '#proof', 'name': title, 'url': SITE + url, 'description': desc,
                      'about': [{'@type': 'CreativeWork', '@id': SITE + '/drops/%d/#drop' % d['n'], 'name': 'Q drop #%d' % d['n'], 'url': SITE + '/drops/%d/' % d['n'], 'datePublished': d['dt'].isoformat()} for d in drops],
                      'mentions': [{'@type': 'SocialMediaPosting', 'url': t['url'], 'datePublished': tw_dt(t).isoformat(), 'text': t['text'],
                                    'author': {'@type': 'Person', 'name': t.get('author') or 'Donald J. Trump', 'url': 'https://x.com/%s' % (t.get('user') or 'realDonaldTrump')},
                                    **({'archivedAt': t['wayback']} if t.get('wayback') else {})} for t in tws]})
        elif g['@type'] == 'BreadcrumbList':
            g['@id'] = SITE + url + '#crumbs'; g['itemListElement'][3].update({'name': p['title'], 'item': SITE + url})
    s = s[:m.start(1)] + json.dumps(ld, ensure_ascii=False, separators=(',', ':')) + s[m.end(1):]
    return ensure_css(s)

def new_page_answer(i, p, shell):
    """A proof answered by the public record (news, a document, an event) rather than a tweet."""
    url = '/q-proofs/%s/' % p['slug']
    a = p['answer']; day = ans_date(p); it = ans_item(p)
    drops = [DROPS[n] for n in p['drops']]
    title = 'Q Proof: %s' % p['title']
    seo_title = '%s (Q Drop %s) | The Rubber Duck\u2122' % (title, drop_list(p['drops']))
    g0 = day_gap(drops[0]['dt'], day)
    gap0 = ('Q drop #%d was posted %s %s it.' % (drops[0]['n'], g0[0], g0[1])) if g0 else ('Q drop #%d was posted the same day.' % drops[0]['n'])
    desc = clip('Q drop %s and the public record of %s: \u201c%s\u201d (%s). %s Compiled from The Book of Q Proofs v1.5.'
                % (drop_list(p['drops']), day.strftime('%B %-d, %Y'), clip(a['headline'], 90), a['outlet'], gap0), 300)
    dl = ''.join('<li><a href="/drops/%d/">Q drop #%d</a> <span class="n"><time datetime="%s">%s</time></span><span class="dx-q">%s</span></li>'
                 % (d['n'], d['n'], d['dt'].isoformat(), et_long(d['dt']), E(clip(d['text'], 240) or 'An image-only drop.')) for d in drops)
    gaps = ''
    for d in drops:
        g = day_gap(d['dt'], day)
        gaps += ('<li>Q drop <a href="/drops/%d/">#%d</a> was posted <b>%s %s</b> this.</li>' % (d['n'], d['n'], g[0], g[1])) if g \
            else '<li>Q drop <a href="/drops/%d/">#%d</a> was posted <b>the same day</b>.</li>' % (d['n'], d['n'])
    links = []
    if a.get('url'): links.append('<a href="%s" target="_blank" rel="noopener">Original link</a>' % E(a['url']))
    wb = (it or {}).get('wayback') or a.get('wayback')
    if wb: links.append('<a href="%s" target="_blank" rel="noopener">Archived copy (Wayback Machine)</a>' % E(wb))
    elif (it or {}).get('saved') or a.get('saved'):
        links.append('<a href="%s" target="_blank" rel="noopener">Saved copy</a>' % E((it or {}).get('saved') or a.get('saved')))
    if a.get('page'): links.append('<a href="%s">In the book, page %d</a>' % (bookp(a['page']), a['page']))
    cap = cap_img(it, a.get('page'), 'qpc-cap qp-ans-cap') if it else ''
    rec = ('<figure class="qp-tw qp-ans"><blockquote%s><p>%s</p></blockquote>%s'
           '<figcaption>%s &middot; <time datetime="%s">%s</time>%s</figcaption><ul class="qp-gap">%s</ul></figure>'
           % ((' cite="%s"' % E(a['url'])) if a.get('url') else '', E(a['headline']), cap, E(a['outlet']), day.isoformat(), day.strftime('%B %-d, %Y'),
              (' &middot; ' + ' &middot; '.join(links)) if links else '', gaps))
    crumbs = ('<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span aria-hidden="true">&rsaquo;</span> <a href="/drops/">Q Drops</a> '
              '<span aria-hidden="true">&rsaquo;</span> <a href="/q-proofs/">Q Proofs</a> <span aria-hidden="true">&rsaquo;</span> <span aria-current="page">%s</span></nav>\n' % E(p['title']))
    body = (crumbs + '<h1>%s</h1>' % E(title) +
            '<p class="lede">Q drop %s set beside the public record that answered it. Times are US Eastern.</p>'
            % ', '.join('<a href="/drops/%d/">#%d</a>' % (n, n) for n in p['drops']) +
            '<div class="qp-grid"><section class="qp-col"><h2>The Q drop%s</h2><ol class="dx-list">%s</ol></section>' % ('' if len(drops) == 1 else 's', dl) +
            '<section class="qp-col"><h2>The public record</h2>%s</section></div>' % rec +
            (note_html(p)) +
            dots_html(p) + src_html(p) + nav_html(i) +
            '<p class="dx-more"><a href="/q-proofs/">All Q proofs</a> &middot; <a href="/ledger.html">The Q-drop Ledger</a> &middot; <a href="/deltas/">Deltas</a></p>\n')
    s = shell
    s = re.sub(r'(<main class="wrap">\n).*?(</main>)', lambda m: m.group(1) + body + m.group(2), s, count=1, flags=re.S)
    s = re.sub(r'<title>.*?</title>', '<title>%s</title>' % E(seo_title).replace('&amp;', '&amp;'), s, count=1)
    for prop in ('og:title', 'twitter:title'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + E(seo_title), s, count=1)
    for prop in ('description', 'og:description', 'twitter:description'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + E(desc), s, count=1)
    s = re.sub(r'(<link rel="canonical" href=")[^"]*', lambda m: m.group(1) + SITE + url, s, count=1)
    s = re.sub(r'(<meta property="og:url" content=")[^"]*', lambda m: m.group(1) + SITE + url, s, count=1)
    og = 'https://memes.therubberduck.net/drops/v3/og2/%d.jpg' % drops[0]['n']
    for prop in ('og:image', 'twitter:image'):
        s = re.sub(r'(<meta (?:property|name)="%s" content=")[^"]*' % prop, lambda m: m.group(1) + og, s, count=1)
    s = re.sub(r'(<meta property="og:image:alt" content=")[^"]*', lambda m: m.group(1) + 'Q drop #%d. The Rubber Duck.' % drops[0]['n'], s, count=1)
    m = re.search(r'<script type="application/ld\+json">(.*?)</script>', s, re.S)
    ld = json.loads(m.group(1))
    for g in ld['@graph']:
        if g['@type'] == 'WebPage':
            g.update({'@id': SITE + url + '#page', 'url': SITE + url, 'name': seo_title, 'description': desc, 'breadcrumb': {'@id': SITE + url + '#crumbs'}})
        elif g['@type'] == 'CreativeWork':
            men = {'@type': 'CreativeWork', 'name': a['headline'], 'datePublished': day.isoformat(), 'publisher': {'@type': 'Organization', 'name': a['outlet']}}
            if a.get('url'): men['url'] = a['url']
            if wb: men['archivedAt'] = wb
            g.update({'@id': SITE + url + '#proof', 'name': title, 'url': SITE + url, 'description': desc,
                      'about': [{'@type': 'CreativeWork', '@id': SITE + '/drops/%d/#drop' % d['n'], 'name': 'Q drop #%d' % d['n'], 'url': SITE + '/drops/%d/' % d['n'], 'datePublished': d['dt'].isoformat()} for d in drops],
                      'mentions': [men]})
        elif g['@type'] == 'BreadcrumbList':
            g['@id'] = SITE + url + '#crumbs'; g['itemListElement'][3].update({'name': p['title'], 'item': SITE + url})
    s = s[:m.start(1)] + json.dumps(ld, ensure_ascii=False, separators=(',', ':')) + s[m.end(1):]
    return ensure_css(s)

def patch_page(i, p, s):
    blk = dots_html(p)
    if '<!-- qp-dots:begin -->' in s:
        s = re.sub(r'<!-- qp-dots:begin -->.*?<!-- qp-dots:end -->', lambda m: blk, s, count=1, flags=re.S)
    else:
        s = re.sub(r'<p class="qp-src">', lambda m: blk + '<p class="qp-src">', s, count=1)
    s = re.sub(r'<p class="qp-src">.*?</p>', lambda m: src_html(p), s, count=1, flags=re.S)
    s = re.sub(r'(</p>)<p class="dx-more">(?:Previous|Next):.*?</p>', lambda m: m.group(1) + nav_html(i), s, count=1, flags=re.S)
    return ensure_css(s)

def room_html():
    cards = []
    for p in PROOFS:
        dots, record = chain_for(p)
        tws = [o for k, _, o in dots if k == 'tweet']
        main = next((o for o in tws if o['main']), None)
        thumb = ''
        it = ans_item(p) if p.get('answer') else (main and main['it'])
        if it is None:
            it = (main and main['it']) or next((o['it'] for o in tws if o['it']), None) or (record[0][0] if record else None)
        if it and it.get('captures'):
            c = it['captures'][0]
            thumb = '<img loading="lazy" decoding="async" src="%s%s" width="%d" height="%d" alt="">' % (BASE, c['file'], c['w'], c['h'])
        else:
            thumb = '<span class="qpx-noimg">Q</span>'
        d0 = DROPS[p['drops'][0]]['dt']
        if p.get('answer'):
            day = ans_date(p); when = day.strftime('%b %-d, %Y'); g = day_gap(d0, day); what = (p.get('answer') or {}).get('what') or 'the news'
            gtxt = ('%s %s' % g) if g else 'the same day as'
        elif p['tweets']:
            t0 = tw_dt(p['tweets'][0]); gap = (t0 - d0).total_seconds()
            when = t0.strftime('%b %-d, %Y'); gtxt = '%s %s' % (gap_text(gap), 'before' if gap > 0 else 'after'); what = 'the tweet'
        else:
            day = ans_date(p); when = day.strftime('%b %-d, %Y'); g = day_gap(d0, day); what = 'the news'
            gtxt = ('%s %s' % g) if g else 'the same day as'

        nd = len(p['drops']); nt = len(tws); nr = len(record)
        bits = ['%d drop%s' % (nd, '' if nd == 1 else 's')] + (['%d tweet%s' % (nt, '' if nt == 1 else 's')] if nt else [])
        if nr: bits.append('%d more source%s' % (nr, '' if nr == 1 else 's'))
        cards.append('<li class="qpx-c"><a class="qpx-a" href="/q-proofs/%s/#dots"><span class="qpx-img">%s</span>'
                     '<span class="qpx-b"><span class="qpx-t">%s</span><span class="qpx-d">Q drop %s &middot; %s</span>'
                     '<span class="qpx-g">Drop posted <b>%s</b> %s</span><span class="qpx-n">%s</span></span></a>'
                     '<span class="qpx-l"><a href="/ledger.html#drop-%d">Q Drop Ledger</a><a href="%s">Book, p.&nbsp;%d</a></span></li>'
                     % (p['slug'], thumb, E(p['title']), drop_list(p['drops']), when, gtxt, what,
                        ' &middot; '.join(bits), p['drops'][0], bookp(first_page(p)), first_page(p)))
    return ('<!-- qp-room:begin --><section class="qpx" id="room" aria-labelledby="qpx-h">'
            '<h2 id="qpx-h" class="qpx-h">Q PROOFS <b class="qpx-num">%d</b></h2>'
            '<p class="qpx-lede">Each proof sets a Q drop beside the public record that answered it, with the time between them. '
            'Open one and follow the dots yourself. The count grows as each new proof is added.</p>'
            '<p class="qpx-src">Sourced through the rooms: <a href="/ledger.html">The Q-drop Ledger</a> &middot; '
            '<a href="/library/book-of-q-proofs/">The Book of Q Proofs, all %d sections</a> &middot; <a href="/x/">X Archive</a></p>'
            '<ol class="qpx-grid">%s</ol></section><!-- qp-room:end -->' % (len(PROOFS), len(BOOK['sections']), ''.join(cards)))

def index_list():
    def when(p):
        if p.get('answer'):
            d = ans_date(p); return 'news', d.isoformat(), d.strftime('%B %-d, %Y')
        if p['tweets']: d = tw_dt(p['tweets'][0]); return 'tweet', d.isoformat(), d.strftime('%B %-d, %Y')
        d = ans_date(p); return 'news', d.isoformat(), d.strftime('%B %-d, %Y')
    li = ''.join('<li><a href="/q-proofs/%s/">%s</a> <span class="n">Q drop %s &middot; %s <time datetime="%s">%s</time></span></li>'
                 % ((p['slug'], E(p['title']), drop_list(p['drops'])) + when(p)) for p in PROOFS)
    return '<ol class="dx-list qp-index">%s</ol>' % li

def patch_index():
    f = 'q-proofs/index.html'; s = open(f, encoding='utf-8').read()
    room = room_html()
    if '<!-- qp-room:begin -->' in s:
        s = re.sub(r'<!-- qp-room:begin -->.*?<!-- qp-room:end -->', lambda m: room, s, count=1, flags=re.S)
    else:
        s = s.replace('<h2>Q proofs, one by one</h2>', room + '<h2>Q proofs, one by one</h2>', 1)
    s = re.sub(r'<ol class="dx-list qp-index">.*?</ol>', lambda m: index_list(), s, count=1, flags=re.S)
    n = len(PROOFS)
    s = re.sub(r'<p class="dx-note">\d+ proofs where (?:both the drop and President Trump&rsquo;s tweet|the drop and the public record that answered it) can be checked today(?:, on X or in the Wayback Machine|, on X, in the news or in the Wayback Machine)?\.'
               r'(?: Each page shows the drop numbers, the tweet&rsquo;s exact words with its date and time, and the time between them\.| Each page shows the drop numbers, the exact words of the tweet or news report with its date, and the time between them\.)?',
               '<p class="dx-note">%d proofs where the drop and the public record that answered it can be checked today, on X, in the news or in the Wayback Machine. '
               'Each page shows the drop numbers, the exact words of the tweet or news report with its date, and the time between them.' % n, s, count=1)
    s = re.sub(r'(?:(?<=Donald Trump\. )|(?<=answered them\. ))\d+ proofs with the drop and the (?:tweet|public record) side', '%d proofs with the drop and the public record side' % n, s)
    m = re.search(r'<script type="application/ld\+json">(.*?)</script>', s, re.S)
    ld = json.loads(m.group(1))
    for g in ld['@graph']:
        if g.get('@type') == 'CollectionPage':
            g['description'] = re.sub(r'(?:(?<=Donald Trump\. )|(?<=answered them\. ))\d+ proofs with the drop and the (?:tweet|public record) side', '%d proofs with the drop and the public record side' % n, g['description'])
            g['hasPart']['numberOfItems'] = n
            g['hasPart']['itemListElement'] = [{'@type': 'ListItem', 'position': j + 1, 'url': SITE + '/q-proofs/%s/' % p['slug'], 'name': 'Q Proof: ' + p['title']} for j, p in enumerate(PROOFS)]
    s = s[:m.start(1)] + json.dumps(ld, ensure_ascii=False, separators=(',', ':')) + s[m.end(1):]
    open(f, 'w', encoding='utf-8').write(ensure_css(s))

def patch_drop_pages():
    """Add the 'Q Proof: ...' link on a drop page that lacks it (new proofs only)."""
    n_added = 0
    for p in PROOFS:
        for n in p['drops']:
            f = 'drops/%d/index.html' % n
            if not os.path.exists(f): continue
            s = open(f, encoding='utf-8').read()
            if '/q-proofs/%s/' % p['slug'] in s: continue
            li = '<li class="xl"><a href="/q-proofs/%s/">Q Proof: %s</a></li>' % (p['slug'], E(p['title']))
            s2 = re.sub(r'(<ul class="links">(?:<li class="xl">.*?</li>)*?)(<li><a href="/ledger\.html#drop-%d">)' % n, lambda m: m.group(1) + li + m.group(2), s, count=1)
            if s2 != s: open(f, 'w', encoding='utf-8').write(s2); n_added += 1
    return n_added

def write_drop_proofs():
    by = {}
    for p in PROOFS:
        for n in p['drops']: by.setdefault(str(n), []).append([p['slug'], p['title']])
    open('data/drop-proofs.js', 'w', encoding='utf-8').write(
        '/* Drop number -> Q proofs (tools/q-proofs-room-build.py, from data/q-proofs.json). Used by The Q-drop Ledger. */\n'
        'window.QPROOFS=%s;\n' % json.dumps(by, ensure_ascii=False, separators=(',', ':')))

def sitemaps():
    f = 'sitemaps/q-proofs.xml'
    if os.path.exists(f):
        s = open(f, encoding='utf-8').read()
        for p in PROOFS:
            loc = '%s/q-proofs/%s/' % (SITE, p['slug'])
            if loc not in s: s = s.replace('</urlset>', '  <url><loc>%s</loc><lastmod>2026-12-01</lastmod></url>\n</urlset>' % loc)
        open(f, 'w', encoding='utf-8').write(s)
    f = 'sitemaps/all-urls.txt'
    if os.path.exists(f):
        s = open(f, encoding='utf-8').read()
        add = [SITE + '/q-proofs/%s/' % p['slug'] for p in PROOFS if (SITE + '/q-proofs/%s/\n' % p['slug']) not in s]
        if add: open(f, 'w', encoding='utf-8').write(s.rstrip('\n') + '\n' + '\n'.join(add) + '\n')

if __name__ == '__main__':
    shell = open('q-proofs/stay/index.html', encoding='utf-8').read()
    made = patched = 0
    for i, p in enumerate(PROOFS):
        f = 'q-proofs/%s/index.html' % p['slug']
        if os.path.exists(f):
            s = open(f, encoding='utf-8').read(); open(f, 'w', encoding='utf-8').write(patch_page(i, p, s)); patched += 1
        else:
            os.makedirs(os.path.dirname(f), exist_ok=True); open(f, 'w', encoding='utf-8').write(new_page(i, p, shell)); made += 1
    patch_index(); write_drop_proofs(); nd = patch_drop_pages(); sitemaps()
    import importlib.util, sys
    spec = importlib.util.spec_from_file_location('q_proofs_share_build', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'q-proofs-share-build.py'))
    share_build = importlib.util.module_from_spec(spec); spec.loader.exec_module(share_build); share_build.run()
    print('proof pages patched: %d, new: %d, room cards: %d, drop pages linked: %d' % (patched, made, len(PROOFS), nd))
