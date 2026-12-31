#!/usr/bin/env python3
"""Apply Q Proofs share menus and data-derived counts without regenerating pages.
Run from the repo root: python3 tools/q-proofs-share-build.py
"""
import os, re, json, html, hashlib, subprocess

SITE = 'https://therubberduck.net'
VERSION = '20261230qps'
E = lambda s: html.escape(str(s), quote=True)

def read(f):
    with open(f, encoding='utf-8', newline='') as h: return h.read()

def write(f, s):
    if not os.path.exists(f) or read(f) != s:
        with open(f, 'w', encoding='utf-8', newline='') as h: h.write(s)

ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3"/><path d="m7.5 7.5 4.5-4.5 4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>'

def button(p=None, card=False):
    path = '/q-proofs/%s/' % p['slug'] if p else '/q-proofs/'
    title = 'Q Proof: %s' % p['title'] if p else 'Q Proofs'
    label = 'Share this proof' if p and not card else ('Share' if p else 'Share this room')
    cls = 'qps-row qps-card' if card else 'qps-row'
    link = ('<a class="qps-link" href="%s" aria-label="%s">%s</a>' %
            (E(path), E('Permanent link to ' + title), 'View proof' if card else 'Permanent link'))
    return ('<!-- qps:begin --><div class="%s"><button type="button" class="qps-btn" data-qps-url="%s" data-qps-title="%s" '
            'aria-label="%s" aria-haspopup="dialog" aria-expanded="false">%s<span>%s</span></button>%s</div><!-- qps:end -->'
            % (cls, E(SITE + path), E(title), E('Share ' + title), ICON, label, link))

def strip(s):
    # Remove generated blocks; collapse blank lines left before the end of main below.
    s = re.sub(r'<!-- qps:begin -->.*?<!-- qps:end -->', '', s, flags=re.S)
    s = re.sub(r'\n+(?=</main>)', lambda m: chr(10), s)
    return s

def assets(s, sharing=True):
    tags = []
    if sharing:
        tags.append('<link rel="stylesheet" href="/assets/seo/q-proofs-share.css?v=%s">' % VERSION)
    tags.append('<script src="/assets/trd/q-proofs-share.js?v=%s" defer data-trd-keep></script>' % VERSION)
    block = '<!-- qps-assets:begin -->' + ''.join(tags) + '<!-- qps-assets:end -->\n'
    s = re.sub(r'<!-- qps-assets:begin -->.*?<!-- qps-assets:end -->\n?', '', s, flags=re.S)
    assert '</head>' in s
    return s.replace('</head>', block + '</head>', 1)

def get_meta(s, key):
    for m in re.finditer(r'<meta\b[^>]*>', s):
        tag = m.group(0)
        if re.search(r'\b(?:property|name)="%s"' % re.escape(key), tag):
            c = re.search(r'\bcontent="([^"]*)"', tag)
            if c: return html.unescape(c.group(1))
    return ''

def set_meta(s, attr, key, value):
    new = '<meta %s="%s" content="%s">' % (attr, key, E(value))
    found = False
    def rep(m):
        nonlocal found
        tag = m.group(0)
        if re.search(r'\b(?:property|name)="%s"' % re.escape(key), tag):
            if found: return ''
            found = True
            return new
        return tag
    s = re.sub(r'<meta\b[^>]*>', rep, s)
    if not found: s = s.replace('</head>', new + '\n</head>', 1)
    return s

def preview(p):
    return '/images/brand/q-proofs-share/%s-20261230.jpg' % p['slug']

def metadata(s, p=None):
    title = get_meta(s, 'og:title') or html.unescape(re.search(r'<title>(.*?)</title>', s, re.S).group(1))
    desc = get_meta(s, 'og:description') or get_meta(s, 'description')
    url = SITE + ('/q-proofs/%s/' % p['slug'] if p else '/q-proofs/')
    if p and os.path.isfile(preview(p).lstrip('/')):
        image = SITE + preview(p)
        w, h = 1200, 630
        alt = 'Q Proof: %s. Q drop %s set beside the public record. The Rubber Duck.' % (p['title'], ', '.join('#%d' % n for n in p['drops']))
    else:
        image = get_meta(s, 'og:image') or SITE + '/images/brand/room-q-proofs-20261219.jpg'
        w = get_meta(s, 'og:image:width') or '1200'
        h = get_meta(s, 'og:image:height') or '630'
        alt = get_meta(s, 'og:image:alt') or title
    for k, v in [('og:title',title),('og:description',desc),('og:url',url),('og:image',image),
                 ('og:image:type','image/jpeg'),('og:image:width',str(w)),('og:image:height',str(h)),('og:image:alt',alt)]:
        s = set_meta(s, 'property', k, v)
    for k, v in [('twitter:card','summary_large_image'),('twitter:title',title),('twitter:description',desc),
                 ('twitter:image',image),('twitter:image:alt',alt)]:
        s = set_meta(s, 'name', k, v)
    return s

