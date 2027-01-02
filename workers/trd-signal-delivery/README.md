# trd-signal-delivery

PREVIEW Worker for THE SIGNAL daily delivery on therubberduck.net.

This Worker is **not deployed**. Do not deploy, and do not create Stripe, Cloudflare, Gmail, or Twilio resources, until the owner asks.

THE SIGNAL daily delivery is an optional add-on: **$5 a month** or **$50 a year**. It is separate from the $9.99 and $19.99 memberships, the existing $5 members, the Founding Member offer, and the free-year offer. It charges right away, with no trial.

therubberduck.net is always free, with no paywalls. Viewing and downloads stay free. Only premium tools cost money, because of what they cost to run.

Email-first launch: keep `SMS_ENABLED=false` until Twilio/A2P is ready. Email delivery can go live without texts.

## Routes

All under `therubberduck.net/api/signal-delivery`:

| method | path | purpose |
|---|---|---|
| GET | `/health` | status flags, no secrets |
| POST | `/checkout` | create a Stripe Checkout Session (`mode=subscription`). blocked unless `SEND_ENABLED=true`. active subscribers are sent to cancel/manage |
| POST | `/webhook` | signature-verified Stripe webhook. ignores other products and prices |
| POST | `/manage` | email a signed manage link. the click opens a fresh Stripe portal session |
| GET/POST | `/portal` | create a fresh Stripe customer portal session on click |
| GET | `/subscriber` | signed-cookie check for `/gttf/` `isSignalSubscriber()` |
| POST | `/claim` | after checkout, verify `session_id` and set the subscriber cookie |
| POST | `/login` | email a magic-link login if that address is an active subscriber |
| GET | `/login/claim?token=` | set the subscriber cookie and send the browser to `/gttf/` |
| GET/POST | `/unsubscribe?token=` | CAN-SPAM unsubscribe. confirmation says billing continues and links to cancel |
| POST | `/resubscribe` | turn delivery email back on for an active subscriber |
| POST | `/sms/inbound` | Twilio STOP / START / HELP |
| GET | `/admin/preview` | dry-run of the next digest (`Authorization: Bearer ADMIN_TOKEN`) |
| POST | `/admin/send` | test/dry-run send. does not count as a real daily send |
| POST | `/cron/run` | daily batch, called by an existing scheduled worker with `CRON_SECRET` |

This Worker has **no cron trigger**. The free Cloudflare account already uses all 5 cron slots. Do not add a new one.

## Daily run from an existing cron worker

Pick one existing scheduled worker, for example `trd-push`. After the owner says which worker to attach:

1. Put the same long random value in both workers as `CRON_SECRET` (`SIGNAL_DELIVERY_CRON_SECRET` on the caller).
2. From that worker's `scheduled` handler, `POST https://therubberduck.net/api/signal-delivery/cron/run` with `Authorization: Bearer CRON_SECRET`.
3. If the JSON reply has `done: false`, call again until `done: true` or the morning window ends. Keep the caller under the free-plan limit of 50 outbound requests.

Each `/cron/run` processes a small batch (default 20 subscribers) so this Worker also stays under 50 outbound requests: feed fetch, GTTF data fetch, Gmail token refresh, then the batch of sends.

The sender reads `/newsroom/feed.xml` and `/gttf/data.json`. It sends a morning digest from 8 AM to 12:30 PM ET, and only items not already in `delivered_items`. On days with nothing new, it skips. The first live run records a baseline and does not mail the whole archive. Test sends from `/admin/send` do not write that baseline, do not mark items delivered, and do not count as real daily sends.

## Gmail sender

All customer email comes from the Rubber Duck Gmail, `therubberduk@gmail.com`, through the Gmail API. Display name: `The Rubber Duck - THE SIGNAL`.

Gmail free sending is about 500 messages a day. This Worker caps sends at 450 a day and logs overflow as `gmail_daily_cap`.

### Gmail OAuth setup (owner, after preview approval)

Do these only after the owner says to go live.

