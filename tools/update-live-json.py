#!/usr/bin/env python3
"""Keep /live.json (the ON AIR sign) in sync.

  python3 tools/update-live-json.py                 # set latestArticle = newest newsroom/<slug>/ story
  python3 tools/update-live-json.py --live https://x.com/i/broadcasts/XXXX --label "LIVE FROM THE BEACH" \
      --start 2026-11-17T14:20:00-05:00 --end 2026-11-17T17:00:00-05:00
  python3 tools/update-live-json.py --off           # end the broadcast (keeps latestArticle)
  Add --no-sign to show the live player and LIVE NOW card while the ON AIR sign stays dim.
  --with-sign restores the normal sign; use it only when The Rubber Duck says to light it.

Newest story = the highest schema.org datePublished among newsroom/*/index.html
(ties broken by file mtime). Run it as the last step of every THE SIGNAL publish.
"""
import argparse, glob, html, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIVE = os.path.join(ROOT, 'live.json')
PLAYER_FIELDS = ('liveTitle', 'liveEmbedUrl', 'youtubeUrl')

def newest():
    best = None
    for f in glob.glob(os.path.join(ROOT, 'newsroom', '*', 'index.html')):
        s = open(f, encoding='utf-8').read()
        m = re.search(r'"headline":\s*"((?:[^"\\]|\\.)*)",\s*"datePublished":\s*"([^"]+)"', s)
        if not m: continue
        slug = os.path.basename(os.path.dirname(f))
        title = json.loads('"' + m.group(1) + '"')
        key = (m.group(2), os.path.getmtime(f))
        if best is None or key > best[0]:
            best = (key, {'slug': slug, 'title': html.unescape(title), 'url': '/newsroom/%s/' % slug, 'publishedAt': m.group(2)})
    return best and best[1]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--live'); ap.add_argument('--label', default=''); ap.add_argument('--start', default=''); ap.add_argument('--end', default=''); ap.add_argument('--replay-until', default=''); ap.add_argument('--replay-label', default=''); ap.add_argument('--off', action='store_true')
    ap.add_argument('--published-at', help='override latestArticle.publishedAt (ISO, e.g. 2026-11-09T18:00:00-05:00)')
    sign = ap.add_mutually_exclusive_group()
    sign.add_argument('--no-sign', action='store_true', help='show the live player and LIVE NOW card, but keep the ON AIR sign dim')
    sign.add_argument('--with-sign', action='store_true', help='restore normal ON AIR sign behavior; only when The Rubber Duck says to light it')
    ap.add_argument('--title', default=None, help='broadcast title for the LIVE NOW card and player')
    ap.add_argument('--embed', default=None, help='Rumble embed URL (https://rumble.com/embed/...)')
    ap.add_argument('--youtube', default=None, help='YouTube backup URL')
    a = ap.parse_args()
    if a.off and (a.no_sign or a.with_sign):
        ap.error('--off cannot be combined with --no-sign or --with-sign')
    if a.off and any(v is not None for v in (a.title, a.embed, a.youtube)):
        ap.error('--off cannot be combined with --title, --embed or --youtube')
    d = json.load(open(LIVE)) if os.path.exists(LIVE) else {}
    d.setdefault('live', False); d.setdefault('liveUrl', ''); d.setdefault('liveLabel', '')
    n = newest()
    if n:
        if a.published_at: n['publishedAt'] = a.published_at
        d['latestArticle'] = n
    if a.live:
        # A different or newly started broadcast must not reuse the previous broadcast's player.
        if not d.get('live') or d.get('liveUrl') != a.live:
            for k in PLAYER_FIELDS: d.pop(k, None)
        d.update(live=True, liveUrl=a.live, liveLabel=a.label, liveStart=a.start, liveEnd=a.end, replayUntil=a.replay_until, replayLabel=a.replay_label)
    if a.off:
        d.update(live=False, liveUrl='', liveLabel='', liveStart='', liveEnd='', replayUntil='', replayLabel='')
        for k in PLAYER_FIELDS: d.pop(k, None)
    for k, v in zip(PLAYER_FIELDS, (a.title, a.embed, a.youtube)):
        if v is not None:
            if v: d[k] = v
            else: d.pop(k, None)
    if a.no_sign: d['sign'] = False
    if a.with_sign: d.pop('sign', None)
    out = {'live': d['live'], 'liveUrl': d['liveUrl'], 'liveLabel': d['liveLabel'], 'liveStart': d.get('liveStart', ''), 'liveEnd': d.get('liveEnd', ''), 'replayUntil': d.get('replayUntil', ''), 'replayLabel': d.get('replayLabel', '')}
    for k, v in d.items():
        if k not in out and k != 'latestArticle': out[k] = v
    out['latestArticle'] = d.get('latestArticle', {})
    open(LIVE, 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(out, ensure_ascii=False, indent=2))

if __name__ == '__main__':
    main()
