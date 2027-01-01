// The Rubber Duck — Subscriber Vault, SI-Powered Stored Search & Stripe Backend
// Runs on Cloudflare Workers + D1 (free tier).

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

async function handleStripeWebhook(req, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) return json({ error: 'Webhook secret not configured' }, 503);
  const rawBody = await req.text();
  const sig = req.headers.get('stripe-signature') || '';
  const ok = await verifyStripeSignature(rawBody, sig, env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return json({ error: 'Invalid signature' }, 400);
  const evt = JSON.parse(rawBody);
  const existing = await env.DB.prepare('SELECT event_id FROM stripe_events WHERE event_id = ?').bind(evt.id).first();
  if (existing) return json({ received: true, duplicate: true });
  await env.DB.prepare('INSERT INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)').bind(evt.id, evt.type, Date.now()).run();

  const obj = evt.data && evt.data.object;
  if (!obj) return json({ received: true });

  if (evt.type === 'checkout.session.completed') {
    const memberId = obj.client_reference_id || (obj.metadata && obj.metadata.member_id);
    if (memberId) {
      const meta = obj.metadata || {};
      const founding = meta.founding_member === '1' ? 1 : 0;
      const now = Date.now();
      const firstCharge = founding ? addOneYearMs(now) : (now + 30 * 864e5);
      await env.DB.prepare(
        'UPDATE members SET tier_id = ?, billing = ?, status = ?, founding_member = ?, stripe_customer_id = ?, stripe_subscription_id = ?, trial_started_at = ?, reminder_at = ?, first_charge_at = ?, cancel_at_period_end = 0, updated_at = ? WHERE id = ?'
      ).bind(
        meta.tier_id || 'vault-999',
        meta.billing === 'annual' ? 'annual' : 'monthly',
        'trialing',
        founding,
        obj.customer || null,
        obj.subscription || null,
        now,
        firstCharge - 5 * 864e5,
        firstCharge,
        now,
        memberId
      ).run();
    }
  } else if (evt.type === 'customer.subscription.updated' || evt.type === 'customer.subscription.created' || evt.type === 'customer.subscription.deleted') {
    const subId = obj.id;
    const status = evt.type === 'customer.subscription.deleted' ? 'canceled' : (obj.status || 'active');
    const trialEndMs = obj.trial_end ? obj.trial_end * 1000 : null;
    await env.DB.prepare(
      'UPDATE members SET status = ?, cancel_at_period_end = ?, first_charge_at = COALESCE(?, first_charge_at), reminder_at = COALESCE(?, reminder_at), updated_at = ? WHERE stripe_subscription_id = ?'
    ).bind(
      status,
      obj.cancel_at_period_end ? 1 : 0,
      trialEndMs,
      trialEndMs ? trialEndMs - 5 * 864e5 : null,
      Date.now(),
      subId
    ).run();
  } else if (evt.type === 'invoice.payment_failed') {
    if (obj.subscription) {
      await env.DB.prepare('UPDATE members SET status = ?, updated_at = ? WHERE stripe_subscription_id = ?')
        .bind('past_due', Date.now(), obj.subscription).run();
    }
  } else if (evt.type === 'invoice.paid') {
    if (obj.subscription) {
      await env.DB.prepare('UPDATE members SET status = ?, updated_at = ? WHERE stripe_subscription_id = ?')
        .bind('active', Date.now(), obj.subscription).run();
    }
  }
  return json({ received: true });
}

export async function handleVaultApi(req, env) {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();

  if (path === '/api/vault/stripe/webhook' && method === 'POST') {
    return handleStripeWebhook(req, env);
  }

  if (method !== 'GET' && method !== 'HEAD' && !checkSameOrigin(req)) {
    return json({ error: 'Invalid origin' }, 403);
  }

  if (path === '/api/vault/health' && method === 'GET') {
    return json({
      ok: true,
      backend: 'cloudflare-d1',
      stripeCheckoutReady: Boolean(env.STRIPE_SECRET_KEY),
      stripeWebhookReady: Boolean(env.STRIPE_WEBHOOK_SECRET),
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

    const tierId = body.tierId === 'vault-1999' ? 'vault-1999' : 'vault-999';
    const billing = body.billing === 'annual' ? 'annual' : 'monthly';
    const wantFounding = Boolean(body.foundingMember);
    if (wantFounding && !foundingOpen()) {
      return json({ error: 'Founding Member spots closed after Jan 15, 2027. Please select the 30-day free trial.' }, 400);
    }
    const priceId = priceIdFor(env, tierId, billing);
    const now = Date.now();
    const firstChargeAt = wantFounding ? addOneYearMs(now) : (now + 30 * 864e5);
    const reminderAt = firstChargeAt - 5 * 864e5;
    const headers = setCookieHeader ? { 'set-cookie': setCookieHeader } : {};

    if (env.STRIPE_SECRET_KEY) {
      const origin = url.origin;
      const params = new URLSearchParams();
      params.set('mode', 'subscription');
      params.set('payment_method_collection', 'always');
      params.set('customer_email', member.email);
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
      params.set('metadata[member_id]', member.id);
      params.set('metadata[tier_id]', tierId);
      params.set('metadata[billing]', billing);
      params.set('metadata[founding_member]', wantFounding ? '1' : '0');
      const sRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          'authorization': 'Bearer ' + env.STRIPE_SECRET_KEY,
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
      await fetch('https://api.stripe.com/v1/subscriptions/' + encodeURIComponent(member.stripe_subscription_id), {
        method: 'POST',
        headers: {
          'authorization': 'Bearer ' + env.STRIPE_SECRET_KEY,
          'content-type': 'application/x-www-form-urlencoded'
        },
        body: 'cancel_at_period_end=true'
      });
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

export async function runReminderSweep(env) {
  const now = Date.now();
  const due = await env.DB.prepare(
    'SELECT id, email, handle, tier_id, billing, first_charge_at, founding_member FROM members WHERE status = ? AND cancel_at_period_end = 0 AND reminder_at IS NOT NULL AND reminder_at <= ? AND reminder_sent_at IS NULL LIMIT 50'
  ).bind('trialing', now).all();
  let sent = 0;
  for (const m of (due.results || [])) {
    if (env.RESEND_API_KEY) {
      const chargeDate = new Date(m.first_charge_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'authorization': 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({
          from: env.REMINDER_FROM || 'The Rubber Duck <noreply@therubberduck.net>',
          to: [m.email],
          subject: 'Reminder: Your free period on TheRubberDuck.net ends in 5 days',
          text: 'Hi ' + m.handle + ',\n\nThis is your 5-day heads-up before your first charge on ' + chargeDate + '.\n\nRemember: therubberduck.net is always free with no paywalls — only the premium tools cost money because they cost money to run. If you want to cancel before any charge, open https://therubberduck.net/vault/ and click Cancel.\n\n- The Rubber Duck'
        })
      });
      if (res.ok) {
        await env.DB.prepare('UPDATE members SET reminder_sent_at = ? WHERE id = ?').bind(now, m.id).run();
        sent++;
      }
    }
  }
  return { checked: (due.results || []).length, sent };
}

export default {
  async fetch(req, env) {
    return handleVaultApi(req, env);
  },
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runReminderSweep(env));
  }
};
