#!/usr/bin/env python3
"""Build the header search index for therubberduck.net.

Writes /assets/search/site-index.json: one small row per page in the archive
(rooms, Q drops, PDFs, videos, recordings, store items, the book, every meme and every DUCK SAUCE article).
X posts are searched by the X Archive's own static index (/x/data/), so the
header links straight into it with the query filled in.

Run from the repo root after adding pages:  python3 tools/site-search-build.py
"""
import html, json, os, re, glob, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
TYPES = ['Room', 'Q drop', 'PDF', 'Video', 'Recording', 'Collectible', 'Book', 'Meme', 'Duck Sauce', 'Q proof', 'Song']
rows = []
def clean(s, n=None):
    s = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s or ''))).strip()
    if n and len(s) > n: s = s[:n].rsplit(' ', 1)[0] + '…'
    return s
def page(path):
    s = open(path, encoding='utf-8', errors='replace').read()
    t = re.search(r'<title>(.*?)</title>', s, re.S)
    d = re.search(r'<meta name="description" content="(.*?)"', s, re.S)
    t = clean(t.group(1)) if t else ''
    t = re.sub(r'\s*\|\s*(DUCK SAUCE|The Rubber Duck™|The Rubber Duck&trade;|Rubber Duck Merch & Exchange Mall).*$', '', t)
    return t, clean(d.group(1), 220) if d else ''
ROOMS = [('index.html', '/', 'Home'), ('videos.html', '/videos.html', 'Private Theater (videos)'),
         ('listening-room.html', '/listening-room.html', 'The Listening Room (recordings)'),
         ('pdfs.html', '/pdfs.html', 'SCI[F] (PDFs)'), ('eo-library/index.html', '/eo-library/', 'Executive Order Library (President Trump)'), ('ledger.html', '/ledger.html', 'The Q-drop Ledger (every Q drop)'),
         ('memes.html', '/memes.html', 'The Meme Dump'), ('x/index.html', '/x/', 'X Archive'),
         ('album.html', '/album.html', 'The Red Pill Album'), ('merch.html', '/merch.html', 'Rubber Duck Merch & Exchange Mall (store)'),
         ('sponsor.html', '/sponsor.html', 'Sponsor the Site'), ('Qdrops/index.html', '/Qdrops/', 'Q Drops Archive: What People Call QAnon — 4,966 Posts'),
         ('newsroom.html', '/newsroom.html', 'DUCK SAUCE (the Newsroom)'),
         ('q-proofs/index.html', '/q-proofs/', 'Q Proofs (drops beside the public record)'),
         ('process.html', '/process.html', 'The Process (how a Q drop was worked)'),
         ('what-is-qanon/index.html', '/what-is-qanon/', 'What Is QAnon? The Original Q Drops, in One Archive'),
         ('ru/what-is-qanon/index.html', '/ru/what-is-qanon/', 'Что такое QAnon: исходные Q drops в одном архиве'),
         ('ru/Qdrops/index.html', '/ru/Qdrops/', 'Архив Q drops: то, что называют QAnon — 4 966 постов'),
         ('ru/index.html', '/ru/', 'The Rubber Duck™ — Архив Q drops (русский вход)')]
FROZEN = {'ledger.html': 'Every Q drop, dated and searchable.',      # frozen pages: never opened by this script
          'album.html': 'The Red Pill Album by The Rubber Duck: 22 tracks, play it right here.'}
PHOTO_SEARCH = (0, 'Photo Search (drop images)', '/ledger.html?view=photos',
                'Search every photo, screenshot, meme and graphic that appeared in a Q drop, by caption, filename, number or type.')
for f, u, name in ROOMS:
    if f in FROZEN: rows.append([0, name, u, FROZEN[f]])
    elif os.path.exists(f):
        t, d = page(f); rows.append([0, name, u, d])