def count_span(n):
    return '<b class="qps-count" data-qps-count style="font-weight:inherit">%d</b>' % n

def run():
    proofs = json.loads(read('data/q-proofs.json'))['proofs']
    n = len(proofs)
    by = {p['slug']: p for p in proofs}

    for p in proofs:
        f = 'q-proofs/%s/index.html' % p['slug']
        s = strip(read(f))
        s, k = re.subn(r'(</h1><p class="lede">.*?</p>)', lambda m: m.group(1) + button(p), s, count=1, flags=re.S)
        if not k:
            s, k = re.subn(r'(</h1>)', lambda m: m.group(1) + button(p), s, count=1)
        assert k, f
        s = s.replace('</main>', button(p) + '</main>', 1)
        write(f, assets(metadata(s, p)))

    f = 'q-proofs/index.html'
    s = strip(read(f))
    def card(m):
        whole = m.group(0)
        slug = re.search(r'href="/q-proofs/([^/"]+)/', whole).group(1)
        p = by[slug]
        whole = re.sub(r'^<li class="qpx-c"(?: id="[^"]*")?>', '<li class="qpx-c" id="proof-%s">' % E(slug), whole, count=1)
        return whole[:-5] + button(p, card=True) + '</li>'
    s, k = re.subn(r'<li class="qpx-c"(?: id="[^"]*")?>.*?</li>', card, s, flags=re.S)
    assert k == n, (k,n)
    s = re.sub(r'(<h1>Q Proofs</h1>)', lambda m: m.group(1) + button(), s, count=1)

    def listing(m):
        def item(q):
            li, slug = q.group(0), q.group(1)
            return li[:-5] + button(by[slug], card=True) + '</li>'
        return m.group(1) + re.sub(r'<li><a href="/q-proofs/([^/"]+)/">.*?</li>', item, m.group(2), flags=re.S) + m.group(3)
    s = re.sub(r'(<ol class="dx-list qp-index">)(.*?)(</ol>)', listing, s, count=1, flags=re.S)
    write(f, s)

    sync_counts(proofs)
    s = read(f)
    write(f, assets(metadata(s)))
    sync_sitemaps(proofs)

