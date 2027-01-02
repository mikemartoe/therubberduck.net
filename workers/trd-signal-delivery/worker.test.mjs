import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker, { buildPreview, runDailySend } from './src/index.js';
import { parseFeed, newItems } from './src/feed.js';
import { verifyStripeSignature, stripeForm } from './src/stripe.js';
import { digestSms } from './src/digest.js';
import { e164, validEmail } from './src/lib.js';
import { sendEmail } from './src/mail.js';
import { signSession } from './src/session.js';
import { planFromPriceId, planFromSubscription, invoiceSubscriptionId, STRIPE_VERSION } from './src/stripe.js';
import vm from 'node:vm';

const root = dirname(fileURLToPath(import.meta.url));
const schema = readFileSync(join(root, 'migrations/0001_init.sql'), 'utf8');

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  function wrap(sql, bound = []) {
    return {
      bind(...args) { return wrap(sql, args); },
      async first() { return db.prepare(sql).get(...bound) || null; },
      async all() { return { results: db.prepare(sql).all(...bound) }; },
      async run() { db.prepare(sql).run(...bound); return { success: true }; }
    };
  }
  return { prepare: (sql) => wrap(sql) };
}

const SAMPLE_FEED = `<?xml version="1.0"?><rss><channel>
<item><title>first story</title><link>https://therubberduck.net/newsroom/first-story/</link><guid>https://therubberduck.net/newsroom/first-story/</guid><pubDate>Tue, 29 Dec 2026 15:46:00 -0500</pubDate><description>one line about the first story.</description></item>
<item><title>second story</title><link>https://therubberduck.net/newsroom/second-story/</link><guid>https://therubberduck.net/newsroom/second-story/</guid><pubDate>Sun, 27 Dec 2026 18:33:37 -0500</pubDate><description>one line about the second story.</description></item>
</channel></rss>`;

function env(extra = {}) {
  return {
    DB: extra.DB || d1(),
    SITE: 'https://therubberduck.net',
    FEED_URL: 'https://therubberduck.net/newsroom/feed.xml',
    FROM_EMAIL: 'therubberduk@gmail.com',
    FROM_NAME: 'The Rubber Duck - THE SIGNAL',
    CRON_SECRET: extra.CRON_SECRET || 'cron-test-secret',
    SEND_ENABLED: extra.SEND_ENABLED || 'false',
    SMS_ENABLED: extra.SMS_ENABLED || 'false',
    MAILING_ADDRESS: extra.MAILING_ADDRESS == null ? '' : extra.MAILING_ADDRESS,
    STRIPE_PRICE_MONTHLY: extra.STRIPE_PRICE_MONTHLY || '',
    STRIPE_PRICE_YEARLY: extra.STRIPE_PRICE_YEARLY || '',
    STRIPE_SECRET_KEY: extra.STRIPE_SECRET_KEY || '',
    STRIPE_WEBHOOK_SECRET: extra.STRIPE_WEBHOOK_SECRET || 'whsec_test',
    ADMIN_TOKEN: extra.ADMIN_TOKEN || 'admin-test-token',
    UNSUBSCRIBE_SECRET: extra.UNSUBSCRIBE_SECRET || 'unsub-test-secret',
    ALLOWED_ORIGINS: 'https://therubberduck.net',
    EMAIL: extra.EMAIL,
    ...extra
  };
}

function req(path, { method = 'GET', body, token, headers = {}, raw } = {}) {
  const h = { Origin: 'https://therubberduck.net', ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (body != null && !raw) h['Content-Type'] = 'application/json';
  return new Request('https://therubberduck.net' + path, {
    method,
    headers: h,
    body: raw != null ? raw : body != null ? JSON.stringify(body) : undefined
  });
}

async function signStripe(payload, secret) {
  const t = Math.floor(Date.now() / 1000);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(t + '.' + payload));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return 't=' + t + ',v1=' + hex;
}

const originalFetch = globalThis.fetch;

