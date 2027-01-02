// The Rubber Duck — Subscriber Vault, SI-Powered Stored Search & Stripe Backend
// Runs on Cloudflare Workers + D1 (free tier).

const STRIPE_API_VERSION = '2026-09-30.endive';
const COOKIE_NAME = 'trd_vault_session';
const SESSION_TTL_MS = 30 * 864e5;
const FOUNDING_CUTOFF_UTC = Date.parse('2027-01-16T05:00:00Z'); // End of Jan 15, 2027 US Eastern (EST, UTC-5)
const DEFAULT_FOLDERS = ['Research', 'Q Drop Ledger', 'Memes', 'Videos', 'Executive Orders'];
const DEFAULT_SETTINGS = { theme: 'navy-gold', fontScale: 100, reduceMotion: false, tapeOrder: null, stackTapes: null };
const TEST_PRICES = {
  'vault-999:monthly': 'price_1UtFJjGC9fEXRvQSmKpMJzsi',
  'vault-999:annual': 'price_1UtFJkGC9fEXRvQSG4e0SOG4',
  'vault-1999:monthly': 'price_1UtFJlGC9fEXRvQSkRBqgjpY',
  'vault-1999:annual': 'price_1UtFJmGC9fEXRvQSli76pbFa',
  'grandfathered-5:monthly': 'price_1UtFJmGC9fEXRvQSB4zQGI37'
};

function foundingOpen(now = Date.now()) {
  return now < FOUNDING_CUTOFF_UTC;
}

function addOneYearMs(now) {
  const end = new Date(now);
  const day = end.getDate();
  end.setDate(1);
  end.setFullYear(end.getFullYear() + 1);
  const last = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
  end.setDate(Math.min(day, last));
  return end.getTime();
}

function json(data, status = 200, extraHeaders = {}) {
  const h = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...extraHeaders
  });
  return new Response(JSON.stringify(data), { status, headers: h });
}

function hex(buf) {
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(s) {
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function randomHex(bytes = 32) {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return hex(b);
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return hex(buf);
}

async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return 'pbkdf2$' + hex(salt) + '$' + hex(bits);
}

async function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('pbkdf2$')) return false;
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const salt = fromHex(parts[1]);
  const expected = parts[2];
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256);
  const actual = hex(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.get('cookie') || '';
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function sessionCookie(token, maxAgeSec) {
  return COOKIE_NAME + '=' + encodeURIComponent(token) + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + maxAgeSec;
}

function checkSameOrigin(req) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const reqOrigin = new URL(req.url).origin;
  return origin === reqOrigin || origin === 'https://therubberduck.net' || origin === 'https://www.therubberduck.net';
}

async function rateLimit(env, req, bucket, maxPerWindow = 20, windowMs = 600000) {
  const ip = req.headers.get('cf-connecting-ip') || 'unknown';
  const key = bucket + ':' + ip;
  const now = Date.now();
  const row = await env.DB.prepare('SELECT count, reset_at FROM auth_rate_limits WHERE ip_key = ?').bind(key).first();
  if (!row || row.reset_at < now) {
    await env.DB.prepare('INSERT OR REPLACE INTO auth_rate_limits (ip_key, count, reset_at) VALUES (?, 1, ?)').bind(key, now + windowMs).run();
    return true;
  }
  if (row.count >= maxPerWindow) return false;
  await env.DB.prepare('UPDATE auth_rate_limits SET count = count + 1 WHERE ip_key = ?').bind(key).run();
  return true;
}

async function createSession(env, memberId) {
  if (!env.SESSION_SECRET) throw new Error('SESSION_SECRET missing');
  const rawToken = randomHex(32);
  const tokenHash = await sha256Hex(env.SESSION_SECRET + ':' + rawToken);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, member_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .bind(tokenHash, memberId, now + SESSION_TTL_MS, now).run();
  return rawToken;
}

async function getMemberFromSession(env, req) {
  if (!env.SESSION_SECRET) return null;
  const cookies = parseCookies(req);
  const rawToken = cookies[COOKIE_NAME];
  if (!rawToken) return null;
  const tokenHash = await sha256Hex(env.SESSION_SECRET + ':' + rawToken);
  const now = Date.now();
  const row = await env.DB.prepare(
    'SELECT m.* FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ? AND s.expires_at > ?'
  ).bind(tokenHash, now).first();
  return row || null;
}

function publicMember(m) {
  if (!m) return null;
  const active = m.status === 'trialing' || m.status === 'active';
  return {
    id: m.id,
    email: m.email,
    handle: m.handle,
    tierId: m.tier_id,
    billing: m.billing,
    status: m.status,
    subscribed: active && m.tier_id !== 'free',
    foundingMember: Boolean(m.founding_member),
    grandfatheredPriceCents: m.grandfathered_price_cents || null,
    trialStartedAt: m.trial_started_at || null,
    reminderAt: m.reminder_at || null,
    firstChargeAt: m.first_charge_at || null,
    day25ReminderAt: m.founding_member ? null : (m.reminder_at || null),
    day30BillingAt: m.founding_member ? null : (m.first_charge_at || null),
    cancelAtPeriodEnd: Boolean(m.cancel_at_period_end),
    exchangeDec28Gift: Boolean(m.exchange_dec28_gift),
    createdAt: m.created_at
  };
}

