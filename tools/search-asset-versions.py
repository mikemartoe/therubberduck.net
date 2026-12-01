#!/usr/bin/env python3
"""Re-stamp the content-hash ?v= tags of the search scripts and data, in dependency order.

  search-syntax.js   -> sitenav.js, fulltext-search.js
  fulltext-search.js -> sitenav.js, search.html
  ledger-search.js, ledger-starter.js, data/drops.js -> ledger.html (drops.js also Qdrops/index.html)
  sitenav.js         -> every tracked file that loads sitenav.js?v=<10 hex>
  site-index.json    -> assets/search/site-index.v.json (tools/search-index-pointer.py)

Only rewrites those script tags; it never rebuilds a page. Versioned .js URLs get a one-year
browser and edge cache from the existing Cloudflare rule, so every change needs a new tag."""
import hashlib, os, re, subprocess, importlib.util

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
os.chdir(ROOT)


def h(path):
    return hashlib.sha256(open(path, 'rb').read()).hexdigest()[:10]


def sub(path, pattern, repl):
    t = open(path, encoding='utf-8').read()
    n = re.sub(pattern, repl, t)
    if n != t:
        open(path, 'w', encoding='utf-8').write(n)
        return 1
    return 0


sx = h('assets/trd/search-syntax.js')
for f in ('assets/trd/sitenav.js', 'assets/trd/fulltext-search.js'):
    sub(f, r"/assets/trd/search-syntax\.js\?v=[A-Za-z0-9]+", '/assets/trd/search-syntax.js?v=' + sx)
ft = h('assets/trd/fulltext-search.js')
for f in ('assets/trd/sitenav.js', 'search.html'):
    sub(f, r"/assets/trd/fulltext-search\.js\?v=[a-z0-9]+", '/assets/trd/fulltext-search.js?v=' + ft)
ls, st, dj = h('assets/trd/ledger-search.js'), h('assets/trd/ledger-starter.js'), h('data/drops.js')
sub('ledger.html', r'assets/trd/ledger-search\.js\?v=[a-z0-9]+', 'assets/trd/ledger-search.js?v=' + ls)
sub('ledger.html', r'assets/trd/ledger-starter\.js\?v=[a-z0-9]+', 'assets/trd/ledger-starter.js?v=' + st)
sub('ledger.html', r'src="data/drops\.js(?:\?v=[a-z0-9]+)?"', 'src="data/drops.js?v=' + dj + '"')
sub('Qdrops/index.html', r'src="\.\./data/drops\.js(?:\?v=[a-z0-9]+)?"', 'src="../data/drops.js?v=' + dj + '"')
sn = h('assets/trd/sitenav.js')
cur = subprocess.run(['git', 'grep', '-ho', r'sitenav\.js?v=[0-9a-f]\{10\}'], capture_output=True, text=True).stdout.split()
olds = {c.split('=')[1] for c in cur} - {sn}
n = 0
for old in olds:
    for f in subprocess.run(['git', 'grep', '-l', 'sitenav.js?v=' + old], capture_output=True, text=True).stdout.split():
        t = open(f, encoding='utf-8').read()
        open(f, 'w', encoding='utf-8').write(t.replace('sitenav.js?v=' + old, 'sitenav.js?v=' + sn))
        n += 1
spec = importlib.util.spec_from_file_location('ptr', os.path.join(ROOT, 'tools/search-index-pointer.py'))
ptr = importlib.util.module_from_spec(spec); spec.loader.exec_module(ptr)
ih = ptr.write_pointer(ROOT)
print('search-syntax %s · fulltext %s · ledger-search %s · ledger-starter %s · drops %s · sitenav %s (%d files, was %s) · site-index h=%s'
      % (sx, ft, ls, st, dj, sn, n, ','.join(sorted(olds)) or '-', ih))
