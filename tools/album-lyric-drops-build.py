#!/usr/bin/env python3
"""Build data/album/lyric-drops.json: the Red Pill Album synced lyric lines (data/album/lyrics/*.json)
with, for each line, the Q drop it quotes (matched by text against data/drops.js).

Output (compact, no credits text): {"<track n>": [[t, end, "line", dropNumber or 0], ...]}
 - a break (instrumental) line has an empty text and drop 0
 - drop 0 on a sung line means no confident match; the homepage then links that line to a ledger search of its words

Matching: canonical drops only (n <= 4953). Lines of 3+ words match when at least 60% of the line's word
trigrams occur in one drop (an exact whole-line match wins ties; the earliest drop wins after that).
Two-word lines match only on the exact two-word phrase. One-word lines are never matched.
Run from the repo root:  python3 tools/album-lyric-drops-build.py
"""
import json, re, glob, collections, os
CANON = 4953
src = open('data/drops.js', encoding='utf8').read()
arr = json.loads(src[src.index('=') + 1:src.index(';\nwindow.QSTATS')])

def norm(s):
    s = s.lower().replace('\u2019', "'")
    s = re.sub(r"[^a-z0-9' ]+", ' ', s)
    return re.sub(r'\s+', ' ', s).strip()

text = {d[0]: ' ' + norm(d[5]) + ' ' for d in arr if d[0] <= CANON}
idx = collections.defaultdict(set)
for n, t in text.items():
    w = t.split()
    for i in range(len(w) - 2):
        idx[' '.join(w[i:i + 3])].add(n)

def match(line):
    q = norm(line)
    w = q.split()
    if len(w) < 2:
        return 0
    if len(w) == 2:
        c = [n for n, t in text.items() if (' ' + q + ' ') in t]
        return min(c) if c else 0
    cnt = collections.Counter()
    for i in range(len(w) - 2):
        for n in idx.get(' '.join(w[i:i + 3]), ()):
            cnt[n] += 1
    if not cnt:
        return 0
    grams = len(w) - 2
    best = None
    pad = ' ' + q + ' '
    for n, k in cnt.items():
        frac = k / grams
        if frac < 0.6:
            continue
        key = (-(pad in text[n]), -frac, n)
        if best is None or key < best[0]:
            best = (key, n)
    return best[1] if best else 0

out = {}
tot = hit = 0
for f in sorted(glob.glob('data/album/lyrics/*.json')):
    d = json.load(open(f, encoding='utf8'))
    rows = []
    for l in d['lines']:
        t = (l.get('text') or '').strip()
        if l.get('break') or not t:
            rows.append([round(l['t'], 2), round(l['end'], 2), '', 0])
            continue
        n = match(t)
        tot += 1
        hit += 1 if n else 0
        rows.append([round(l['t'], 2), round(l['end'], 2), t, n])
    out[str(d['n'])] = rows
os.makedirs('data/album', exist_ok=True)
with open('data/album/lyric-drops.json', 'w', encoding='utf8') as fh:
    json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
print('tracks', len(out), 'sung lines', tot, 'matched to a drop', hit, '(%d%%)' % round(100 * hit / tot))
