# trd-signal-delivery

PREVIEW Worker for THE SIGNAL daily delivery on therubberduck.net.

This Worker is **not deployed**. Do not deploy, and do not create Stripe, Cloudflare, or Twilio resources, until the owner asks.

THE SIGNAL stays free on the site for everyone. There is no paywall. The fee pays for personal daily delivery and supports the site. Supporting the site keeps it free.

Email-first launch: keep `SMS_ENABLED=false` until Twilio/A2P is ready. Email delivery can go live without texts.

Prices: **$5 a month** and **$50 a year**, both auto-renewing.

## Routes

All under `therubberduck.net/api/signal-delivery`:

| method | path | purpose |
|---|---|---|
| GET | `/health` | status flags, no secrets |
| POST | `/checkout` | create a Stripe Checkout Session (`mode=subscription`) |
| POST | `/webhook` | signature-verified Stripe webhook |
| POST | `/manage` | email a Stripe customer portal link |
| GET | `/subscriber` | signed-cookie check for `/gttf/` `isSignalSubscriber()` |
| POST | `/claim` | after checkout, verify `session_id` and set the subscriber cookie |
| POST | `/login` | email a magic-link login if that address is an active subscriber |
| GET | `/login/claim?token=` | set the subscriber cookie and send the browser to `/gttf/` |
| GET/POST | `/unsubscribe?token=` | CAN-SPAM unsubscribe, including one-click POST |
| POST | `/sms/inbound` | Twilio STOP / START / HELP |
| GET | `/admin/preview` | dry-run of the next digest (`Authorization: Bearer ADMIN_TOKEN`) |
| POST | `/admin/send` | dry-run send that writes no live email or SMS |

Cron: every 30 minutes from about 8 AM to noon ET (`0,30 12-17 * * *` UTC, gated in code). The sender reads `/newsroom/feed.xml` and sends only articles not already in `delivered_items`. On days with nothing new, it skips. The first run records a baseline and does not mail the whole archive.

Email uses a provider interface. Default is the Cloudflare `send_email` binding. Set `EMAIL_PROVIDER=resend` and the `RESEND_API_KEY` secret to swap in Resend.

SMS uses Twilio REST and stays off unless `SMS_ENABLED=true`.

`MAILING_ADDRESS` is a config var set in `wrangler.jsonc` to `The Rubber Duck, 605 W 9th Street, Suite #4376, Austin, TX 78701`. Email refuses to send if it is empty. Keep using this public business mailbox, never a home address.

`SEND_ENABLED` starts `false`.

## Setup (owner, after preview approval)

Do these only after the owner says to go live. This preview branch does not run them.

1. Create the D1 database:
   `npx wrangler d1 create trd-signal-delivery`
2. Paste the returned `database_id` into `wrangler.jsonc` in place of `00000000-0000-4000-8000-000000000001`.
3. Apply the schema:
   `npx wrangler d1 migrations apply trd-signal-delivery --remote`
4. Create a restricted Stripe key that can write Checkout Sessions, read Subscriptions, and write Customer Portal sessions. Store it as a Wrangler secret. Do not use a full `sk_` key if a restricted key will do.
5. Create the Stripe product and prices below. Paste the price ids into `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_YEARLY`.
6. Add the webhook endpoint and store the signing secret.
7. Configure the customer portal.
8. Put every secret with `npx wrangler secret put NAME`. Never commit keys or personal data.
9. Confirm `MAILING_ADDRESS` is `The Rubber Duck, 605 W 9th Street, Suite #4376, Austin, TX 78701`.
10. Confirm Cloudflare Email Sending for the sending domain, or switch `EMAIL_PROVIDER` to `resend`.
11. Deploy only after review:
    `npx wrangler deploy`
12. Keep `SEND_ENABLED=false` until a dry-run preview looks right, then set it to `true`.
13. Leave `SMS_ENABLED=false` until Twilio registration clears.

Local:

