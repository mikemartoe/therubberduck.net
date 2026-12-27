# Site forms Worker (`trd-exit`)

Saves Visitor Debriefing, Suggestion Box, sponsor inquiry, and Swap Shop signup posts at `POST /api/exit` on therubberduck.net.

Those forms used to post straight to FormSubmit.co. That host now answers the browser CORS preflight with a Cloudflare challenge, so Submit failed and nothing was stored.

Each saved row is tagged with `type`: `exit`, `suggestion`, `sponsor`, or `signup`. After a successful save, the Worker emails `NOTIFY_EMAIL` in the background from `forms@therubberduck.net`. A missing or failed email never fails the visitor's submission.

The Worker also binds the existing TRD Intelligence D1 database `trd-intel-db`. After the KV save, it looks up the visit by `context.sid` and `context.vid`, fills landing path, first external referrer, UTM values, visit seconds, last search, and search count, then writes one `form_submit` event for that session. A missing session or any D1 error is ignored.

## Deploy order

1. Create the KV namespace:
   `npx wrangler kv namespace create EXIT`
2. Paste the returned id into `wrangler.jsonc` in place of `REPLACE_AFTER_wrangler_kv_namespace_create`.
3. Set secrets (do not put the destination address in the repo):
   `npx wrangler secret put EXIT_READ_TOKEN`
   `npx wrangler secret put NOTIFY_EMAIL`
4. Confirm Email Sending is enabled for `therubberduck.net` and that `forms@therubberduck.net` can send. The domain already uses Cloudflare Email Routing; sending still needs Email Service onboarded for this domain.
5. The D1 binding uses the existing `trd-intel-db` database. Do not create a new database.
6. Deploy this Worker **before** the site starts posting to `/api/exit`:
   `npx wrangler deploy`
7. Confirm `GET https://therubberduck.net/api/exit/health` returns `{"ok":true,"service":"trd-exit"}`.
8. Then publish the site assets (`form-context.js`, `exit-interview.js`, `suggest.js`, sponsor pages, Swap Shop signup, `sw.js`, cache-bust query).

Read saved rows with:

`GET https://therubberduck.net/api/exit/report`
`GET https://therubberduck.net/api/exit/report?type=sponsor`

Header: `Authorization: Bearer <EXIT_READ_TOKEN>`

This Worker is not deployed by merging the pull request. GitHub Pages only publishes the static site.