async function ensureMemberState(env, memberId) {
  let st = await env.DB.prepare('SELECT * FROM member_state WHERE member_id = ?').bind(memberId).first();
  if (!st) {
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO member_state (member_id, folders_json, settings_json, search_history_json, saved_searches_json, learning_queue_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(memberId, JSON.stringify(DEFAULT_FOLDERS), JSON.stringify(DEFAULT_SETTINGS), '[]', '[]', '[]', now).run();
    st = await env.DB.prepare('SELECT * FROM member_state WHERE member_id = ?').bind(memberId).first();
  }
  return {
    folders: JSON.parse(st.folders_json || '[]'),
    settings: Object.assign({}, DEFAULT_SETTINGS, JSON.parse(st.settings_json || '{}')),
    searchHistory: JSON.parse(st.search_history_json || '[]'),
    savedSearches: JSON.parse(st.saved_searches_json || '[]'),
    learningQueue: JSON.parse(st.learning_queue_json || '[]')
  };
}

async function loadFullMemberPayload(env, m) {
  const [st, itemsRes] = await Promise.all([
    ensureMemberState(env, m.id),
    env.DB.prepare('SELECT * FROM vault_items WHERE member_id = ? ORDER BY saved_at DESC LIMIT 2000').bind(m.id).all()
  ]);
  const items = (itemsRes.results || []).map(r => ({
    key: r.item_key,
    kind: r.kind,
    id: r.item_id,
    title: r.title,
    url: r.url,
    thumb: r.thumb || '',
    folder: r.folder || 'Research',
    tags: JSON.parse(r.tags_json || '[]'),
    note: r.note || '',
    savedAt: r.saved_at
  }));
  return { member: publicMember(m), items, ...st };
}

function priceIdFor(env, tierId, billing) {
  const map = {
    'vault-999:monthly': env.STRIPE_PRICE_VAULT_999_MONTHLY || TEST_PRICES['vault-999:monthly'],
    'vault-999:annual': env.STRIPE_PRICE_VAULT_999_ANNUAL || TEST_PRICES['vault-999:annual'],
    'vault-1999:monthly': env.STRIPE_PRICE_VAULT_1999_MONTHLY || TEST_PRICES['vault-1999:monthly'],
    'vault-1999:annual': env.STRIPE_PRICE_VAULT_1999_ANNUAL || TEST_PRICES['vault-1999:annual'],
    'grandfathered-5:monthly': env.STRIPE_PRICE_GRANDFATHERED_5 || TEST_PRICES['grandfathered-5:monthly']
  };
  return map[tierId + ':' + billing] || null;
}

async function verifyStripeSignature(payload, sigHeader, secret) {
  if (!sigHeader || !secret) return false;
  const parts = {};
  for (const seg of sigHeader.split(',')) {
    const [k, v] = seg.split('=');
    if (k && v) (parts[k] = parts[k] || []).push(v);
  }
  const t = parts.t && parts.t[0];
  const v1s = parts.v1 || [];
  if (!t || !v1s.length) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(t + '.' + payload));
  const expected = hex(mac);
  return v1s.some(sig => {
    if (sig.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
  });
}

function stripeKeyReady(env, req) {
  const key = String(env.STRIPE_SECRET_KEY || '');
  const test = key.startsWith('sk_test_') || key.startsWith('rk_test_');
  const live = key.startsWith('sk_live_') || key.startsWith('rk_live_');
  if (isPreview(env, req)) return test;
  return test || live;
}

function isPreview(env, req) {
  if (env.PREVIEW_MODE === '1') return true;
  if (req) {
    const host = new URL(req.url).hostname;
    if (host === 'trd-preview-subscriber-vault.therubberduck.workers.dev') return true;
  }
  return false;
}

async function stripeGet(env, path) {
  if (!env.STRIPE_SECRET_KEY) return null;
  const res = await fetch('https://api.stripe.com/v1/' + path, {
    headers: { authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'Stripe-Version': STRIPE_API_VERSION }
  });
  if (!res.ok) throw new Error('Stripe lookup failed (' + res.status + ')');
  return res.json();
}

function idOf(v) {
  return v && typeof v === 'object' ? (v.id || null) : (v || null);
}

async function applySubscription(env, sub, overrides) {
  const meta = Object.assign({}, sub.metadata || {}, overrides || {});
  const subId = idOf(sub.id);
  let m = subId ? await env.DB.prepare('SELECT * FROM members WHERE stripe_subscription_id = ?').bind(subId).first() : null;
  if (!m && meta.member_id) m = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(meta.member_id).first();
  if (!m) return null;

  // Never replace an existing grandfathered subscription with a different subscription.
  if (m.stripe_subscription_id && m.stripe_subscription_id !== subId &&
      (m.grandfathered_price_cents === 500 || ['active', 'trialing', 'past_due'].includes(m.status))) {
    return null;
  }
  const existingSame = m.stripe_subscription_id === subId;
  if (existingSame && m.status === 'canceled' && sub.status !== 'canceled') return m;

  const founding = m.founding_member && existingSame ? 1 : (meta.founding_member === '1' ? 1 : 0);
  const now = Date.now();
  const started = existingSame && m.trial_started_at ? m.trial_started_at :
    (sub.trial_start ? sub.trial_start * 1000 : now);
  const end = sub.trial_end ? sub.trial_end * 1000 :
    (existingSame && m.first_charge_at ? m.first_charge_at : (founding ? addOneYearMs(started) : started + 30 * 864e5));
  const price = idOf(sub.items && sub.items.data && sub.items.data[0] && sub.items.data[0].price) || m.stripe_price_id || null;
  const tier = m.grandfathered_price_cents === 500 && meta.tier_id !== 'vault-1999' ? 'vault-999' : (meta.tier_id === 'vault-1999' ? 'vault-1999' : (meta.tier_id || m.tier_id || 'vault-999'));
  const billing = m.grandfathered_price_cents === 500 && tier === 'vault-999' && price === priceIdFor(env, 'grandfathered-5', 'monthly') ? 'monthly' :
    (meta.billing || m.billing || 'monthly');
  await env.DB.prepare(
    'UPDATE members SET tier_id = ?, billing = ?, status = ?, founding_member = ?, stripe_customer_id = COALESCE(?, stripe_customer_id), stripe_subscription_id = ?, stripe_price_id = ?, trial_started_at = ?, reminder_at = ?, first_charge_at = ?, cancel_at_period_end = ?, reminder_sent_at = ?, updated_at = ? WHERE id = ?'
  ).bind(
    tier, billing === 'annual' ? 'annual' : 'monthly', sub.status || 'incomplete', founding,
    idOf(sub.customer), subId, price, started, end - 5 * 864e5, end,
    sub.cancel_at_period_end ? 1 : 0,
    existingSame ? (m.reminder_sent_at || null) : null, now, m.id
  ).run();
  return m;
}

async function handleStripeWebhook(req, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ error: 'Webhook secret not configured' }, 503);
  const rawBody = await req.text();
  const sig = req.headers.get('stripe-signature') || '';
  const ok = await verifyStripeSignature(rawBody, sig, env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return json({ error: 'Invalid signature' }, 400);
  let evt;
  try { evt = JSON.parse(rawBody); } catch (e) { return json({ error: 'Invalid event' }, 400); }
  if (!evt || !evt.id) return json({ error: 'Invalid event' }, 400);
  if (isPreview(env, req) && evt.livemode) return json({ error: 'Live events are disabled on the preview' }, 400);
  const existing = await env.DB.prepare('SELECT event_id FROM stripe_events WHERE event_id = ?').bind(evt.id).first();
  if (existing) return json({ received: true, duplicate: true });

  try {
    const obj = evt.data && evt.data.object;
    if (obj) {
      if (evt.type === 'checkout.session.completed') {
        const memberId = obj.client_reference_id || (obj.metadata && obj.metadata.member_id);
        const subId = idOf(obj.subscription);
        if (memberId && subId && (!obj.status || obj.status === 'complete')) {
          let sub = null;
          if (stripeKeyReady(env, req)) sub = await stripeGet(env, 'subscriptions/' + encodeURIComponent(subId));
          if (!sub) {
            sub = {
              id: subId, customer: idOf(obj.customer), status: 'trialing',
              trial_end: obj.metadata && obj.metadata.first_charge_at ? Number(obj.metadata.first_charge_at) : null
            };
          }
          await applySubscription(env, sub, Object.assign({}, obj.metadata || {}, { member_id: memberId }));
        }
      } else if (evt.type === 'customer.subscription.updated' || evt.type === 'customer.subscription.created' || evt.type === 'customer.subscription.deleted') {
        if (evt.type === 'customer.subscription.deleted') {
          await env.DB.prepare('UPDATE members SET status = ?, updated_at = ? WHERE stripe_subscription_id = ?')
            .bind('canceled', Date.now(), obj.id).run();
        } else {
          await applySubscription(env, obj, {});
        }
      } else if (evt.type === 'invoice.payment_failed' || evt.type === 'invoice.paid') {
        const subId = idOf(obj.subscription) || idOf(obj.parent && obj.parent.subscription_details && obj.parent.subscription_details.subscription);
        if (subId) {
          if (evt.type === 'invoice.payment_failed') {
            await env.DB.prepare("UPDATE members SET status = 'past_due', updated_at = ? WHERE stripe_subscription_id = ? AND status != 'canceled'")
              .bind(Date.now(), subId).run();
          } else if (Number(obj.amount_paid) > 0) {
            await env.DB.prepare("UPDATE members SET status = 'active', updated_at = ? WHERE stripe_subscription_id = ? AND status != 'canceled'")
              .bind(Date.now(), subId).run();
          }
        }
      }
    }
    // Existing timed checks send reminders five days before billing.
    // Stripe's own trial_will_end event is a final backup three days before billing.
    await runReminderSweep(env);
    await env.DB.prepare('INSERT OR IGNORE INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)')
      .bind(evt.id, evt.type, Date.now()).run();
    return json({ received: true });
  } catch (e) {
    console.error('Stripe webhook processing failed', e && e.message);
    return json({ error: 'Webhook processing failed; retry later' }, 500);
  }
}

