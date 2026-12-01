#!/usr/bin/env python3
"""Write assets/search/site-index.v.json: {"h": <first 10 hex of sha256(site-index.json)>}.

The header search (assets/trd/sitenav.js) reads this tiny pointer and then loads
/assets/search/site-index.json?h=<hash>. Because every change to the index gives it a
new URL, Cloudflare and browsers can keep the big file for a long time and new rows
(a new meme from the Meme Desk, a new build) still show up at once.
Run after anything that rewrites site-index.json. Safe to run any time; it only reads the
index and writes the pointer."""
import hashlib, json, os, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))


def write_pointer(root=ROOT):
    idx = os.path.join(root, 'assets/search/site-index.json')
    ptr = os.path.join(root, 'assets/search/site-index.v.json')
    h = hashlib.sha256(open(idx, 'rb').read()).hexdigest()[:10]
    body = json.dumps({'h': h}, separators=(',', ':')) + '\n'
    if not os.path.exists(ptr) or open(ptr, encoding='utf-8').read() != body:
        open(ptr, 'w', encoding='utf-8').write(body)
    return h


if __name__ == '__main__':
    print('site-index.json?h=' + write_pointer(sys.argv[1] if len(sys.argv) > 1 else ROOT))