rows.append(list(PHOTO_SEARCH))
# TRD-0087 stays on the shelf and at this page. It is never a search row.
SKIP_URLS = {'/library/epstein-black-book/'}
def section(folder, ti):
    for f in sorted(glob.glob(folder + '/*/index.html')):
        u = '/' + os.path.dirname(f) + '/'
        if u in SKIP_URLS:
            continue
        t, d = page(f); rows.append([ti, t, u, d])
def num(f):
    m = re.search(r'/(\d+)/index\.html$', f); return int(m.group(1)) if m else 0
for f in sorted(glob.glob('drops/*/index.html'), key=num):
    if not num(f): continue
    t, d = page(f); rows.append([1, re.sub(r':\s*Full Text$', '', t), '/' + os.path.dirname(f) + '/', d])

# TRD-0246 is the Wikimedia unredacted scan. Its library home is the existing
# /library/epstein-black-book/ page (which stays out of the title index, because
# that URL is the TRD-0087 card). Add an explicit title row that opens the viewer.
rows.append([2, 'Jeffrey Epstein Little Black Book unredacted (Internet Archive, 2020) (PDF)',
             '/pdfs.html?open=TRD-0246',
             'Wikimedia Commons file “Jeffrey Epstein Little Black Book unredacted.pdf,” from the Internet Archive (posted 9 July 2020; author unknown). Public domain. 95 unredacted pages; catalog no. TRD-0246.'])
section('library', 2); section('watch', 3); section('listen', 4); section('shop', 5); section('book', 6)
# A SCI[F] document with no /library/<slug>/ page yet (a new intake on a preview) still gets a title row,
# which opens the viewer. TRD-0087 never gets a row (Duck, Nov 28). Ids in tools/library-slugs.json already have one.
NO_TITLE_ROW = {'TRD-0087'}
_lib = set(json.load(open('tools/library-slugs.json', encoding='utf-8')))
_seen = {r[2] for r in rows}
for _d in json.loads(re.search(r'var DOCS = (\[.*?\]);\n', open('pdfs.html', encoding='utf-8').read(), re.S).group(1)):
    _u = '/pdfs.html?open=' + _d['id']
    if _d['id'] in _lib or _d['id'] in NO_TITLE_ROW or _u in _seen:
        continue
    rows.append([2, _d['title'] + ' (PDF)', _u, clean(_d.get('desc'), 220)])
# DUCK SAUCE: one title row per article folder newsroom/<slug>/index.html (new articles are picked up on the next run).
section('newsroom', 8)
# Q PROOFS: one row per proof page q-proofs/<slug>/index.html. SONGS: one row per track album/<slug>/index.html
# (the song pages are noindex for search engines; they are still part of the site's own search).
section('q-proofs', 9); section('album', 10)
m = json.load(open('memes/data/memes.json', encoding='utf-8'))
for it in m['items']:
    tags = ' '.join(x for x in (it.get('topics') or []) if x != 'text-in-image')
    ocr = clean(it.get('ocr') or '', 400)
    if ocr:
        tags = (tags + ' ' + ocr).strip()
    rows.append([7, it.get('title') or it['id'], '/memes/share/' + it['id'] + '.html', tags])
meta = json.load(open('x/data/meta.json'))
out = {'v': 1, 'built': datetime.date.today().isoformat(), 'types': TYPES, 'xPosts': meta['n'], 'rows': rows}
os.makedirs('assets/search', exist_ok=True)
OUT = os.environ.get('TRD_INDEX_OUT', 'assets/search/site-index.json')   # a preview writes a new versioned file instead
with open(OUT, 'w', encoding='utf-8') as fh:
    json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'rows;', os.path.getsize(OUT) // 1024, 'KB;', meta['n'], 'X posts via /x/', '->', OUT)
if OUT == 'assets/search/site-index.json':   # keep the header search's content-hash pointer in step (tools/search-index-pointer.py)
    import hashlib
    with open('assets/search/site-index.v.json', 'w', encoding='utf-8') as fh:
        fh.write(json.dumps({'h': hashlib.sha256(open(OUT, 'rb').read()).hexdigest()[:10]}, separators=(',', ':')) + '\n')
