# Studio

Private, owner-only visual editor for therubberduck.net.

The owner opens `https://therubberduck.net/studio/`, signs in with a passkey, and edits any page in place. Publish commits only the changed files to `main` as **The Rubber Duck** `<noreply@therubberduck.net>`. GitHub Pages then puts the change live.

This Worker is **not deployed** from the pull request. Do not merge or deploy until the owner asks.

## What it does

- Passkey login only. No public signup. After the first owner passkey exists, setup stays closed unless the owner is already signed in.
- Pages load on demand. The editor does not download the whole site.
- The preview uses the same CSS and scripts as the live page.
- Text, headings, links, and images can be edited in place. Images can be replaced or uploaded.
- Private Theater titles and descriptions are stored in catalog data, not in the ticket HTML. Tapping a movie card opens a title and description sheet, with Previous and Next for fast phone editing. Saves go back to `videos.html`, `data/video-room-local.json`, and `data/video-room-local.js`.
- Preview shows a diff before Publish. Empty or broken pages are refused.
- Undo restores the previous git version of the open page.
- Ask Boss Bot sends the question, page URL, and selected text or HTML to a webhook. Copy for Boss Bot is the fallback.

Unauthenticated visitors cannot read the editor or call its API. Studio responses send `X-Robots-Tag: noindex`. `/studio/` and `/api/studio/` are disallowed in `robots.txt` and excluded from IndexNow.

## Secrets

Set these on the Worker. Never commit them.

| Secret | Purpose |
| --- | --- |
| `SESSION_SECRET` | Signs the owner session cookie. Production fails closed if it is missing. |
| `OWNER_SETUP_SECRET` | One-time secret used only to create the first owner passkey. |
| `GITHUB_TOKEN` | Fine-scoped token that can read and write contents of this repository only. |
| `BOSS_BOT_WEBHOOK_URL` | Webhook that receives Ask Boss Bot messages. |

Vars already in `wrangler.jsonc`:

- `RP_ID=therubberduck.net`
- `WEBAUTHN_ORIGIN=https://therubberduck.net`
- `GITHUB_REPO=mikemartoe/therubberduck.net`

## One-time setup (owner or operator)

1. Review and merge the pull request only when you want this live. This branch does not deploy itself.
2. Create the D1 database and put its id in `wrangler.jsonc`:
   ```
   npx wrangler d1 create trd-studio
   ```
3. Apply the schema:
   ```
   npx wrangler d1 execute trd-studio --remote --file=schema.sql
   ```
4. Create a GitHub fine-grained token limited to `mikemartoe/therubberduck.net` with Contents: Read and write.
5. Set the Worker secrets:
   ```
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put OWNER_SETUP_SECRET
   npx wrangler secret put GITHUB_TOKEN
   npx wrangler secret put BOSS_BOT_WEBHOOK_URL
   ```
6. Deploy the Worker:
   ```
   npx wrangler deploy
   ```
7. Open `https://therubberduck.net/studio/`.
8. Open **First-time owner setup**, enter `OWNER_SETUP_SECRET`, and create the owner passkey on the phone or computer that will edit the site.
9. Later visits use **Sign in with a passkey**.

Passkeys need the real site origin. An IP address is not a valid WebAuthn relying party.

## Local preview

```
# terminal 1, from the repo root
python3 -m http.server 8080

# terminal 2
cd workers/trd-studio
node local-server.mjs
```

Open `http://localhost:8788/studio/`. Local setup secret defaults to `local-setup-secret`. Local publish does not write files unless `STUDIO_WRITE=1`.

## Tests

```
cd workers/trd-studio
node --test test/*.test.mjs
```