function mockFeed() {
  globalThis.fetch = async (url) => {
    if (String(url).includes('feed.xml')) return new Response(SAMPLE_FEED, { status: 200 });
    if (String(url).includes('gttf/data.json')) {
      return new Response(JSON.stringify({ meta: { updated_at: '2027-01-01T22:40:00-05:00' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    }
    return originalFetch(url);
  };
}

function restoreFetch() {
  globalThis.fetch = originalFetch;
}

{
  const items = parseFeed(SAMPLE_FEED);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'first story');
  assert.equal(newItems(items, new Set([items[0].guid])).length, 1);
  assert.equal(validEmail('Reader@Example.com'), 'reader@example.com');
  assert.equal(e164('(555) 010-0199'), '+15550100199');
  assert.match(digestSms(items), /reply STOP to stop/);
  const form = stripeForm({ mode: 'subscription', line_items: [{ price: 'price_x', quantity: 1 }] });
  assert.equal(form.get('mode'), 'subscription');
  assert.equal(form.get('line_items[0][price]'), 'price_x');
}

{
  const payload = '{"id":"evt_1"}';
  const secret = 'whsec_test';
  const header = await signStripe(payload, secret);
  assert.equal(await verifyStripeSignature(payload, header, secret), true);
  assert.equal(await verifyStripeSignature(payload, header, 'wrong'), false);
}

{
  const e = env();
  const health = await worker.fetch(req('/api/signal-delivery/health'), e);
  const body = await health.json();
  assert.equal(body.ok, true);
  assert.equal(body.smsEnabled, false);
  assert.equal(body.sendEnabled, false);
}

{
  const e = env();
  const res = await worker.fetch(req('/api/signal-delivery/checkout', {
    method: 'POST',
    body: { plan: 'monthly', email: 'reader@example.com', sms_consent: false }
  }), e);
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.match(body.error, /preview/);
}

{
  const e = env();
  const res = await worker.fetch(req('/api/signal-delivery/checkout', {
    method: 'POST',
    body: { plan: 'monthly', email: 'reader@example.com', phone: '5550100199', sms_consent: false }
  }), e);
  assert.equal(res.status, 503);
}

{
  const e = env();
  const payload = JSON.stringify({
    id: 'evt_checkout_1',
    type: 'checkout.session.completed',
    data: { object: { customer_email: 'reader@example.com', customer: 'cus_1', subscription: 'sub_1', metadata: { plan: 'monthly', email: 'reader@example.com', sms_consent: '0' } } }
  });
  const bad = await worker.fetch(req('/api/signal-delivery/webhook', {
    method: 'POST',
    raw: payload,
    headers: { 'Stripe-Signature': 't=1,v1=nope', 'Content-Type': 'application/json' }
  }), e);
  assert.equal(bad.status, 400);
  const header = await signStripe(payload, e.STRIPE_WEBHOOK_SECRET);
  const ok = await worker.fetch(req('/api/signal-delivery/webhook', {
    method: 'POST',
    raw: payload,
    headers: { 'Stripe-Signature': header, 'Content-Type': 'application/json' }
  }), e);
  assert.equal(ok.status, 200);
  const row = await e.DB.prepare('SELECT * FROM subscribers WHERE email = ?').bind('reader@example.com').first();
  assert.equal(row.status, 'active');
  const dup = await worker.fetch(req('/api/signal-delivery/webhook', {
    method: 'POST',
    raw: payload,
    headers: { 'Stripe-Signature': header, 'Content-Type': 'application/json' }
  }), e);
  assert.equal((await dup.json()).duplicate, true);
}

{
  const e = env();
  const denied = await worker.fetch(req('/api/signal-delivery/admin/preview'), e);
  assert.equal(denied.status, 401);
}

{
  mockFeed();
  try {
    const e = env({ MAILING_ADDRESS: '' });
    const preview = await worker.fetch(req('/api/signal-delivery/admin/preview', { token: e.ADMIN_TOKEN }), e);
    const body = await preview.json();
    assert.equal(preview.status, 200);
    assert.equal(body.newCount, 3);
    const first = await runDailySend(e, { force: true });
    assert.equal(first.reason, 'baseline');
    const second = await runDailySend(e, { force: true });
    assert.equal(second.reason, 'nothing_new');
  } finally {
    restoreFetch();
  }
}

{
  mockFeed();
  try {
    const e = env({ MAILING_ADDRESS: '' });
    await runDailySend(e, { force: true });
    globalThis.fetch = async (url) => {
      if (String(url).includes('feed.xml')) {
        return new Response(SAMPLE_FEED.replace('</channel>', `<item><title>third story</title><link>https://therubberduck.net/newsroom/third-story/</link><guid>https://therubberduck.net/newsroom/third-story/</guid><pubDate>Wed, 30 Dec 2026 12:00:00 -0500</pubDate><description>new today.</description></item></channel>`), { status: 200 });
      }
      return originalFetch(url);
    };
    const blocked = await runDailySend(e, { force: true });
    assert.equal(blocked.reason, 'mailing_address_required');
  } finally {
    restoreFetch();
  }
}

{
  await assert.rejects(() => sendEmail(env({ MAILING_ADDRESS: '' }), { to: 'a@b.c', subject: 'x', text: 'x', html: 'x' }), /mailing_address_required/);
}

{
  const e = env({ SMS_SKIP_SIGNATURE: 'true' });
  await e.DB.prepare(
    `INSERT INTO subscribers (id, email, phone, sms_consent, plan, status, email_optout, sms_optout, welcome_sms_sent, created_at, updated_at)
     VALUES ('s1', 'reader@example.com', '+15550100199', 1, 'monthly', 'active', 0, 0, 0, '2026-12-30T00:00:00Z', '2026-12-30T00:00:00Z')`
  ).run();
  const form = new URLSearchParams({ From: '+15550100199', Body: 'STOP' });
  const stop = await worker.fetch(new Request('https://therubberduck.net/api/signal-delivery/sms/inbound', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString()
  }), e);
  assert.equal(stop.status, 200);
  const row = await e.DB.prepare('SELECT sms_optout FROM subscribers WHERE id = ?').bind('s1').first();
  assert.equal(row.sms_optout, 1);
}

{
  const e = env();
  const anon = await worker.fetch(req('/api/signal-delivery/subscriber'), e);
  const anonBody = await anon.json();
  assert.equal(anonBody.subscriber, false);
  assert.match(anonBody.gttfBenefit, /Jan 28, 2027/);
  await e.DB.prepare(
    `INSERT INTO subscribers (id, email, plan, status, email_optout, sms_optout, welcome_sms_sent, created_at, updated_at)
     VALUES ('s2', 'reader@example.com', 'yearly', 'active', 0, 0, 0, '2026-12-30T00:00:00Z', '2026-12-30T00:00:00Z')`
  ).run();
  const token = await signSession(e, 's2', Math.floor(Date.now() / 1000) + 3600);
  const yes = await worker.fetch(new Request('https://therubberduck.net/api/signal-delivery/subscriber', {
    headers: { Origin: 'https://therubberduck.net', Cookie: 'trd_signal_sub=' + token }
  }), e);
  const yesBody = await yes.json();
  assert.equal(yesBody.subscriber, true);
  assert.equal(yesBody.plan, 'yearly');
}

{
  const e = env();
  const login = await worker.fetch(req('/api/signal-delivery/login', {
    method: 'POST',
    body: { email: 'reader@example.com' }
  }), e);
  const body = await login.json();
  assert.equal(login.status, 200);
  assert.match(body.message, /sign-in link/);
}

{
  const prices = { STRIPE_PRICE_MONTHLY: 'price_month', STRIPE_PRICE_YEARLY: 'price_year' };
  assert.equal(planFromPriceId(prices, 'price_month'), 'monthly');
  assert.equal(planFromPriceId(prices, 'price_year'), 'yearly');
  assert.equal(planFromSubscription(prices, { items: { data: [{ price: { id: 'price_year' } }] } }), 'yearly');
  assert.equal(planFromPriceId(prices, 'price_other'), '');
}

{
  const src = readFileSync(join(root, '../../signal-delivery/subscriber.js'), 'utf8');
  const sandbox = {
    location: { hostname: 'localhost' },
    fetch: async () => ({ ok: true, json: async () => ({ subscriber: true }) })
  };
  sandbox.window = sandbox;
  vm.runInNewContext(src, sandbox);
  const value = sandbox.isSignalSubscriber();
  assert.equal(typeof value, 'boolean');
  assert.equal(value instanceof Promise, false);
  await sandbox.TRDSignal.ready;
  assert.equal(sandbox.isSignalSubscriber(), true);
}

{
  const e = env({ SEND_ENABLED: 'false', STRIPE_SECRET_KEY: 'sk_test', STRIPE_PRICE_MONTHLY: 'price_month' });
  const res = await worker.fetch(req('/api/signal-delivery/checkout', {
    method: 'POST',
    body: { plan: 'monthly', email: 'reader@example.com', sms_consent: false }
  }), e);
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.match(body.error, /preview/);
}

{
  const e = env({ SEND_ENABLED: 'true', STRIPE_SECRET_KEY: 'sk_test', STRIPE_PRICE_MONTHLY: 'price_month' });
  await e.DB.prepare(
    `INSERT INTO subscribers (id, email, plan, status, stripe_customer_id, email_optout, sms_optout, welcome_sms_sent, created_at, updated_at)
     VALUES ('s-active', 'reader@example.com', 'monthly', 'active', 'cus_old', 0, 0, 0, '2026-12-30T00:00:00Z', '2026-12-30T00:00:00Z')`
  ).run();
  const res = await worker.fetch(req('/api/signal-delivery/checkout', {
    method: 'POST',
    body: { plan: 'yearly', email: 'reader@example.com', sms_consent: false }
  }), e);
  const body = await res.json();
  assert.equal(res.status, 409);
  assert.equal(body.manage, true);
  const row = await e.DB.prepare('SELECT plan, status FROM subscribers WHERE email = ?').bind('reader@example.com').first();
  assert.equal(row.plan, 'monthly');
  assert.equal(row.status, 'active');
}

{
  assert.equal(STRIPE_VERSION, '2026-12-16.endive');
  assert.equal(invoiceSubscriptionId({ subscription: 'sub_old' }), 'sub_old');
  assert.equal(invoiceSubscriptionId({ parent: { subscription_details: { subscription: 'sub_new' } } }), 'sub_new');
  const e = env({
    STRIPE_PRICE_MONTHLY: 'price_month',
    STRIPE_PRICE_YEARLY: 'price_year',
    STRIPE_SECRET_KEY: 'sk_test'
  });
  globalThis.fetch = async (url) => {
    if (String(url).includes('/v1/subscriptions/sub_other')) {
      return new Response(JSON.stringify({
        id: 'sub_other',
        status: 'active',
        customer: 'cus_other',
        metadata: { plan: 'monthly', email: 'other@example.com' },
        items: { data: [{ price: { id: 'price_other_product' } }] }
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return originalFetch(url);
  };
  try {
    const payload = JSON.stringify({
      id: 'evt_other_product',
      type: 'checkout.session.completed',
      data: { object: { customer_email: 'other@example.com', customer: 'cus_other', subscription: 'sub_other', metadata: { plan: 'monthly', email: 'other@example.com' } } }
    });
    const header = await signStripe(payload, e.STRIPE_WEBHOOK_SECRET);
    const res = await worker.fetch(req('/api/signal-delivery/webhook', {
      method: 'POST',
      raw: payload,
      headers: { 'Stripe-Signature': header, 'Content-Type': 'application/json' }
    }), e);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.ignored, true);
    const row = await e.DB.prepare('SELECT * FROM subscribers WHERE email = ?').bind('other@example.com').first();
    assert.equal(row, null);
  } finally {
    restoreFetch();
  }
}

{
  const e = env({
    SEND_ENABLED: 'true',
    STRIPE_SECRET_KEY: 'sk_test',
    STRIPE_PRICE_MONTHLY: 'price_month',
    STRIPE_PRICE_YEARLY: 'price_year'
  });
  await e.DB.prepare(
    `INSERT INTO subscribers (id, email, phone, sms_consent, consent_text, plan, status, email_optout, sms_optout, welcome_sms_sent, created_at, updated_at)
     VALUES ('s-old', 'keep@example.com', NULL, 0, NULL, 'monthly', 'canceled', 1, 0, 0, '2026-12-30T00:00:00Z', '2026-12-30T00:00:00Z')`
  ).run();
  globalThis.fetch = async (url, init) => {
    const href = String(url);
    if (href.includes('/v1/customers')) {
      return new Response(JSON.stringify({ data: [{ id: 'cus_reuse' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (href.includes('/v1/checkout/sessions')) {
      const body = String(init && init.body || '');
      assert.match(body, /customer=cus_reuse/);
      return new Response(JSON.stringify({ id: 'cs_test', url: 'https://checkout.stripe.com/c/pay/cs_test' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return originalFetch(url);
  };
  try {
    const res = await worker.fetch(req('/api/signal-delivery/checkout', {
      method: 'POST',
      body: { plan: 'yearly', email: 'keep@example.com', sms_consent: false }
    }), e);
    assert.equal(res.status, 200);
    const row = await e.DB.prepare('SELECT * FROM subscribers WHERE email = ?').bind('keep@example.com').first();
    assert.equal(row.plan, 'monthly');
    assert.equal(row.status, 'canceled');
    assert.equal(row.sms_consent, 0);
    assert.equal(row.email_optout, 1);
    assert.equal(row.stripe_checkout_id, null);
  } finally {
    restoreFetch();
  }
}

{
  mockFeed();
  try {
    const e = env({ MAILING_ADDRESS: 'The Rubber Duck, 605 W 9th Street, Suite #4376, Austin, TX 78701' });
    await e.DB.prepare(
      `INSERT INTO subscribers (id, email, plan, status, email_optout, sms_optout, welcome_sms_sent, created_at, updated_at)
       VALUES ('s-test', 'reader@example.com', 'monthly', 'active', 0, 0, 0, '2026-12-30T00:00:00Z', '2026-12-30T00:00:00Z')`
    ).run();
    const first = await runDailySend(e, { force: true });
    assert.equal(first.reason, 'baseline');
    globalThis.fetch = async (url) => {
      if (String(url).includes('feed.xml')) {
        return new Response(SAMPLE_FEED.replace('</channel>', `<item><title>third story</title><link>https://therubberduck.net/newsroom/third-story/</link><guid>https://therubberduck.net/newsroom/third-story/</guid><pubDate>Wed, 30 Dec 2026 12:00:00 -0500</pubDate><description>new today.</description></item></channel>`), { status: 200 });
      }
      if (String(url).includes('gttf/data.json')) {
        return new Response(JSON.stringify({ meta: { updated_at: '2027-01-01T22:40:00-05:00' } }), { status: 200 });
      }
      return originalFetch(url);
    };
    const testSend = await worker.fetch(req('/api/signal-delivery/admin/send', {
      method: 'POST',
      token: e.ADMIN_TOKEN
    }), e);
    const testBody = await testSend.json();
    assert.equal(testSend.status, 200);
    assert.equal(testBody.test, true);
    assert.equal(testBody.live, false);
    const sent = await e.DB.prepare(`SELECT COUNT(*) AS n FROM sends WHERE status = 'sent'`).first();
    assert.equal(sent.n, 0);
    const delivered = await e.DB.prepare(`SELECT guid FROM delivered_items WHERE guid = ?`).bind('https://therubberduck.net/newsroom/third-story/').first();
    assert.equal(delivered, null);
    const liveish = await runDailySend(e, { force: true, dryRun: false });
    assert.equal(liveish.skipped, false);
    const stillUnsent = await e.DB.prepare(`SELECT COUNT(*) AS n FROM sends WHERE status = 'sent'`).first();
    assert.equal(stillUnsent.n, 0);
  } finally {
    restoreFetch();
  }
}

console.log('trd-signal-delivery tests passed');