1. Open [Google Cloud Console](https://console.cloud.google.com/) while signed in as `therubberduk@gmail.com`.
2. Create or pick a project for THE SIGNAL delivery.
3. Enable the **Gmail API**.
4. Configure the OAuth consent screen as External, with the Gmail address as the test user if the app stays in testing.
5. Create an OAuth client. A Desktop app client is enough for a one-time refresh token.
6. Authorize offline access with scope `https://www.googleapis.com/auth/gmail.send`.
7. Exchange the code for tokens and keep the **refresh token**.
8. Store these as Wrangler secrets, never in git:
   - `GMAIL_CLIENT_ID`
   - `GMAIL_CLIENT_SECRET`
   - `GMAIL_REFRESH_TOKEN`
9. Confirm `FROM_EMAIL` is `therubberduk@gmail.com` and `FROM_NAME` is `The Rubber Duck - THE SIGNAL`.

`MAILING_ADDRESS` is a config var set in `wrangler.jsonc` to `The Rubber Duck, 605 W 9th Street, Suite #4376, Austin, TX 78701`. Email refuses to send if it is empty. Keep using this public business mailbox, never a home address.

`SEND_ENABLED` starts `false`. Checkout stays blocked until it is `true`.

## Setup (owner, after preview approval)

Do these only after the owner says to go live. This preview branch does not run them.

1. Create the D1 database:
   `npx wrangler d1 create trd-signal-delivery`
2. Paste the returned `database_id` into `wrangler.jsonc` in place of `00000000-0000-4000-8000-000000000001`.
3. Apply the schema:
   `npx wrangler d1 migrations apply trd-signal-delivery --remote`
4. Create a restricted Stripe key that can write Checkout Sessions, read Subscriptions, list Customers, and write Customer Portal sessions. Store it as a Wrangler secret.
5. Create the Stripe product and prices below. Paste the price ids into `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_YEARLY`.
6. Add the webhook endpoint, pin API version `2026-12-16.endive`, and store the signing secret.
7. Configure the customer portal.
8. Complete the Gmail OAuth setup above.
9. Put every secret with `npx wrangler secret put NAME`. Never commit keys or personal data.
10. Confirm `MAILING_ADDRESS` is `The Rubber Duck, 605 W 9th Street, Suite #4376, Austin, TX 78701`.
11. Choose which existing cron worker will call `/cron/run`, and set `CRON_SECRET`.
12. Deploy only after review:
    `npx wrangler deploy`
13. Keep `SEND_ENABLED=false` until a dry-run preview looks right, then set it to `true`.
14. Leave `SMS_ENABLED=false` until Twilio registration clears.

Local:

```
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply trd-signal-delivery --local
npx wrangler dev --local
npm test
```

## Stripe product and price spec

Create **one** product:

- Name: `THE SIGNAL daily delivery`
- Description: optional add-on for a morning digest of THE SIGNAL by email. THE SIGNAL stays free on the site.

Attach **two** recurring prices to that product:

| price | amount | interval | nickname |
|---|---|---|---|
| monthly | `$5.00` USD (`500` cents) | `month` | monthly |
| yearly | `$50.00` USD (`5000` cents) | `year` | yearly |

Both auto-renew and charge right away, with no trial. Checkout is created by this Worker. An active subscriber cannot buy again. Checkout reuses an existing Stripe customer with the same email.

If you collect US or EU tax, consider Stripe Tax. This preview does not turn `automatic_tax` on.

## Webhook events

Endpoint: `https://therubberduck.net/api/signal-delivery/webhook`

Pin the Stripe API version to `2026-12-16.endive`.

Subscribe to:

- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`
- `charge.refunded`
- `charge.dispute.created`

The Worker verifies `Stripe-Signature` with `STRIPE_WEBHOOK_SECRET`. Duplicate event ids are ignored. Events for other products or prices are ignored. Invoice subscription ids are read from both `invoice.subscription` and `invoice.parent.subscription_details.subscription`. Plan and consent are written only from verified webhook events, not at checkout start. Only `active` subscribers receive sends. `past_due` pauses sends. Rejoining clears `email_optout`.

## Customer portal settings

In Stripe customer portal configuration, allow:

- cancel at period end
- update payment method
- invoice history
- optionally switch between the monthly and yearly prices of THE SIGNAL daily delivery

Return URL: `https://therubberduck.net/signal-delivery/`

Emails never store a portal URL. Each manage click creates a fresh portal session.

## Secrets (Wrangler secrets only)

Never commit these. Never put them in `wrangler.jsonc`.

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `ADMIN_TOKEN`
- `UNSUBSCRIBE_SECRET`
- `CRON_SECRET`
- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN`
- `TWILIO_ACCOUNT_SID` (needed only when SMS is turned on)
- `TWILIO_AUTH_TOKEN`
- `TWILIO_FROM_NUMBER`

Config vars (not secrets): `MAILING_ADDRESS`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`, `SEND_ENABLED`, `SMS_ENABLED`, `FROM_EMAIL`, `FROM_NAME`, `GTTF_DATA_URL`, `DAILY_BATCH_SIZE`, `GMAIL_DAILY_CAP`.

## SMS registration checklist

Leave `SMS_ENABLED=false` until this is done. The phone and text-consent fields stay hidden while texting is off.

## Email notes

- Send from `The Rubber Duck - THE SIGNAL <therubberduk@gmail.com>` through the Gmail API.
- Every message includes a physical mailing address, an unsubscribe link, a manage/cancel link, and `List-Unsubscribe` plus `List-Unsubscribe-Post`.
- Cap daily Gmail sends and log overflow.

## GTTF subscriber check

`isSignalSubscriber()` returns a plain `true` or `false`, never a Promise. Load `/signal-delivery/subscriber.js` at startup so the boolean is preloaded and cached.

The live `/gttf/app.js` call sites are unchanged on this preview.

The GTTF tracker stays free for everyone, limited time through Jan 28, 2027 unless the task force is extended. THE SIGNAL delivery billing continues after GTTF ends unless the member cancels.

This Worker can tell SIGNAL delivery subscribers from the signed cookie. It cannot currently tell $9.99/$19.99 subscribers or Founding Members. If a later GTTF perk is gated on `isSignalSubscriber()`, those memberships need their own check before that perk ships.

Do not add a paywall to THE SIGNAL or to the public GTTF map.

## Go-live checklist

Tonight: no deploy, no Stripe writes, no emails, no texts.

These inputs have to come from Duck first:

- Stripe live prices, created after Duck's yes: one product `THE SIGNAL daily delivery`, with a `$5` monthly recurring price and a `$50` yearly recurring price
- Gmail OAuth authorization for `therubberduk@gmail.com`
- Secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `ADMIN_TOKEN`, `UNSUBSCRIBE_SECRET`, `CRON_SECRET`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`
- Which existing cron worker to attach to `/cron/run`
- Twilio status: leave SMS off unless texting is registered
