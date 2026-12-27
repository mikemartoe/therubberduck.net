# trd-swap-barter

Shared backend for the unlisted Swap Shop & Exchange closed beta.

This Worker is **not deployed** until the owner reviews the pull request. Do not deploy from this branch without an explicit owner request.

Day-1 trades are peer-to-peer. This Worker does not open, fund, hold, or release escrow.

## What it stores

- D1: members, sessions, invites, allowlist, listings (Wanted / For Barter / For Sale in one table), listing photos, want offers, trades, deals, reviews, blog, chat backup, ciphertext messages, public message keys, passkeys, recovery codes
- Durable Object `CommunityRoom`: live community chat over WebSocket
- Listing photos live in D1 for the closed beta so R2 does not need to be enabled

Production starts empty. Seed JSON in `swap-shop/barter/data/listings.json` is for unit tests only and is not loaded into D1.

## Auth

Sign-in is passkey-first. There is no Google, Facebook, or Apple login.

- A new member needs a handle and an invite code, then creates a discoverable passkey on the device.
- Later visits use **Sign in with a passkey**. Login does not send `allowCredentials`; the authenticator offers a resident credential.
- An allowlisted email is honored only after that email is verified with a one-time code. Knowing an allowlisted address is not enough to join, and passkey signup does not store an unverified email.
- Email one-time codes appear only when the `EMAIL` binding is available.
- If a member loses a passkey, the owner issues a one-time recovery code from Admin. The member enters handle + recovery code and creates a new passkey.
- Admin rights require a signed-in session for the owner. `?admin=1` is ignored.
- Production fails closed if `SESSION_SECRET` is missing.

### Owner first setup

1. Deploy only after review, with secrets `ADMIN_EMAIL`, `ADMIN_BOOTSTRAP_SECRET`, and `SESSION_SECRET` set.
2. Open `https://therubberduck.net/swap-shop/barter/signin/`.
3. Open **Owner setup or recover a passkey**.
4. Enter the owner email (`ADMIN_EMAIL`) and the owner setup secret (`ADMIN_BOOTSTRAP_SECRET`).
5. Choose **Create owner passkey** and approve the passkey prompt on that device.
6. The Exchange saves the passkey and opens Admin. Later owner visits use **Sign in with a passkey** on that device.
7. From Admin, create invite codes, optionally allowlist emails for verified email-code join, confirm PayPal Personal memberships, and issue recovery codes.

The setup secret is a deploy-time secret. It is not a member password and is not stored in the page.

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
# Passkeys need http://localhost:8080. An IP address is not a valid WebAuthn relying party.
node tools/swap-barter-e2e.mjs
node tools/swap-barter-passkey.mjs
```
