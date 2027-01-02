# trd-vault-api

Cloudflare Worker + D1 member backend for The Rubber Duck Subscriber Vault and SI-Powered Stored Search.

## Worker secrets
- SESSION_SECRET: random value for session tokens. Required.
- STRIPE_SECRET_KEY: Stripe **secret** key (sk_test_... or a restricted rk_test_... key). A publishable pk_test_... key cannot create Checkout Sessions. The preview refuses live keys.
- STRIPE_WEBHOOK_SECRET: signing secret from the webhook endpoint in the same Stripe account and mode.

The preview uses the test-mode price IDs listed in wrangler.jsonc. For a live launch, create live products, prices and a live webhook, then set the corresponding STRIPE_PRICE_* values. Live launch also requires turning off preview mode. Don't do this before Mike approves.

Existing $5 members are marked by setting grandfathered_price_cents = 500 on their member record. Their existing subscriptions are left unchanged. If they have no Stripe subscription yet, checkout for Vault + Exchange uses the $5 monthly price.

## Reminders
Reminders are due five days before the first charge and come only from therubberduk@gmail.com.

The deployed preview uses the existing every-10-minutes schedule on trd-monitor, calling the authenticated /api/vault/internal/reminders endpoint about once an hour. No new cron trigger is needed. Stripe webhooks also run the reminder check; Stripe's trial_will_end event normally arrives only three days before the trial ends, so it is a backup.

Gmail delivery, simplest option: deploy gmail-relay.gs as a Google Apps Script web app while signed in as therubberduk@gmail.com. Execute as Me, and allow Anyone to access the web app (the script itself checks a shared secret). Add Script Properties named RELAY_SECRET with a long random value. Save the web app URL as the Worker secret GMAIL_RELAY_URL and the same value as GMAIL_RELAY_SECRET.

Alternative: Gmail API with Worker secrets GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN, using OAuth scopes openid, email and https://www.googleapis.com/auth/gmail.send for therubberduk@gmail.com.

In preview mode, reminders are saved in the D1 reminder_emails table and are not emailed unless SEND_PREVIEW_EMAILS is set to 1.
