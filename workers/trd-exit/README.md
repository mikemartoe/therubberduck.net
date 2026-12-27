# Visitor Debriefing Worker (`trd-exit`)

Saves Form TRD-EXIT-01 answers at `POST /api/exit` on therubberduck.net.

The popup used to post straight to FormSubmit.co. That host now answers the browser CORS preflight with a Cloudflare challenge, so Submit failed and nothing was stored.

## Deploy order

1. Create the KV namespace:
   `npx wrangler kv namespace create EXIT`
2. Paste the returned id into `wrangler.jsonc` in place of `REPLACE_AFTER_wrangler_kv_namespace_create`.
3. Set a read token for the private report:
   `npx wrangler secret put EXIT_READ_TOKEN`
4. Deploy this Worker **before** the site starts posting to `/api/exit`:
   `npx wrangler deploy`
5. Confirm `GET https://therubberduck.net/api/exit/health` returns `{"ok":true,"service":"trd-exit"}`.
6. Then publish the site assets (`exit-interview.js`, `suggest.js`, cache-bust query).

Read saved rows with:

`GET https://therubberduck.net/api/exit/report`
Header: `Authorization: Bearer <EXIT_READ_TOKEN>`

This Worker is not deployed by merging the pull request. GitHub Pages only publishes the static site.
