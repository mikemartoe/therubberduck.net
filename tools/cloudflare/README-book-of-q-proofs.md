# Cloudflare 301 rules for The Book of Q Proofs (prepared, NOT applied)

Zone therubberduck.net, phase `http_request_dynamic_redirect`. The zone already has 2 rules there (www to apex; /index.html to folder). Rules in
`book-of-q-proofs-redirects.json` are 7 more, to be APPENDED. A bare PUT of the 7 would delete the existing 2, so read the entrypoint first and PUT existing + new.

Order at go-live: (1) merge the preview; (2) apply these rules; (3) check each old URL answers 301 to the right place; (4) only then delete the R2 objects (list in the report).
The rules stay forever; they are what keeps old links and shared PDF URLs working after the objects are gone.

What they do
- memes.therubberduck.net old PDF keys: Copy 1 and Copy 2 -> /scif/pdfs/book-of-q-proofs.pdf; page 29/30/31 -> same PDF with #page=29/30/31; cover -> #page=1.
  Each key is matched in its raw and percent-encoded form (the keys have spaces and parentheses).
- therubberduck.net old /library/ pages -> 301 to /library/book-of-q-proofs/ (page 29/30/31 go to #b7, the timeline entry that holds pages 29-31).
  GitHub Pages cannot send a 301, so the repo also carries noindex redirect stubs at the six old library paths; the rules make it a real 301 at the edge.

Apply (Cloudflare MCP `execute`, one call; idempotent because it drops any earlier copy with the same description prefix):
```js
async () => {
  const zone = (await cloudflare.request({method:'GET', path:'/zones', query:{name:'therubberduck.net'}})).result[0].id;
  const cur = (await cloudflare.request({method:'GET', path:`/zones/${zone}/rulesets/phases/http_request_dynamic_redirect/entrypoint`})).result;
  const add = JSON.parse(/* contents of book-of-q-proofs-redirects.json */).rules;
  const keep = cur.rules.filter(r => !String(r.description||'').startsWith('Book of Q Proofs:'));
  return cloudflare.request({method:'PUT', path:`/zones/${zone}/rulesets/${cur.id}`, body:{rules:[...keep.map(({id,version,last_updated,ref,categories,...r})=>r), ...add]}});
}
```
Checks after applying (expect 301 and the Location shown):
- curl -sI 'https://memes.therubberduck.net/scif/pdfs/book-of-q-proofs-v1-5.pdf'      -> .../scif/pdfs/book-of-q-proofs.pdf
- curl -sI 'https://memes.therubberduck.net/scif/pdfs/book-of-q-proofs-v1-5%2029.pdf'  -> .../book-of-q-proofs.pdf#page=29
- curl -sI 'https://memes.therubberduck.net/scif/pdfs/COVER.pdf'                       -> .../book-of-q-proofs.pdf#page=1
- curl -sI 'https://therubberduck.net/library/book-of-q-proofs-v1-5-30/'               -> /library/book-of-q-proofs/#b7
Rollback: delete the 7 rules whose description starts with "Book of Q Proofs:".
