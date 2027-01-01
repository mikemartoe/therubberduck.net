# trd-vault-api

Cloudflare Worker + D1 free-tier backend for The Rubber Duck Subscriber Vault, SI-Powered Stored Search memory, cassette tape order, skins/settings, and Stripe subscriptions.

## Secrets to configure before production
- `SESSION_SECRET` — 32+ byte random hex string for signing session tokens (required; fails closed if missing).
- `STRIPE_SECRET_KEY` — Stripe API key (test `sk_test_...` for preview, live `sk_live_...` for production).
- `STRIPE_WEBHOOK_SECRET` — Stripe webhook signing secret (`whsec_...`).
- `RESEND_API_KEY` (optional, free tier) — enables automatic 5-day cancellation reminder emails from the daily Cron Trigger.
