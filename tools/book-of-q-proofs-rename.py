#!/usr/bin/env python3
"""One-time rename and cleanup for The Book of Q Proofs (2026-11-28; Duck approved 5:55 PM ET).

Name "The Book of Q Proofs", clean address /library/book-of-q-proofs/ with redirects, older copy (TRD-0063),
pages 29/30/31 (TRD-0060/61/62) and the cover PDF (TRD-0081) removed. TRD-0059 (Duck's file) keeps its catalog number.
Surgical edits only (no generator run). Safe to run twice. Run from the repo root, then run tools/book-of-q-proofs-build.py.
It never touches R2 or Cloudflare.
"""
import json, re, os, subprocess, html, glob
SITE = 'https://therubberduck.net'
NEW = 'book-of-q-proofs'
OLD = {  # old library slug -> where its stub sends the reader
    'book-of-q-proofs-v1-5': '/library/%s/' % NEW,
    'book-of-q-proofs-v1-5-2': '/library/%s/' % NEW,
    'book-of-q-proofs-v1-5-29': '/library/%s/#b7' % NEW,
    'book-of-q-proofs-v1-5-30': '/library/%s/#b7' % NEW,
    'book-of-q-proofs-v1-5-31': '/library/%s/#b7' % NEW,
    'cover': '/library/%s/' % NEW,
}
REMOVE_IDS = ['TRD-0060', 'TRD-0061', 'TRD-0062', 'TRD-0063', 'TRD-0081']
E = lambda s: html.escape(s, quote=True)
NEW_DESC = 'The Book of Q Proofs, version 1.5 dated 10/26/2018: 609 pages with 99 proofs that set Q drops beside the public record that answered them.'
NEW_KW = 'book of q proofs q proofs v1.5 2018 q anon trump tweets drops timeline cover'
SITE_DESC = ('The Book of Q Proofs, version 1.5 (October 26, 2018): 609 pages and 99 proofs that set Q drops beside the public record that answered them. '
             'Read it free, with each proof linked to its drops in The Drop Ledger and to its own page.')

def rd(p): return open(p, encoding='utf-8').read()
def wr(p, s): open(p, 'w', encoding='utf-8').write(s)

# 1. pdfs.html DOCS (text-level so nothing else in the array changes)
s = rd('pdfs.html'); i = s.index('var DOCS = ') + len('var DOCS = ')
dec = json.JSONDecoder(); pos = i + 1; elems = []
while True:
    obj, end = dec.raw_decode(s, pos); elems.append((obj, s[pos:end])); pos = end
    if s[pos] == ',': pos += 1; continue
    assert s[pos] == ']'; pos += 1; break
out = []
for obj, txt in elems:
    if obj['id'] in REMOVE_IDS: continue
    if obj['id'] == 'TRD-0059':
        obj.update({'file': 'scif/pdfs/book-of-q-proofs.pdf', 'name': 'book-of-q-proofs.pdf', 'title': 'The Book of Q Proofs', 'desc': NEW_DESC, 'kw': NEW_KW,
                    'thumb': 'scif/assets/thumbs/book-of-q-proofs.png'})
        txt = json.dumps(obj, ensure_ascii=False, separators=(',', ':'))
    out.append(txt)
new_arr = '[' + ','.join(out) + ']'
s = s[:i] + new_arr + s[pos:]
# the semantic filter in the inside-the-files search: ignore index hits for documents no longer on the shelf
old = 'res.docs=res.docs.filter(function(d){return filter==="ALL"||(DOCS.filter(function(x){return x.id===d.id;})[0]||{}).level===filter;});'
new = 'res.docs=res.docs.filter(function(d){var dd=DOCS.filter(function(x){return x.id===d.id;})[0];return !!dd&&(filter==="ALL"||dd.level===filter);});'
if old in s: s = s.replace(old, new, 1)
wr('pdfs.html', s)

# 2. tools JSON
t = rd('tools/library-slugs.json'); lines = t.split('\n'); keep = []
for ln in lines:
    m = re.match(r'"(TRD-\d+)":', ln)
    if m and m.group(1) in REMOVE_IDS: continue
    if m and m.group(1) == 'TRD-0059': ln = re.sub(r'"[^"]*"(,?)\s*$', r'"%s"\1' % NEW, ln)
    keep.append(ln)