def sync_counts(proofs):
    n = len(proofs)
    ns = str(n)
    files = subprocess.check_output(['git','ls-files','-z']).decode().split('\0')
    candidates = [f for f in files if f and (
        f in ('index.html','app/index.html','q-proofs/index.html','llms.txt','llms-full.txt',
              'assets/search/site-index.json','assets/trd/search-intents.js','what-is-qanon/index.html',
              'ru/what-is-qanon/index.html','ru/Qdrops/index.html','library/cover/index.html')
        or re.match(r'[^/]+/index\.html$',f)
        or re.match(r'library/book-of-q-proofs[^/]*/index\.html$',f))]
    # Case-insensitive matching for the English explanatory page.
    for f in candidates:
        s = read(f)
        old = s
        is_html = f.endswith('.html')
        num = r'(?:<b class="qps-count" data-qps-count style="font-weight:inherit">)?(\d+)(?:</b>)?'
        pairs = [
          (r'answered them\. ', r' proofs with the drop and the public record side by side'),
          (r'(?<=[>\s])', r' proofs have pages so far'),
          (r'(?<=[>\s])', r' of the 99 proofs in the'),
          (r'(?<=[>\s])', r' of those have their own pages on this site so far'),
          (r'The Q Proofs room on The Rubber Duck: a Q proof is a Q drop set beside the public record that answered it\. ', r' proofs\.'),
          (r'(?<=[>\s])', r' proofs where the drop and the public record that answered it can be checked today'),
          (r'own page here ' + chr(92) + '(', r' of 99 so far'),
          (r'у ', r' из 99 proofs'),
          (r'у ', r' из них на этом сайте уже есть свои страницы'),
          (r'Q proofs</a> — ', r' proof: drop'),
          (r'Q proofs</a>\s*-\s*', r' proofs with the drop and the public record side by side'),
          (r'Q Proofs \u00b7 ', r' pages'),
        ]
        for prefix, suffix in pairs:
            # Russian/English prefixes can be consumed by a more specific pattern; keep runs stable.
            pattern = '(' + prefix + ')' + num + '()(' + suffix + ')'
            s = patch(s, pattern, n, is_html)

        s = re.sub(r'(<b class="qp-num" data-qp-count>)\d+(</b>)', lambda m: m.group(1)+ns+m.group(2), s)
        s = re.sub(r'(<b class="qpx-num"(?: data-qps-count)?>)\d+(</b>)', lambda m: '<b class="qpx-num" data-qps-count>'+ns+m.group(2), s)
        s = re.sub(r'(<span id="qpCount"(?: data-qps-count)?>)\d+(</span>)', lambda m: '<span id="qpCount" data-qps-count>'+ns+m.group(2), s)
        def label(m):
            tag = m.group(0)
            a = re.search(r'aria-label="([^"]*)"', tag)
            tpl = re.search(r'data-qp-label-tpl="([^"]*)"', tag)
            if not a: return tag
            template = tpl.group(1) if tpl else re.sub(r'\b\d+(?= proofs)', '{n}', a.group(1))
            tag = tag[:a.start(1)] + template.replace('{n}',ns) + tag[a.end(1):]
            return tag
        s = re.sub(r'<a\b[^>]*\bdata-qp-count-label\b[^>]*>', label, s)
        s = re.sub(r'("name":"Proofs with their own page","numberOfItems":)\d+', lambda m:m.group(1)+ns, s)
        if f == 'llms.txt':
            s = re.sub(r'(- \[Q Proofs\]\(https://therubberduck\.net/q-proofs/\): Q drops set beside the public record that answered them, and drops signed Q\+)(?: \(\d+ proofs\))?',
                       lambda m:m.group(1)+' (%d proofs)' % n, s)

        if is_html and ('class="qps-count"' in s or '<b class="qpx-num" data-qps-count>' in s or 'data-qp-count>' in s) and f != 'q-proofs/index.html':
            # Homepage cassettes already fetch the data through their existing homepage scripts.
            if 'class="qps-count"' in s:
                s = assets(s, sharing=False)
        if s != old: write(f,s)

    idx='assets/search/site-index.json'; ptr='assets/search/site-index.v.json'
    if os.path.exists(idx) and os.path.exists(ptr):
        write(ptr,json.dumps({'h':hashlib.sha256(open(idx,'rb').read()).hexdigest()[:10]},separators=(',',':'))+'\n')

def patch(s, pattern, n, is_html):
    def rep(m):
        val=str(n)
        if is_html:
            before=s[:m.start(2)]
            in_tag=before.rfind('<')>before.rfind('>')
            in_script=before.rfind('<script')>before.rfind('</script>')
            if not in_tag and not in_script: val=count_span(n)
        return m.group(1)+val+m.group(4)
    return re.sub(pattern,rep,s,flags=re.I)

def sync_sitemaps(proofs):
    n=len(proofs)
    f='sitemaps/q-proofs.xml'
    s=read(f)
    if '<!-- q-proofs-count:' not in s:
        s=s.replace('<urlset ', '<!-- q-proofs-count: %d -->'+chr(10)+'<urlset ',1).replace('%d',str(n))
    else:
        s=re.sub(r'<!-- q-proofs-count: \d+ -->', '<!-- q-proofs-count: %d -->' % n,s)
    today=__import__('datetime').datetime.now(__import__('zoneinfo').ZoneInfo('America/New_York')).date().isoformat()
    for p in proofs:
        loc=SITE+'/q-proofs/%s/'%p['slug']
        if '<loc>%s</loc>'%loc not in s:
            s=s.replace('</urlset>','  <url><loc>%s</loc><lastmod>%s</lastmod></url>'+chr(10)+'</urlset>' % (loc,today))
    write(f,s)

if __name__ == '__main__':
    run()
