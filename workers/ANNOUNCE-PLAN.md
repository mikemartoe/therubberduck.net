# Site update announce push (preview only, not deployed)

The owner's standing rule: after every finished site update, send a push to the web app.

## What is in this branch
- `workers/trd-push.js`: new route `POST /api/push/admin/announce` (Bearer ADMIN_TOKEN). Body `{title, body, url, tag, send}`.
  Sends one alert to EVERY stored subscriber, whatever topics they picked (the Q PROOFS push of 2026-11-28 went this way).
  Without `send:true` it is a dry run: validates and counts who would get it. Limits: title 60, body 140, url is a site path starting with `/`, tag lowercase-hyphen.
  Dead subscriptions (404/410) are deleted, as in the digest fan-out. The last result is stored at KV `log:announce:last`.
- `tools/push-announce.mjs`: command line for it. Dry run by default; `--send` sends. Reads the admin token from `TRD_PUSH_ADMIN_TOKEN` or the local secrets file; never prints it.
- Tested here against a mock KV: dry run counts, bad url/title/token are rejected. Nothing was sent and the live Worker was not touched.

## Deploy (when the owner says go)
The live Worker `trd-push` (KV `SUBS`, secrets ADMIN_TOKEN and VAPID_PRIVATE_JWK, vars VAPID_PUBLIC_KEY, VAPID_SUBJECT, SITE, ALLOWED_ORIGINS, SEND_ENABLED, route `therubberduck.net/api/push/*`, crons `0 13 * * *` and `0,30 * * * *`) has no wrangler.toml in the repo, so a plain `wrangler deploy` would drop bindings.
1. Deploy through the Workers API script-upload with `keep_bindings: ["secret_text"]` and the existing plain/KV bindings copied from GET .../workers/scripts/trd-push/settings, or add a wrangler.toml that lists the same bindings and crons first. Live source size matches the repo copy at HEAD (12,817 bytes plus multipart wrapper), so this change is the only difference.
2. Check: `node tools/push-announce.mjs --title "Test" --body "Dry run" --url / --tag test` returns `live:false` and `matched` equal to the subscriber count.
3. Rollback: re-upload `git show 768a3dab4b:workers/trd-push.js`.

## After each finished update
`node tools/push-announce.mjs --title "..." --body "..." --url /path/ --tag short-tag --send`
