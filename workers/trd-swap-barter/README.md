# trd-swap-barter (NOT DEPLOYED)

Preview adapters for Swap Shop Barter v1. Do not deploy until the owner reviews the pull request.

## Routes (after a later approved deploy)

- `POST /api/swap/rates` — Shippo if `SHIPPO_API_KEY` is set, else EasyPost if `EASYPOST_API_KEY` is set, else preview estimates
- `POST /api/swap/labels` — sandbox labels until live keys exist
- `POST /api/swap/webhooks/tracking` — carrier tracking webhook scaffolding
- `POST /api/swap/escrow/quote` — Escrow.com fee quote; PayKeeper remains quote-only
- `POST /api/swap/escrow/holds` — sandbox hold until live escrow keys exist
- `GET /api/swap/health` — which keys are present (booleans only)

## Secrets (never commit)

- `SHIPPO_API_KEY`
- `EASYPOST_API_KEY`
- `ESCROW_COM_EMAIL`
- `ESCROW_COM_API_KEY`
- `PAYKEEPER_API_KEY`
- `SHIPPO_WEBHOOK_SECRET`

The interactive preview works without these keys. The browser estimator and escrow sandbox run locally.
