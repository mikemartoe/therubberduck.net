# trd-swap-barter

Shared backend for the unlisted Swap Shop & Exchange closed beta.

This Worker is **not deployed** until the owner reviews the pull request. Do not deploy from this branch without an explicit owner request.

Day-1 trades are peer-to-peer. This Worker does not open, fund, hold, or release escrow.

## What it stores

- D1: members, sessions, invites, allowlist, listings (Wanted / For Barter / For Sale in one table), listing photos, want offers, trades, deals, reviews, blog, chat backup, ciphertext messages, public message keys
- Durable Object `CommunityRoom`: live community chat over WebSocket
- Listing photos live in D1 for the closed beta so R2 does not need to be enabled

Production starts empty. Seed JSON in `swap-shop/barter/data/listings.json` is for unit tests only and is not loaded into D1.

## Auth

- Invite code or allowlist to join
- Email one-time code and optional passkeys
- Admin rights require a signed-in session whose email matches the `ADMIN_EMAIL` secret
- `?admin=1` is ignored

## Secrets (never commit)

- `ADMIN_EMAIL`
- `ADMIN_BOOTSTRAP_SECRET`
- `SESSION_SECRET`
- optional `SHIPPO_API_KEY`, `EASYPOST_API_KEY`, `TURNSTILE_SECRET_KEY`

`AUTH_DEV_ECHO=1` is local-only.

## Local

```
cp .dev.vars.example .dev.vars
npm install
npx wrangler dev --local --port 8787
# another terminal, from repo root:
node tools/swap-barter-dev.mjs
```