t2 = '\n'.join(keep)
json.loads(re.sub(r',(\s*})', r'\1', t2))   # still valid JSON (a trailing comma on the new last line is fixed below if needed)
wr('tools/library-slugs.json', re.sub(r',(\s*\n?})\s*$', r'\1', t2) if re.search(r',\s*}\s*$', t2) else t2)
d = json.load(open('tools/scif-labels.json', encoding='utf-8'))
for k in REMOVE_IDS: d.pop(k, None)
d['TRD-0059'] = {'title': 'The Book of Q Proofs', 'desc': NEW_DESC, 'topic': 'Q DROPS', 'kw': NEW_KW}
wr('tools/scif-labels.json', json.dumps(d, ensure_ascii=False, indent=1) + '\n')
d = json.load(open('tools/library-names.json', encoding='utf-8'))
for k in REMOVE_IDS: d.pop(k, None)
d['TRD-0059'] = {'title': 'The Book of Q Proofs', 'about': NEW_DESC, 'source': 'Duck\u2019s rename 2026-11-28: the cover page inside the PDF reads THE BOOK OF Q PROOFS'}
wr('tools/library-names.json', json.dumps(d, ensure_ascii=False, indent=1))

# 3. library index (Q DROPS shelf and the document count)
s = rd('library/index.html')
m = re.search(r'<h2>Q DROPS</h2><ul class="list">(.*?)</ul>', s, re.S)
lis = re.findall(r'<li>.*?</li>', m.group(1), re.S)
isold = lambda li: any('/library/%s/"' % o in li for o in OLD)
n_old = sum(1 for li in lis if isold(li))
if n_old:
    outl = []; done = False
    for li in lis:
        if isold(li):
            if not done: outl.append('<li><a href="/library/%s/">The Book of Q Proofs</a> <span class="n">609 pages</span></li>' % NEW); done = True
        else: outl.append(li)
    s = s[:m.start(1)] + ''.join(outl) + s[m.end(1):]
    s = s.replace('244 Free PDFs', '239 Free PDFs').replace('244 public documents', '239 public documents').replace('244 documents, grouped', '239 documents, grouped')
    wr('library/index.html', s)

# 4. sibling pages' "More on Q DROPS" lists (and any other page linking an old slug)
for f in glob.glob('library/*/index.html'):
    slug = f.split('/')[1]
    if slug in OLD or slug == NEW: continue
    s = rd(f)
    if not any('/library/%s/' % o in s for o in OLD): continue
    m = re.search(r'(<h2>More on [^<]*</h2><ul class="list">)(.*?)(</ul>)', s, re.S)
    if not m: continue
    lis = re.findall(r'<li>.*?</li>', m.group(2), re.S); outl = []; done = False
    for li in lis:
        if isold(li):
            if not done: outl.append('<li><a href="/library/%s/">The Book of Q Proofs</a></li>' % NEW); done = True
        else: outl.append(li)
    wr(f, s[:m.start(2)] + ''.join(outl) + s[m.end(2):])

# 5. /q-proofs/ index: one book link instead of five, and the generator that writes it
s = rd('q-proofs/index.html')
m = re.search(r'<h2>The Book of Q Proofs</h2><p>Proof collections in SCI\[F\], each with its own page and PDF\.</p><ul class="links">.*?</ul>', s, re.S)
if m:
    s = s[:m.start()] + ('<h2>The Book of Q Proofs</h2><p>The full book in SCI[F], with every one of its 99 sections linked to its page in the book and, where it has one, to its proof page.</p>'
                         '<ul class="links"><li><a href="/library/%s/">The Book of Q Proofs, version 1.5 (609 pages)</a></li></ul>' % NEW) + s[m.end():]
    wr('q-proofs/index.html', s)
