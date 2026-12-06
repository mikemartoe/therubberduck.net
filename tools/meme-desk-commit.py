#!/usr/bin/env python3
"""Persist pending Meme Desk uploads into the repo, then ack the Worker.

Reads new items from the desk's /desk/m/api/pending endpoint (INTAKE_PULL_SECRET),
appends them to memes/data/memes.json, writes memes/share/<id>.html, and adds a
row to assets/search/site-index.json (title, keywords and OCR text). Images
already live on R2. After a successful commit, POST /desk/m/api/ack so the
temporary overlay can drop those ids.

    INTAKE_PULL_SECRET=... python3 tools/meme-desk-commit.py
    python3 tools/meme-desk-commit.py --delete-id some-id   # remove a test item from the dump after it was committed
"""
import argparse, datetime, html, json, os, sys, urllib.error, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = os.environ.get('MEME_DESK_URL', 'https://therubberduck.net')
API = SITE.rstrip('/') + '/desk/m/api'
TZ = datetime.timezone(datetime.timedelta(hours=-5))  # report dates in ET; generated stamp uses local run date


def today():
    return datetime.datetime.now(datetime.timezone.utc).astimezone(
        datetime.timezone(datetime.timedelta(hours=-5))
    ).date().isoformat()


def secret():
    s = os.environ.get('INTAKE_PULL_SECRET', '').strip()
    if s:
        return s
    path = os.environ.get('INTAKE_PULL_SECRET_FILE', '/workspace/.secrets/meme-desk-pull-secret.txt')
    if os.path.exists(path):
        return open(path, encoding='utf-8').read().strip()
    raise SystemExit('INTAKE_PULL_SECRET is not set')