```
cp .dev.vars.example .dev.vars
npx wrangler d1 migrations apply trd-signal-delivery --local
npx wrangler dev --local --test-scheduled
npm test
```

## Stripe product and price spec

Create **one** product:

- Name: `THE SIGNAL daily delivery`
- Description: personal daily delivery of THE SIGNAL by email and text. THE SIGNAL stays free on the site.

Attach **two** recurring prices to that product (same plan, two billing intervals):

| price | amount | interval | nickname |
|---|---|---|---|
| monthly | `$5.00` USD (`500` cents) | `month` | monthly |
| yearly | `$50.00` USD (`5000` cents) | `year` | yearly |

Both auto-renew. Checkout is created by this Worker, not a static Payment Link, so phone and SMS consent travel as metadata.

If you collect US or EU tax, consider Stripe Tax. Stripe Tax collects nothing in a jurisdiction until a registration is active. This preview does not turn `automatic_tax` on.

## Webhook events

Endpoint: `https://therubberduck.net/api/signal-delivery/webhook`

Subscribe to:

- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.paid`
- `invoice.payment_failed`
- `charge.refunded`
- `charge.dispute.created`

The Worker verifies `Stripe-Signature` with `STRIPE_WEBHOOK_SECRET`. Duplicate event ids are ignored. Only `active` subscribers receive sends. `past_due` pauses sends.

## Customer portal settings

In Stripe customer portal configuration, allow:

- cancel at period end
- update payment method
- invoice history
- optionally switch between the monthly and yearly prices of THE SIGNAL daily delivery

Return URL: `https://therubberduck.net/signal-delivery/`

Every delivery email includes a manage link. The subscribe page can also email a portal link.

## Secrets (Wrangler secrets only)

Never commit these. Never put them in `wrangler.jsonc`.

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `ADMIN_TOKEN`
- `UNSUBSCRIBE_SECRET`
- `TWILIO_ACCOUNT_SID` (needed only when SMS is turned on)
- `TWILIO_AUTH_TOKEN`
- `TWILIO_FROM_NUMBER`
- `RESEND_API_KEY` (needed only if `EMAIL_PROVIDER=resend`)

Config vars (not secrets): `MAILING_ADDRESS` (the public Austin business mailbox), `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`, `SEND_ENABLED`, `SMS_ENABLED`, `EMAIL_PROVIDER`, `FROM_EMAIL`.

Webhook price mapping: when a subscription event includes a price id, `STRIPE_PRICE_MONTHLY` maps to `monthly` and `STRIPE_PRICE_YEARLY` maps to `yearly`. Checkout metadata is the fallback.

## SMS registration checklist

Leave `SMS_ENABLED=false` until this is done.

1. Confirm or open a Twilio account for The Rubber Duck. An older calling profile, if it exists, still needs its own texting registration.
2. Prefer toll-free verification for a small list. 10DLC sole proprietor is the alternative for a local number.
3. Submit the opt-in flow: screenshot or URL of `https://therubberduck.net/signal-delivery/`, including the unchecked consent box.
4. Include links to `https://therubberduck.net/privacy/` and `https://therubberduck.net/terms/`.
5. Point the Twilio inbound webhook to `https://therubberduck.net/api/signal-delivery/sms/inbound`.
6. Sample messages for the registration:

**Opt-in confirmation**

`THE SIGNAL by The Rubber Duck: you are subscribed to daily texts. Msg & data rates may apply. Reply HELP for help, STOP to cancel.`

**Daily dispatch**

`THE SIGNAL: reports say Cuba has more than 300 Iranian Shahed-136 Drone Missiles 90 miles from Florida therubberduck.net/newsroom/cuba-drones-90-miles-from-florida/ reply STOP to stop`

**HELP**

`THE SIGNAL by The Rubber Duck: daily delivery texts. HELP: therubberduck.net/signal-delivery/ or @TheRubberDuck79. Msg & data rates may apply. Reply STOP to cancel.`

