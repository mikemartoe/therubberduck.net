# trd-swap-barter (NOT DEPLOYED)

Preview adapters for Swap Shop v2. Do not deploy until the owner reviews the pull request.

Day-1 trades are peer-to-peer. This Worker does not open, fund, hold, or release escrow. Optional high-value protection, if members want it, is arranged outside therubberduck.net with a third-party service such as Escrow.com or Veriswap.

## Routes (after a later approved deploy)

- `POST /api/swap/rates` — Shippo/EasyPost if keys exist, else preview estimates
- `POST /api/swap/webhooks/tracking` — carrier tracking webhook scaffolding
- `POST /api/swap/messages` — stores ciphertext only; rejects plaintext
- `GET /api/swap/health` — key presence booleans; `escrow: false`
- `/api/swap/escrow/*` — returns 410

Anti-scraping: rate-limit hook, strict CORS, `X-Robots-Tag: noindex, noarchive`, Turnstile secret hook ready.

## Secrets (never commit)

- `SHIPPO_API_KEY`
- `EASYPOST_API_KEY`
- `TURNSTILE_SECRET_KEY`