export async function handleVaultApi(req, env) {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();

  if (path === '/api/vault/stripe/webhook' && method === 'POST') {
    return handleStripeWebhook(req, env);
  }

  if (path === '/api/vault/internal/reminders' && method === 'POST') {
    if (!env.REMINDER_SWEEP_SECRET) return json({ error: 'Not configured' }, 503);
    const given = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
    const a = await sha256Hex(given), b = await sha256Hex(env.REMINDER_SWEEP_SECRET);
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    if (diff !== 0) return json({ error: 'Unauthorized' }, 401);
    const body = await req.json().catch(() => ({}));
    return json(await runReminderSweep(env, { memberId: body.memberId || null }));
  }

  if (method !== 'GET' && method !== 'HEAD' && !checkSameOrigin(req)) {
    return json({ error: 'Invalid origin' }, 403);
  }

  if (path === '/api/vault/health' && method === 'GET') {
    return json({
      ok: true,
      backend: 'cloudflare-d1',
      stripeCheckoutReady: stripeKeyReady(env, req),
      stripeWebhookReady: Boolean(env.STRIPE_WEBHOOK_SECRET),
      reminderFrom: REMINDER_FROM,
      reminderEmailReady: gmailReady(env),
      reminderMode: isPreview(env, req) && env.SEND_PREVIEW_EMAILS !== '1' ? 'preview-outbox' : 'gmail',
      foundingOpen: foundingOpen(),
      foundingCutoff: '2027-01-15',
      prices: TEST_PRICES
    });
  }

  if (path === '/api/vault/me' && method === 'GET') {
    const member = await getMemberFromSession(env, req);
    if (!member) return json({ member: null });
    return json(await loadFullMemberPayload(env, member));
  }

  if (path === '/api/vault/auth/signup' && method === 'POST') {
    if (!(await rateLimit(env, req, 'signup', 15))) return json({ error: 'Too many signup attempts. Please wait a few minutes.' }, 429);
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
    const handle = String(body.handle || 'Researcher').trim().slice(0, 32) || 'Researcher';
    const password = String(body.password || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Please enter a valid email address.' }, 400);
    if (password.length < 6 || password.length > 128) return json({ error: 'Password must be at least 6 characters.' }, 400);
    const existing = await env.DB.prepare('SELECT id FROM members WHERE email = ?').bind(email).first();
    if (existing) return json({ error: 'An account with that email already exists. Sign in instead.' }, 409);
    const id = 'mem_' + randomHex(12);
    const passHash = await hashPassword(password);
    const now = Date.now();
    await env.DB.prepare(
      'INSERT INTO members (id, email, handle, password_hash, tier_id, billing, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, email, handle, passHash, 'free', 'monthly', 'free', now, now).run();
    await ensureMemberState(env, id);
    const token = await createSession(env, id);
    const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
    return json(await loadFullMemberPayload(env, member), 201, { 'set-cookie': sessionCookie(token, SESSION_TTL_MS / 1000) });
  }

  if (path === '/api/vault/auth/login' && method === 'POST') {
    if (!(await rateLimit(env, req, 'login', 20))) return json({ error: 'Too many sign-in attempts. Please wait a few minutes.' }, 429);
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
    const password = String(body.password || '');
    const member = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(email).first();
    if (!member || !(await verifyPassword(password, member.password_hash))) {
      return json({ error: 'Invalid email or password.' }, 401);
    }
    const token = await createSession(env, member.id);
    return json(await loadFullMemberPayload(env, member), 200, { 'set-cookie': sessionCookie(token, SESSION_TTL_MS / 1000) });
  }

  if (path === '/api/vault/auth/logout' && method === 'POST') {
    const cookies = parseCookies(req);
    const rawToken = cookies[COOKIE_NAME];
    if (rawToken && env.SESSION_SECRET) {
      const tokenHash = await sha256Hex(env.SESSION_SECRET + ':' + rawToken);
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run();
    }
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  }

  if (path === '/api/vault/exchange-gift' && method === 'POST') {
    if (!(await rateLimit(env, req, 'gift', 20))) return json({ error: 'Too many requests.' }, 429);
    const body = await req.json().catch(() => ({}));
    const sessionMember = await getMemberFromSession(env, req);
    const email = String(body.email || (sessionMember && sessionMember.email) || '').trim().toLowerCase().slice(0, 160);
    const handle = String(body.handle || (sessionMember && sessionMember.handle) || '').trim().slice(0, 32);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Enter your email so we can honor your free Exchange year when it opens.' }, 400);
    const now = Date.now();
    await env.DB.prepare(
      'INSERT OR IGNORE INTO dec28_exchange_claims (id, email, handle, claimed_at, source) VALUES (?, ?, ?, ?, ?)'
    ).bind('gift_' + randomHex(8), email, handle, now, 'https://therubberduck78.substack.com/p/therubberducknet-free-year-on-the').run();
    if (sessionMember) {
      await env.DB.prepare('UPDATE members SET exchange_dec28_gift = 1, updated_at = ? WHERE id = ?').bind(now, sessionMember.id).run();
    }
    return json({ ok: true, email, scope: 'exchange', months: 12, cardRequired: false, autoCharge: false });
  }

  if (path === '/api/vault/checkout' && method === 'POST') {
    if (!(await rateLimit(env, req, 'checkout', 20))) return json({ error: 'Too many requests.' }, 429);
    const body = await req.json().catch(() => ({}));
    let member = await getMemberFromSession(env, req);
    let setCookieHeader = null;

    if (!member) {
      const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
      const handle = String(body.handle || 'Researcher').trim().slice(0, 32) || 'Researcher';
      const password = String(body.password || '');
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Please enter a valid email address.' }, 400);
      if (password.length < 6) return json({ error: 'Choose a password of at least 6 characters.' }, 400);
      const existing = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(email).first();
      if (existing) {
        if (!(await verifyPassword(password, existing.password_hash))) {
          return json({ error: 'That email already has an account. Enter your password or sign in first.' }, 401);
        }
        member = existing;
      } else {
        const id = 'mem_' + randomHex(12);
        const passHash = await hashPassword(password);
        const now = Date.now();
        await env.DB.prepare(
          'INSERT INTO members (id, email, handle, password_hash, tier_id, billing, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(id, email, handle, passHash, 'free', 'monthly', 'free', now, now).run();
        await ensureMemberState(env, id);
        member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
      }
      const token = await createSession(env, member.id);
      setCookieHeader = sessionCookie(token, SESSION_TTL_MS / 1000);
    }

    const checkoutHeaders = setCookieHeader ? { 'set-cookie': setCookieHeader } : {};
    const grandfathered = member.grandfathered_price_cents === 500 || member.tier_id === 'grandfathered-5';
    if (member.stripe_subscription_id && ['active', 'trialing', 'past_due'].includes(member.status)) {
      return json({
        error: grandfathered ? 'Your existing $5/month membership is unchanged. Open your Vault to continue.' : 'You already have a membership. Open your Vault to manage it.'
      }, 409, checkoutHeaders);
    }
    const tierId = body.tierId === 'vault-1999' ? 'vault-1999' : 'vault-999';
    const keepGrandfathered = grandfathered && tierId === 'vault-999';
    const billing = keepGrandfathered ? 'monthly' : (body.billing === 'annual' ? 'annual' : 'monthly');
    const wantFounding = Boolean(body.foundingMember);
    if (wantFounding && !foundingOpen()) {
      return json({ error: 'Founding Member spots closed after Jan 15, 2027. Please select the 30-day free trial.' }, 400);
    }
    const priceId = keepGrandfathered ? priceIdFor(env, 'grandfathered-5', 'monthly') : priceIdFor(env, tierId, billing);
    const now = Date.now();
    const firstChargeAt = wantFounding ? addOneYearMs(now) : (now + 30 * 864e5);
    const reminderAt = firstChargeAt - 5 * 864e5;
    const headers = setCookieHeader ? { 'set-cookie': setCookieHeader } : {};

    if (env.STRIPE_SECRET_KEY && !stripeKeyReady(env, req)) {
      return json({ error: 'Stripe Checkout is not configured with a usable test secret key for this preview.' }, 503, headers);
    }
    if (env.STRIPE_SECRET_KEY) {
      const origin = url.origin;
      const params = new URLSearchParams();
      params.set('mode', 'subscription');
      params.set('payment_method_collection', 'always');
      params.set('allowed_payment_method_types[0]', 'card');
      if (member.stripe_customer_id) params.set('customer', member.stripe_customer_id);
      else params.set('customer_email', member.email);
      params.set('client_reference_id', member.id);
      params.set('success_url', origin + '/vault/?checkout=success');
      params.set('cancel_url', origin + '/plans/?checkout=canceled');
      params.set('line_items[0][price]', priceId);
      params.set('line_items[0][quantity]', '1');
      if (wantFounding) {
        params.set('subscription_data[trial_end]', String(Math.floor(firstChargeAt / 1000)));
      } else {
        params.set('subscription_data[trial_period_days]', '30');
      }
      const metadata = {
        member_id: member.id, tier_id: tierId, billing: billing,
        founding_member: wantFounding ? '1' : '0',
        first_charge_at: String(Math.floor(firstChargeAt / 1000)),
        grandfathered: keepGrandfathered ? '1' : '0'
      };
      for (const [k, v] of Object.entries(metadata)) {
        params.set('metadata[' + k + ']', v);
        params.set('subscription_data[metadata][' + k + ']', v);
      }
      params.set('custom_text[submit][message]', 'The site is always free with no paywalls — only premium tools cost money because they cost money to run.');
      if (wantFounding && FOUNDING_CUTOFF_UTC < now + 24 * 3600000) {
        if (FOUNDING_CUTOFF_UTC - now >= 31 * 60000) {
          params.set('expires_at', String(Math.floor(FOUNDING_CUTOFF_UTC / 1000)));
        } else {
          params.set('expires_at', String(Math.floor((now + 30 * 60000 + 60000) / 1000)));
        }
      }
      const sRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          'authorization': 'Bearer ' + env.STRIPE_SECRET_KEY,
          'Stripe-Version': STRIPE_API_VERSION,
          'content-type': 'application/x-www-form-urlencoded'
        },
        body: params.toString()
      });
      const sData = await sRes.json();
      if (!sRes.ok) return json({ error: (sData.error && sData.error.message) || 'Stripe checkout error' }, 502, headers);
      return json({ ok: true, stripeMode: true, url: sData.url }, 200, headers);
    }

    // Preview test mode (before Stripe API secret key is added to Worker secrets):
    // Saves the real member & subscription schedule in D1 so the entire logged-in Vault,
    // SI-Powered Stored Search, cassette order, and cancel flow works end-to-end.
    await env.DB.prepare(
      'UPDATE members SET tier_id = ?, billing = ?, status = ?, founding_member = ?, stripe_price_id = ?, trial_started_at = ?, reminder_at = ?, first_charge_at = ?, cancel_at_period_end = 0, updated_at = ? WHERE id = ?'
    ).bind(tierId, billing, 'trialing', wantFounding ? 1 : 0, priceId, now, reminderAt, firstChargeAt, now, member.id).run();
    const updated = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(member.id).first();
    return json({ ok: true, stripeMode: false, ...(await loadFullMemberPayload(env, updated)), redirect: '/vault/' }, 200, headers);
  }

  // All routes below require an authenticated member session.
  const member = await getMemberFromSession(env, req);
  if (!member) return json({ error: 'Sign in required.' }, 401);

  if (path === '/api/vault/subscription/cancel' && method === 'POST') {
    if (env.STRIPE_SECRET_KEY && member.stripe_subscription_id) {
      if (!stripeKeyReady(env, req)) return json({ error: 'Stripe is not configured for this preview.' }, 503);
      const cancelRes = await fetch('https://api.stripe.com/v1/subscriptions/' + encodeURIComponent(member.stripe_subscription_id), {
        method: 'POST',
        headers: {
          'authorization': 'Bearer ' + env.STRIPE_SECRET_KEY,
          'Stripe-Version': STRIPE_API_VERSION,
          'content-type': 'application/x-www-form-urlencoded'
        },
        body: 'cancel_at_period_end=true'
      });
      if (!cancelRes.ok) return json({ error: 'Stripe could not cancel the subscription. Please try again.' }, 502);
    }
    await env.DB.prepare('UPDATE members SET cancel_at_period_end = 1, updated_at = ? WHERE id = ?').bind(Date.now(), member.id).run();
    const updated = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(member.id).first();
    return json({ ok: true, member: publicMember(updated) });
  }

  if (path === '/api/vault/state' && method === 'PUT') {
    const body = await req.json().catch(() => ({}));
    const cur = await ensureMemberState(env, member.id);
    const folders = Array.isArray(body.folders) ? body.folders.map(x => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 50) : cur.folders;
    const settings = body.settings && typeof body.settings === 'object'
      ? Object.assign({}, cur.settings, body.settings)
      : cur.settings;
    const searchHistory = Array.isArray(body.searchHistory) ? body.searchHistory.slice(0, 120) : cur.searchHistory;
    const savedSearches = Array.isArray(body.savedSearches) ? body.savedSearches.slice(0, 60) : cur.savedSearches;
    const learningQueue = Array.isArray(body.learningQueue) ? body.learningQueue.slice(0, 80) : cur.learningQueue;
    await env.DB.prepare(
      'UPDATE member_state SET folders_json = ?, settings_json = ?, search_history_json = ?, saved_searches_json = ?, learning_queue_json = ?, updated_at = ? WHERE member_id = ?'
    ).bind(
      JSON.stringify(folders),
      JSON.stringify(settings),
      JSON.stringify(searchHistory),
      JSON.stringify(savedSearches),
      JSON.stringify(learningQueue),
      Date.now(),
      member.id
    ).run();
    return json({ ok: true, folders, settings, searchHistory, savedSearches, learningQueue });
  }

  if (path === '/api/vault/items' && method === 'POST') {
    const body = await req.json().catch(() => ({}));
    const kind = String(body.kind || 'page').slice(0, 24);
    const itemId = String(body.id || '').slice(0, 160);
    const itemUrl = String(body.url || '').slice(0, 500);
    const itemKey = String(body.key || (kind + ':' + (itemId || itemUrl))).slice(0, 200);
    const title = String(body.title || 'Saved item').slice(0, 200);
    const thumb = String(body.thumb || '').slice(0, 500);
    const folder = String(body.folder || 'Research').slice(0, 40);
    const tags = Array.isArray(body.tags) ? body.tags.map(t => String(t).slice(0, 32)).slice(0, 20) : [];
    const note = String(body.note || '').slice(0, 2000);
    const now = Date.now();
    await env.DB.prepare(
      'INSERT OR REPLACE INTO vault_items (member_id, item_key, kind, item_id, title, url, thumb, folder, tags_json, note, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(member.id, itemKey, kind, itemId, title, itemUrl, thumb, folder, JSON.stringify(tags), note, now).run();
    return json({ ok: true, item: { key: itemKey, kind, id: itemId, title, url: itemUrl, thumb, folder, tags, note, savedAt: now } });
  }

  if (path.startsWith('/api/vault/items/') && (method === 'PATCH' || method === 'DELETE')) {
    const itemKey = decodeURIComponent(path.slice('/api/vault/items/'.length));
    if (method === 'DELETE') {
      await env.DB.prepare('DELETE FROM vault_items WHERE member_id = ? AND item_key = ?').bind(member.id, itemKey).run();
      return json({ ok: true });
    }
    const existing = await env.DB.prepare('SELECT * FROM vault_items WHERE member_id = ? AND item_key = ?').bind(member.id, itemKey).first();
    if (!existing) return json({ error: 'Not found' }, 404);
    const body = await req.json().catch(() => ({}));
    const folder = body.folder !== undefined ? String(body.folder).slice(0, 40) : existing.folder;
    const note = body.note !== undefined ? String(body.note).slice(0, 2000) : existing.note;
    const tagsJson = Array.isArray(body.tags) ? JSON.stringify(body.tags.map(t => String(t).slice(0, 32)).slice(0, 20)) : existing.tags_json;
    await env.DB.prepare('UPDATE vault_items SET folder = ?, note = ?, tags_json = ? WHERE member_id = ? AND item_key = ?')
      .bind(folder, note, tagsJson, member.id, itemKey).run();
    return json({ ok: true });
  }

  return json({ error: 'Not found' }, 404);
}

const REMINDER_FROM = 'therubberduk@gmail.com';

function gmailReady(env) {
  if (env.GMAIL_RELAY_URL && env.GMAIL_RELAY_SECRET) return true;
  return Boolean(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN);
}

function base64Text(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function subscriptionPrice(m) {
  if (m.grandfathered_price_cents === 500 && m.tier_id !== 'vault-1999') return '$5/month';
  if (m.tier_id === 'grandfathered-5') return '$5/month';
  if (m.tier_id === 'vault-1999') return m.billing === 'annual' ? '$199/year' : '$19.99/month';
  return m.billing === 'annual' ? '$99/year' : '$9.99/month';
}

async function sendGmailReminder(env, mail) {
  if (env.GMAIL_RELAY_URL && env.GMAIL_RELAY_SECRET) {
    const u = new URL(env.GMAIL_RELAY_URL);
    if (u.protocol !== 'https:' || u.hostname !== 'script.google.com') throw new Error('Invalid Gmail relay address');
    const res = await fetch(u.toString(), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ secret: env.GMAIL_RELAY_SECRET, to: mail.to, subject: mail.subject, text: mail.text }),
      redirect: 'follow'
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok || data.from !== REMINDER_FROM) throw new Error('Gmail relay did not confirm sending');
    return;
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GMAIL_CLIENT_ID,
      client_secret: env.GMAIL_CLIENT_SECRET,
      refresh_token: env.GMAIL_REFRESH_TOKEN,
      grant_type: 'refresh_token'
    }).toString()
  });
  const token = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !token.access_token) throw new Error('Gmail authorization failed');
  const auth = { authorization: 'Bearer ' + token.access_token };
  const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: auth });
  const info = await infoRes.json().catch(() => ({}));
  if (!infoRes.ok || String(info.email || '').toLowerCase() !== REMINDER_FROM) {
    throw new Error('Gmail authorization must belong to therubberduk@gmail.com');
  }
  const to = String(mail.to).replace(/[\r\n]/g, '');
  const content = base64Text(mail.text).match(/.{1,76}/g) || [];
  const mime = [
    'From: The Rubber Duck <' + REMINDER_FROM + '>',
    'Reply-To: ' + REMINDER_FROM,
    'To: ' + to,
    'Subject: =?UTF-8?B?' + base64Text(mail.subject) + '?=',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    ...content
  ].join('\r\n');
  const raw = base64Text(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: Object.assign({ 'content-type': 'application/json' }, auth),
    body: JSON.stringify({ raw })
  });
  if (!res.ok) throw new Error('Gmail sending failed (' + res.status + ')');
}