**STOP**

`THE SIGNAL: you are unsubscribed from texts. no more messages will be sent. reply START to resume.`

**START**

`THE SIGNAL: texts are back on. reply STOP to cancel, HELP for help. Msg & data rates may apply.`

Consent language on the page: recurring automated daily texts from THE SIGNAL by The Rubber Duck; Msg & data rates may apply; Reply STOP to cancel, HELP for help; consent is not a condition of purchase.

## Email notes

- Send from a subdomain such as `signal.therubberduck.net` with SPF, DKIM, and DMARC when the owner is ready.
- Every message includes a physical mailing address, an unsubscribe link, a manage link, and `List-Unsubscribe` plus `List-Unsubscribe-Post`.
- Cloudflare Email Sending to arbitrary recipients needs Workers Paid. On Workers Free, only verified destination addresses can receive mail.

## GTTF subscriber check

`/gttf/` does not yet define `isSignalSubscriber()`. Plug it in like this:

1. On `gttf/index.html`, before `app.js`, add:
   `<script src="/signal-delivery/subscriber.js"></script>`
2. In `gttf/app.js`, gate the stacking-windows tools with:
   ```js
   async function isSignalSubscriber() {
     return window.TRDSignal ? window.TRDSignal.isSignalSubscriber() : false;
   }
   ```
3. `subscriber.js` calls `GET /api/signal-delivery/subscriber` with `credentials: 'include'`.
4. The Worker reads the HttpOnly cookie `trd_signal_sub`, checks the HMAC, and returns `{ subscriber: true }` only when that D1 row is `active`.
5. The cookie is set in two ways:
   - `/signal-delivery/thanks/?session_id=...` posts the Checkout Session id to `POST /api/signal-delivery/claim`
   - a magic-link email from `POST /api/signal-delivery/login` opens `/api/signal-delivery/login/claim?token=...`
6. The GTTF benefit line lives in `signal-delivery/benefit.js` as `GTTF_BENEFIT_LINE`: includes the GTTF tracker free until it ends, when the task force dissolves or is no longer needed.

Do not add a paywall to THE SIGNAL or to the public GTTF map. The subscriber check is only for the extra stacking and update-delivery benefit.

## Go-live checklist

Tonight: no deploy, no Stripe writes, no emails, no texts.

These inputs have to come from Duck first:

- Twilio status: leave SMS off unless he says texting is registered
- Stripe live prices, created by Bus Dev after Duck's yes: one product `THE SIGNAL daily delivery`, with a `$5` monthly recurring price and a `$50` yearly recurring price
- Workers Paid, if Cloudflare Email Sending must reach subscriber inboxes
- Secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `ADMIN_TOKEN`, `UNSUBSCRIBE_SECRET`

Once those arrive, each step is a few minutes:

1. `npx wrangler d1 create trd-signal-delivery` and paste the id into `wrangler.jsonc`.
2. `npx wrangler d1 migrations apply trd-signal-delivery --remote`
3. `npx wrangler secret put` for each secret above.
4. Put the live price ids in `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_YEARLY`, and confirm `MAILING_ADDRESS` is `The Rubber Duck, 605 W 9th Street, Suite #4376, Austin, TX 78701`.
5. Add the Stripe webhook and portal settings from the sections above.
6. `npx wrangler deploy`
7. Confirm `GET https://therubberduck.net/api/signal-delivery/health` shows `mailingAddressSet: true` and `smsEnabled: false`.
8. Run the admin dry-run: `GET /api/signal-delivery/admin/preview` with `Authorization: Bearer ADMIN_TOKEN`.
9. Merge the site pages, then link `/signal-delivery/` from `newsroom.html` and add it to the sitemaps, `llms.txt`, and search index.
10. Add the GTTF script tag and `isSignalSubscriber()` plug-in above.
11. Set `SEND_ENABLED=true` only after the dry-run looks right. Leave `SMS_ENABLED=false` unless Twilio is ready.