g = rd('tools/seo-deltas-build.py')
old = "    pdfs = [('book-of-q-proofs-v1-5', 'Book of Q Proofs, version 1.5')] + [('book-of-q-proofs-v1-5-%s' % s, 'Book of Q Proofs, version 1.5, edition %s' % s) for s in ('2', '29', '30', '31')]\n"
if old in g:
    g = g.replace(old, "    pdfs = [('book-of-q-proofs', 'The Book of Q Proofs, version 1.5 (609 pages)')]\n")
    g = g.replace("'<h2>The Book of Q Proofs</h2><p>Proof collections in SCI[F], each with its own page and PDF.</p><ul class=\"links\">%s</ul>'",
                  "'<h2>The Book of Q Proofs</h2><p>The full book in SCI[F], with every one of its 99 sections linked to its page in the book and, where it has one, to its proof page.</p><ul class=\"links\">%s</ul>'")
    wr('tools/seo-deltas-build.py', g)

# 6. sitemaps
s = rd('sitemaps/library.xml'); ls = s.split('\n'); outl = []
for ln in ls:
    if any('/library/%s/<' % o in ln for o in OLD): continue
    outl.append(ln)
s = '\n'.join(outl)
if '/library/%s/<' % NEW not in s:
    s = s.replace('</urlset>', '  <url><loc>%s/library/%s/</loc><lastmod>2026-11-28</lastmod><image:image><image:loc>%s/images/brand/og-book-of-q-proofs.jpg</image:loc></image:image></url>\n</urlset>' % (SITE, NEW, SITE))
wr('sitemaps/library.xml', s)
s = rd('sitemaps/all-urls.txt'); ls = s.split('\n'); outl = [ln for ln in ls if ln.replace(SITE, '') not in ['/library/%s/' % o for o in OLD]]
if SITE + '/library/%s/' % NEW not in outl:
    k = len(outl) - 1
    while k >= 0 and not outl[k]: k -= 1
    outl.insert(k + 1, SITE + '/library/%s/' % NEW)
wr('sitemaps/all-urls.txt', '\n'.join(outl))

# 7. site search rows (type 2 = PDF)
d = json.load(open('assets/search/site-index.json', encoding='utf-8')); rows = []
oldurls = {'/library/%s/' % o for o in OLD}
for r in d['rows']:
    if r[0] == 2 and r[2] in oldurls:
        if r[2] == '/library/book-of-q-proofs-v1-5-2/':
            d_ = SITE_DESC if len(SITE_DESC) <= 158 else SITE_DESC[:157].rsplit(' ', 1)[0] + '\u2026'
            rows.append([2, 'The Book of Q Proofs (PDF)', '/library/%s/' % NEW, d_])
        continue
    rows.append(r)
d['rows'] = rows
wr('assets/search/site-index.json', json.dumps(d, ensure_ascii=False, separators=(',', ':')))
s = rd('assets/trd/sitenav.js'); s = re.sub(r"site-index\.json\?v=20261128c", 'site-index.json?v=20261128d', s); wr('assets/trd/sitenav.js', s)

# 8. redirect stubs (GitHub Pages cannot send a 301; Cloudflare rules do that, see tools/cloudflare/)
STUB = ('<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        '<title>The Book of Q Proofs | The Rubber Duck\u2122</title>\n<meta name="robots" content="noindex, follow">\n'
        '<link rel="canonical" href="{canon}">\n<meta http-equiv="refresh" content="0; url={to}">\n'
        '<script>location.replace({to_js});</script>\n</head>\n<body style="margin:0;background:#0d0b08;color:#f3ead6;font:16px/1.6 system-ui,sans-serif">\n'
        '<p style="padding:24px">This page moved to <a style="color:#e3a82b" href="{to}">The Book of Q Proofs</a>.</p>\n</body>\n</html>\n')
for o, to in OLD.items():
    canon = SITE + to.split('#')[0]
    wr('library/%s/index.html' % o, STUB.format(canon=canon, to=to, to_js=json.dumps(to)))

# 9. old thumbnails of the removed documents (kept in git history)
for f in ['COVER', 'book-of-q-proofs-v1-5', 'book-of-q-proofs-v1-5_29', 'book-of-q-proofs-v1-5_30', 'book-of-q-proofs-v1-5_31', 'book-of-q-proofs-v1-5_2_']:
    for p in ('scif/assets/thumbs/%s.png' % f, 'scif/assets/thumbs/w240/%s.webp' % f, 'scif/assets/thumbs/w480/%s.webp' % f):
        if os.path.exists(p): subprocess.run(['git', 'rm', '-q', '-f', p], check=True)
print('rename and cleanup applied')