export async function runReminderSweep(env, options = {}) {
  const now = Date.now();
  const preview = isPreview(env);
  const whereMember = options.memberId ? ' AND id = ?' : '';
  const args = ['trialing', now, now];
  if (options.memberId) args.push(options.memberId);
  const due = await env.DB.prepare(
    "SELECT id, email, handle, tier_id, billing, first_charge_at, founding_member, grandfathered_price_cents, stripe_subscription_id FROM members WHERE status = ? AND cancel_at_period_end = 0 AND reminder_at IS NOT NULL AND reminder_at <= ? AND first_charge_at > ? AND reminder_sent_at IS NULL" + whereMember + " ORDER BY reminder_at LIMIT 20"
  ).bind(...args).all();
  let sent = 0, captured = 0, waiting = 0;
  for (const m of (due.results || [])) {
    const claim = await env.DB.prepare(
      "INSERT OR IGNORE INTO reminder_emails (member_id, first_charge_at, sender, recipient, subject, body, status, created_at) VALUES (?, ?, ?, ?, '', '', 'pending', ?)"
    ).bind(m.id, m.first_charge_at, REMINDER_FROM, m.email, now).run();
    if (!claim.meta || !claim.meta.changes) {
      const old = await env.DB.prepare('SELECT status, created_at FROM reminder_emails WHERE member_id = ? AND first_charge_at = ?')
        .bind(m.id, m.first_charge_at).first();
      if (!old || old.status !== 'failed') continue;
      const retry = await env.DB.prepare("UPDATE reminder_emails SET status = 'pending', created_at = ? WHERE member_id = ? AND first_charge_at = ? AND status = 'failed'")
        .bind(now, m.id, m.first_charge_at).run();
      if (!retry.meta || !retry.meta.changes) continue;
    }

    const chargeDate = new Date(m.first_charge_at).toLocaleString('en-US', {
      timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
    });
    const vaultUrl = preview ? 'https://trd-preview-subscriber-vault.therubberduck.workers.dev/vault/' : 'https://therubberduck.net/vault/';
    const mail = {
      to: m.email,
      subject: 'Reminder: Your free period on TheRubberDuck.net ends soon',
      text: 'Hi ' + m.handle + ',\n\nYour free period is ending soon. Your first charge will be ' + subscriptionPrice(m) + ' on ' + chargeDate + '.\n\n' +
        'The site is always free with no paywalls — only premium tools cost money because they cost money to run.\n\n' +
        'You can cancel before this charge from your Vault: ' + vaultUrl + '\n\n- The Rubber Duck'
    };
    const save = (status) => env.DB.prepare(
      'UPDATE reminder_emails SET subject = ?, body = ?, status = ? WHERE member_id = ? AND first_charge_at = ?'
    ).bind(mail.subject, mail.text, status, m.id, m.first_charge_at).run();

    try {
      if (preview && env.SEND_PREVIEW_EMAILS !== '1') {
        await save('preview');
        await env.DB.prepare('UPDATE members SET reminder_sent_at = ? WHERE id = ?').bind(now, m.id).run();
        captured++;
      } else if (!gmailReady(env)) {
        await env.DB.prepare('DELETE FROM reminder_emails WHERE member_id = ? AND first_charge_at = ?').bind(m.id, m.first_charge_at).run();
        waiting++;
      } else {
        await sendGmailReminder(env, mail);
        await save('sent');
        await env.DB.prepare('UPDATE members SET reminder_sent_at = ? WHERE id = ?').bind(now, m.id).run();
        sent++;
      }
    } catch (e) {
      console.error('Reminder email failed', e && e.message);
      await save('failed');
    }
  }
  return { checked: (due.results || []).length, sent, captured, waiting };
}

export default {
  async fetch(req, env) {
    return handleVaultApi(req, env);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runReminderSweep(env));
  }
};