def req(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    r = urllib.request.Request(
        API + path,
        data=data,
        method=method,
        headers={
            'Authorization': 'Bearer ' + secret(),
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            'User-Agent': 'trd-meme-desk-commit',
        },
    )
    try:
        with urllib.request.urlopen(r, timeout=60) as res:
            return json.load(res)
    except urllib.error.HTTPError as e:
        raise SystemExit(f'{method} {path} failed: {e.code} {e.read()[:300]!r}')


def esc(s):
    return html.escape(s or '', quote=True)


def share_html(it):
    mid = it['id']
    title = (it.get('title') or mid).strip()
    topics = [t for t in (it.get('topics') or [])][:4]
    t_full = '%s | The Meme Dump | The Rubber Duck™' % title
    desc = "A meme from The Rubber Duck's Meme Dump%s. Open it, download it or share it at therubberduck.net." % (
        (': ' + ', '.join(topics)) if topics else '')
    url = 'https://therubberduck.net/memes/share/%s.html' % mid
    img = 'https://memes.therubberduck.net/memes/card2/%s.jpg' % mid
    dest = '/memes.html#' + mid
    alt = '%s, from The Rubber Duck Meme Dump' % title
    ld = json.dumps({
        '@context': 'https://schema.org',
        '@type': 'ImageObject',
        'name': title,
        'caption': alt,
        'contentUrl': img,
        'url': url,
        'creator': {'@type': 'Person', 'name': 'The Rubber Duck'},
        'encodingFormat': 'image/jpeg',
        'width': 1200,
        'height': 630,
        'isPartOf': {'@type': 'CollectionPage', 'name': 'The Meme Dump', 'url': 'https://therubberduck.net/memes.html'},
    }, ensure_ascii=False, separators=(',', ':'))
    return '''<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>{t}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, follow">
<meta name="description" content="{d}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="The Rubber Duck&trade;">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:url" content="{u}">
<meta property="og:image" content="{i}">
<meta property="og:image:secure_url" content="{i}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{a}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@TheRubberDuck79">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}">
<meta name="twitter:image" content="{i}">
<meta name="twitter:image:alt" content="{a}">
<link rel="canonical" href="{u}">
<script type="application/ld+json">{ld}</script>
<meta http-equiv="refresh" content="0; url={dest}">
<script>location.replace("/memes.html"+location.search+{hashjs});</script>
<style>body{{margin:0;background:#140e09;color:#f6e3b4;font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}}a{{color:#e3a82b}}</style>
</head><body><p>Opening the meme in <a href="{dest}">The Meme Dump</a>.</p></body></html>
'''.format(t=esc(t_full), d=esc(desc), u=esc(url), i=esc(img), a=esc(alt),
           dest=esc(dest), hashjs=json.dumps('#' + mid), ld=ld)


def search_row(it):
    tags = ' '.join(x for x in (it.get('topics') or []) if x != 'text-in-image')
    ocr = ' '.join(str(it.get('ocr') or '').split())
    if ocr:
        if len(ocr) > 400:
            ocr = ocr[:400].rsplit(' ', 1)[0] + '…'
        tags = (tags + ' ' + ocr).strip()
    return [7, it.get('title') or it['id'], '/memes/share/' + it['id'] + '.html', tags]


def load_memes():
    path = os.path.join(ROOT, 'memes/data/memes.json')
    with open(path, encoding='utf-8') as f:
        return path, json.load(f)


def persist(items):
    memes_path, memes = load_memes()
    have = {it['id'] for it in memes.get('items') or []}
    added = []
    for it in items:
        mid = it.get('id')
        if not mid or mid in have:
            if mid:
                added.append(mid)  # already in git; still ack
            continue
        memes['items'].append(it)
        have.add(mid)
        added.append(mid)
        page = os.path.join(ROOT, 'memes/share', mid + '.html')
        with open(page, 'w', encoding='utf-8') as f:
            f.write(share_html(it))
    if not added:
        return []
    # Only bump count/generated when something new actually landed
    new_count = len(memes['items'])
    if new_count != memes.get('count'):
        memes['count'] = new_count
        memes['generated'] = today()
        with open(memes_path, 'w', encoding='utf-8') as f:
            json.dump(memes, f, ensure_ascii=False, indent=2)
            f.write('\n')
        idx_path = os.path.join(ROOT, 'assets/search/site-index.json')
        idx = json.load(open(idx_path, encoding='utf-8'))
        hrefs = {r[2] for r in idx.get('rows') or [] if r}
        changed = False
        for it in items:
            row = search_row(it)
            if row[2] not in hrefs:
                idx.setdefault('rows', []).append(row)
                hrefs.add(row[2])
                changed = True
        if changed:
            idx['built'] = today()
            with open(idx_path, 'w', encoding='utf-8') as f:
                json.dump(idx, f, ensure_ascii=False, separators=(',', ':'))
            write_index_pointer()
    return added


def write_index_pointer():
    """New rows give site-index.json a new content hash; the header search reads it from site-index.v.json."""
    import hashlib
    idx = os.path.join(ROOT, 'assets/search/site-index.json')
    h = hashlib.sha256(open(idx, 'rb').read()).hexdigest()[:10]
    with open(os.path.join(ROOT, 'assets/search/site-index.v.json'), 'w', encoding='utf-8') as f:
        f.write(json.dumps({'h': h}, separators=(',', ':')) + '\n')


def delete_id(mid):
    mid = mid.strip()
    memes_path, memes = load_memes()
    before = len(memes.get('items') or [])
    memes['items'] = [it for it in memes.get('items') or [] if it.get('id') != mid]
    if len(memes['items']) == before:
        print('no memes.json row for', mid)
    else:
        memes['count'] = len(memes['items'])
        memes['generated'] = today()
        with open(memes_path, 'w', encoding='utf-8') as f:
            json.dump(memes, f, ensure_ascii=False, indent=2)
            f.write('\n')
        print('removed memes.json row', mid)
    share = os.path.join(ROOT, 'memes/share', mid + '.html')
    if os.path.exists(share):
        os.remove(share)
        print('removed', share)
    idx_path = os.path.join(ROOT, 'assets/search/site-index.json')
    idx = json.load(open(idx_path, encoding='utf-8'))
    href = '/memes/share/' + mid + '.html'
    rows = [r for r in idx.get('rows') or [] if not (r and r[2] == href)]
    if len(rows) != len(idx.get('rows') or []):
        idx['rows'] = rows
        idx['built'] = today()
        with open(idx_path, 'w', encoding='utf-8') as f:
            json.dump(idx, f, ensure_ascii=False, separators=(',', ':'))
        write_index_pointer()
        print('removed site-index row')
    try:
        req('POST', '/delete', {'id': mid})
        print('removed R2 objects for', mid)
    except SystemExit as e:
        print('R2 delete skipped:', e)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--delete-id')
    ap.add_argument('--no-ack', action='store_true')
    args = ap.parse_args()
    os.chdir(ROOT)
    if args.delete_id:
        delete_id(args.delete_id)
        return 0
    data = req('GET', '/pending')
    items = data.get('items') or []
    print('pending:', len(items), [it.get('id') for it in items])
    if args.dry_run or not items:
        return 0
    added = persist(items)
    print('persisted:', added)
    if added and not args.no_ack:
        req('POST', '/ack', {'ids': added})
        print('acked:', added)
    return 0


if __name__ == '__main__':
    sys.exit(main())
