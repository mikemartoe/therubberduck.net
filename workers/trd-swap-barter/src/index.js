/* Swap Shop & Exchange shared backend.
   Peer-to-peer only. This Worker never holds funds or escrow.
   Secrets: ADMIN_EMAIL, ADMIN_BOOTSTRAP_SECRET, SESSION_SECRET,
   optional SHIPPO_API_KEY, EASYPOST_API_KEY, TURNSTILE_SECRET_KEY.
   AUTH_DEV_ECHO=1 is local-only and must never be set in production.
*/
import { previewRates } from './preview-rates.js';
import { CommunityRoom } from './chat-room.js';
import { MemberInbox, NegotiateRoom } from './negotiate-room.js';
import {
  b64url, b64urlToBytes, parseAttestation, verifyAssertion, verifyClientData, verifyRpId
} from './webauthn.js';

export { CommunityRoom, MemberInbox, NegotiateRoom };

const CATEGORIES = [
  'Books & Collectibles', 'Tools & Hobby', 'Low-Risk Tech & Gear',
  'Home & Garden', 'Local Services & Skills'
];
const KINDS = ['have', 'sale', 'want'];
const PLANS = ['monthly', 'annual', 'founding', 'complimentary', 'free_year'];
const FREE_YEAR_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FREE_YEAR_DAYS = 365;
function freeYearOpen(env) { return String(env.FREE_YEAR_OPEN == null ? '1' : env.FREE_YEAR_OPEN) !== '0'; }
function membershipModel(env) { return String(env.MEMBERSHIP_MODEL || 'join').trim().toLowerCase() === 'trade' ? 'trade' : 'join'; }
const PHOTO_MAX = 400_000;
const HANDLE_RE = /^[a-z0-9_]{3,24}$/;
const EMAIL_RE = /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i;

let schemaReady = false;

function isLocalRequest(request) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (ip && ip !== '127.0.0.1' && ip !== '::1') return false;
  const headerHost = String(request.headers.get('Host') || '').split(':')[0];
  let urlHost = '';
  try { urlHost = new URL(request.url).hostname; } catch (err) { urlHost = ''; }
  const localHost = [headerHost, urlHost].some((host) => host === 'localhost' || host === '127.0.0.1');
  // wrangler dev rewrites Host to the production route; loopback or missing CF IP still means local.
  return localHost || !ip || ip === '127.0.0.1' || ip === '::1';
}

function devEchoEnabled(request, env) {
  return env.AUTH_DEV_ECHO === '1' && isLocalRequest(request);
}

function emailAuthEnabled(request, env) {
  return !!(env.EMAIL && typeof env.EMAIL.send === 'function') || devEchoEnabled(request, env);
}

function originAllowed(request, env) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  const pub = env.PUBLIC_ORIGIN || 'https://therubberduck.net';
  if (origin === pub) return true;
  if (origin.startsWith('http://127.0.0.1') || origin.startsWith('http://localhost')) return true;
  return false;
}

function allowedOrigin(request, env) {
  const origin = request.headers.get('Origin') || '';
  const pub = env.PUBLIC_ORIGIN || 'https://therubberduck.net';
  if (!origin) return pub;
  if (origin === pub) return origin;
  if (origin.startsWith('http://127.0.0.1') || origin.startsWith('http://localhost')) return origin;
  return pub;
}

function corsHeaders(request, env) {
  return {
    'access-control-allow-origin': allowedOrigin(request, env),
    'access-control-allow-credentials': 'true',
    'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
    'access-control-allow-headers': 'content-type,cf-turnstile-response',
    'x-robots-tag': 'noindex, nofollow, noarchive',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store'
  };
}

function json(request, env, obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...corsHeaders(request, env), ...extra }
  });
}

function cookieSecure(request) {
  return new URL(request.url).protocol === 'https:' ? '; Secure' : '';
}

function sessionCookie(request, token, maxAge) {
  return `swap_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${cookieSecure(request)}`;
}

function clearCookie(request) {
  return `swap_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${cookieSecure(request)}`;
}

function readCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  const parts = raw.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return rest.join('=');
  }
  return '';
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function timingSafeEqual(a, b) {
  const aa = new TextEncoder().encode(String(a || ''));
  const bb = new TextEncoder().encode(String(b || ''));
  if (aa.length !== bb.length) return false;
  let out = 0;
  for (let i = 0; i < aa.length; i++) out |= aa[i] ^ bb[i];
  return out === 0;
}

function randomToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return b64url(buf);
}

function sixDigit() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 1000000).padStart(6, '0');
}

function containsPii(value) {
  const s = String(value || '');
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(s)) return true;
  if (/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/.test(s)) return true;
  if (/\b\d{1,5}\s+[A-Za-z0-9.'-]+\s+(st|street|ave|avenue|rd|road|blvd|ln|drive|dr)\b/i.test(s)) return true;
  return false;
}

function clip(s, n) {
  return String(s || '').trim().slice(0, n);
}

function handleOf(s) {
  return String(s || '').replace(/^@+/, '').trim().toLowerCase();
}

async function ensureSchema(env) {
  if (schemaReady) return;
  const sql = await SCHEMA_SQL;
  await env.DB.exec(sql);
  try { await env.DB.exec('ALTER TABLE listing_photos ADD COLUMN photo_b64 TEXT'); } catch (err) { /* already present */ }
  schemaReady = true;
}

const SCHEMA_SQL = Promise.resolve(`
CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, email TEXT UNIQUE, handle TEXT UNIQUE NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0, paid_plan TEXT, paid_until TEXT, founding INTEGER NOT NULL DEFAULT 0, complimentary INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, created_by TEXT, max_uses INTEGER NOT NULL DEFAULT 1, uses INTEGER NOT NULL DEFAULT 0, expires_at TEXT, note TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS allowlist (email TEXT PRIMARY KEY, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS otp_codes (email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, expires_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, pending_handle TEXT, pending_invite TEXT);
CREATE TABLE IF NOT EXISTS passkeys (cred_id TEXT PRIMARY KEY, member_id TEXT NOT NULL, public_jwk TEXT NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS webauthn_challenges (id TEXT PRIMARY KEY, member_id TEXT, email TEXT, handle TEXT, invite TEXT, challenge TEXT NOT NULL, purpose TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS listings (id TEXT PRIMARY KEY, kind TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, condition_or_scope TEXT NOT NULL, estimated_value REAL NOT NULL DEFAULT 0, accepts_in_trade TEXT, open_to_offers INTEGER NOT NULL DEFAULT 0, bulky INTEGER NOT NULL DEFAULT 0, fulfillment TEXT NOT NULL, trade_modes TEXT NOT NULL, item_or_service TEXT NOT NULL, location TEXT, handle TEXT NOT NULL, ownership_photo INTEGER NOT NULL DEFAULT 0, example INTEGER NOT NULL DEFAULT 0, linked_want_id TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS listing_photos (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, content_type TEXT NOT NULL, bytes BLOB NOT NULL, photo_b64 TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS want_offers (id TEXT PRIMARY KEY, want_id TEXT NOT NULL, from_handle TEXT NOT NULL, listing_id TEXT, note TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trades (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, actor_handle TEXT NOT NULL, owner_handle TEXT NOT NULL, state TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS deals (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, title TEXT NOT NULL, mode TEXT NOT NULL, state TEXT NOT NULL, participants TEXT NOT NULL, roles TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reviews (id TEXT PRIMARY KEY, deal_id TEXT NOT NULL, from_handle TEXT NOT NULL, to_handle TEXT NOT NULL, role TEXT NOT NULL, stars INTEGER NOT NULL, text TEXT NOT NULL, status TEXT NOT NULL, admin_note TEXT, created_at TEXT NOT NULL, moderated_at TEXT);
CREATE TABLE IF NOT EXISTS blog_posts (id TEXT PRIMARY KEY, handle TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS chat_messages (id TEXT PRIMARY KEY, handle TEXT NOT NULL, text TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, from_handle TEXT NOT NULL, to_handle TEXT NOT NULL, listing_id TEXT, alg TEXT, iv TEXT NOT NULL, ciphertext TEXT NOT NULL, sender_pub TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS public_keys (handle TEXT PRIMARY KEY, public_jwk TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS recovery_codes (code_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL, expires_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rate_limits (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS negotiate_rooms (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, trade_id TEXT, deal_id TEXT, party_a TEXT NOT NULL, party_b TEXT NOT NULL, created_by TEXT NOT NULL, state TEXT NOT NULL, proposal_from TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS negotiate_messages (id TEXT PRIMARY KEY, room_id TEXT NOT NULL, from_handle TEXT NOT NULL, kind TEXT NOT NULL, alg TEXT, iv TEXT NOT NULL, ciphertext TEXT NOT NULL, sender_pub TEXT, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS negotiate_reads (room_id TEXT NOT NULL, handle TEXT NOT NULL, last_read_at TEXT NOT NULL, PRIMARY KEY (room_id, handle));
CREATE TABLE IF NOT EXISTS negotiate_notices (id TEXT PRIMARY KEY, handle TEXT NOT NULL, room_id TEXT NOT NULL, listing_id TEXT, kind TEXT NOT NULL, from_handle TEXT, created_at TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS free_year_claims (id TEXT PRIMARY KEY, member_id TEXT UNIQUE NOT NULL, handle TEXT NOT NULL, substack_email TEXT UNIQUE NOT NULL, source TEXT NOT NULL DEFAULT 'substack_dec28', claimed_at TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS idx_negotiate_pair ON negotiate_rooms(listing_id, party_a, party_b);
CREATE INDEX IF NOT EXISTS idx_negotiate_party_a ON negotiate_rooms(party_a, updated_at);
CREATE INDEX IF NOT EXISTS idx_negotiate_party_b ON negotiate_rooms(party_b, updated_at);
CREATE INDEX IF NOT EXISTS idx_negotiate_listing ON negotiate_rooms(listing_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_negotiate_messages_room ON negotiate_messages(room_id, created_at);
CREATE INDEX IF NOT EXISTS idx_negotiate_notices_handle ON negotiate_notices(handle, seen, created_at);
`);

async function rateLimit(env, request, key, limit, windowMs) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const bucket = `${key}:${ip}`;
  const now = Date.now();
  const row = await env.DB.prepare('SELECT n, reset_at FROM rate_limits WHERE bucket = ?').bind(bucket).first();
  if (!row || now > row.reset_at) {
    await env.DB.prepare('INSERT OR REPLACE INTO rate_limits (bucket, n, reset_at) VALUES (?, 1, ?)').bind(bucket, now + windowMs).run();
    return true;
  }
  if (row.n >= limit) return false;
  await env.DB.prepare('UPDATE rate_limits SET n = n + 1 WHERE bucket = ?').bind(bucket).run();
  return true;
}

async function readJson(request) {
  const text = await request.text();
  if (!text) return {};
  if (text.length > 700_000) throw new Error('payload too large');
  return JSON.parse(text);
}

function publicMember(row) {
  if (!row) return null;
  return {
    id: row.id,
    handle: row.handle,
    admin: !!row.is_admin,
    paidPlan: row.paid_plan || null,
    paidUntil: row.paid_until || null,
    founding: !!row.founding,
    complimentary: !!row.complimentary,
    paid: isPaid(row)
  };
}

function isPaid(row) {
  if (!row) return false;
  if (row.is_admin || row.complimentary || row.founding) return true;
  if (!row.paid_plan) return false;
  if (row.paid_plan === 'founding' || row.paid_plan === 'complimentary') return true;
  if (!row.paid_until) return true;
  return Date.parse(row.paid_until) > Date.now();
}

function sessionPepper(env, request) {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (isLocalRequest(request)) return 'dev';
  return '';
}

async function memberFromRequest(env, request) {
  const pepper = sessionPepper(env, request);
  if (!pepper) return null;
  const token = readCookie(request, 'swap_session');
  if (!token) return null;
  const hash = await sha256Hex(token + pepper);
  const sess = await env.DB.prepare('SELECT member_id, expires_at FROM sessions WHERE token_hash = ?').bind(hash).first();
  if (!sess || Date.parse(sess.expires_at) < Date.now()) return null;
  return env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(sess.member_id).first();
}

async function createSession(env, request, memberId) {
  const pepper = sessionPepper(env, request);
  if (!pepper) throw new Error('SESSION_SECRET missing');
  const token = randomToken();
  const hash = await sha256Hex(token + pepper);
  const expires = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  await env.DB.prepare('INSERT INTO sessions (token_hash, member_id, expires_at) VALUES (?, ?, ?)').bind(hash, memberId, expires).run();
  return sessionCookie(request, token, 30 * 24 * 3600);
}

function listingFromRow(row, photos) {
  return {
    id: row.id,
    kind: row.kind,
    category: row.category,
    title: row.title,
    summary: row.summary,
    conditionOrScope: row.condition_or_scope,
    estimatedValue: row.estimated_value,
    acceptsInTrade: row.accepts_in_trade,
    openToOffers: !!row.open_to_offers,
    bulky: !!row.bulky,
    fulfillment: row.fulfillment,
    tradeModes: JSON.parse(row.trade_modes || '[]'),
    itemOrService: row.item_or_service,
    location: row.location,
    handle: row.handle,
    ownershipPhoto: !!row.ownership_photo,
    example: !!row.example,
    linkedWantId: row.linked_want_id || null,
    photos: photos || [],
    createdAt: row.created_at
  };
}

async function photosFor(env, listingId) {
  const rows = await env.DB.prepare('SELECT id FROM listing_photos WHERE listing_id = ? ORDER BY created_at ASC').bind(listingId).all();
  return (rows.results || []).map((r) => `/api/swap/photos/${r.id}`);
}

async function allListings(env) {
  const rows = await env.DB.prepare('SELECT * FROM listings WHERE example = 0 ORDER BY created_at DESC LIMIT 200').all();
  const out = [];
  for (const row of rows.results || []) {
    out.push(listingFromRow(row, await photosFor(env, row.id)));
  }
  return out;
}

function tokens(s) {
  return String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2);
}

function scoreMatch(a, b) {
  const at = tokens(`${a.title} ${a.summary} ${a.acceptsInTrade} ${a.category}`);
  const bt = tokens(`${b.title} ${b.summary} ${b.acceptsInTrade} ${b.category}`);
  const overlap = at.filter((t) => bt.includes(t));
  return overlap.length + (a.category === b.category ? 2 : 0);
}

function matchWantsToSupply(supply, listings) {
  return listings.filter((l) => l.kind === 'want' && l.id !== supply.id).map((want) => ({
    listing: want, score: scoreMatch(supply, want)
  })).filter((m) => m.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);
}

function matchSupplyToWant(want, listings) {
  return listings.filter((l) => (l.kind === 'have' || l.kind === 'sale') && l.id !== want.id).map((supply) => ({
    listing: supply, score: scoreMatch(want, supply)
  })).filter((m) => m.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);
}

async function pendingReviews(env, handle) {
  const deals = await env.DB.prepare("SELECT * FROM deals WHERE state IN ('awaiting_reviews','completed')").all();
  const reviews = await env.DB.prepare('SELECT deal_id, from_handle FROM reviews').all();
  const have = new Set((reviews.results || []).map((r) => `${r.deal_id}:${r.from_handle}`));
  return (deals.results || []).filter((d) => {
    const parts = JSON.parse(d.participants || '[]');
    return parts.includes(handle) && !have.has(`${d.id}:${handle}`);
  });
}

async function requireMember(env, request) {
  const member = await memberFromRequest(env, request);
  if (!member) return { error: json(request, env, { error: 'sign in required' }, 401) };
  return { member };
}

async function requirePaid(env, request) {
  const got = await requireMember(env, request);
  if (got.error) return got;
  if (!isPaid(got.member)) return { error: json(request, env, { error: 'paid membership required', paid: false }, 402) };
  const pending = await pendingReviews(env, got.member.handle);
  if (pending.length) return { error: json(request, env, { error: 'mandatory review pending', pending: pending.map((d) => d.id) }, 403) };
  return got;
}

async function requireAdmin(env, request) {
  const got = await requireMember(env, request);
  if (got.error) return got;
  const adminEmail = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (!got.member.is_admin || !adminEmail || String(got.member.email || '').toLowerCase() !== adminEmail) {
    return { error: json(request, env, { error: 'admin required' }, 403) };
  }
  return got;
}

async function sendOtpEmail(env, email, code) {
  if (env.EMAIL && typeof env.EMAIL.send === 'function') {
    await env.EMAIL.send({
      from: { email: 'swap@therubberduck.net', name: 'Rubber Duck Swap Shop' },
      to: [{ email }],
      subject: 'Your Swap Shop sign-in code',
      text: `Your closed-beta sign-in code is ${code}. It expires in 10 minutes. If you did not request this, ignore this email.`,
      html: `<p>Your closed-beta sign-in code is <b>${code}</b>.</p><p>It expires in 10 minutes.</p>`
    });
    return true;
  }
  return false;
}

async function issueOtp(env, request, email, extra = {}) {
  const pepper = sessionPepper(env, request);
  if (!pepper) throw new Error('SESSION_SECRET missing');
  const code = sixDigit();
  const hash = await sha256Hex(code + pepper);
  const expires = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  await env.DB.prepare(
    'INSERT OR REPLACE INTO otp_codes (email, code_hash, expires_at, attempts, pending_handle, pending_invite) VALUES (?, ?, ?, 0, ?, ?)'
  ).bind(email, hash, expires, extra.handle || null, extra.invite || null).run();
  const sent = await sendOtpEmail(env, email, code);
  const echo = extra.devEcho ? code : undefined;
  return { sent, echo };
}

async function inviteOk(env, code) {
  if (!code) return false;
  const invite = await env.DB.prepare('SELECT * FROM invites WHERE code = ?').bind(code).first();
  if (!invite) return false;
  if (invite.expires_at && Date.parse(invite.expires_at) < Date.now()) return false;
  if (invite.uses >= invite.max_uses) return false;
  return true;
}

async function allowlistOk(env, email) {
  if (!email) return false;
  const allowed = await env.DB.prepare('SELECT email FROM allowlist WHERE email = ?').bind(email).first();
  return !!allowed;
}

async function consumeInvite(env, code) {
  if (!code) return false;
  const result = await env.DB.prepare(
    `UPDATE invites SET uses = uses + 1
     WHERE code = ? AND uses < max_uses
     AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)`
  ).bind(code, new Date().toISOString()).run();
  return !!(result && result.meta && result.meta.changes);
}

function rpId(env, request) {
  const origin = request.headers.get('Origin') || '';
  try {
    const host = new URL(origin).hostname;
    if ((host === 'localhost' || host === '127.0.0.1') && isLocalRequest(request)) return 'localhost';
  } catch (err) { /* use the configured relying party */ }
  const host = new URL(request.url).hostname;
  if (host === 'localhost' || host === '127.0.0.1') return 'localhost';
  return env.RP_ID || 'therubberduck.net';
}

function authBurst(request, env, productionLimit) {
  return devEchoEnabled(request, env) ? Math.max(productionLimit, 80) : productionLimit;
}

function originOf(request) {
  return request.headers.get('Origin') || new URL(request.url).origin;
}

async function chatStub(env) {
  return env.CHAT.getByName('community');
}

function pairHandles(a, b) {
  return [a, b].sort();
}

function roomPublic(row) {
  return {
    id: row.id,
    listingId: row.listing_id,
    tradeId: row.trade_id || null,
    dealId: row.deal_id || null,
    partyA: row.party_a,
    partyB: row.party_b,
    createdBy: row.created_by,
    state: row.state,
    proposalFrom: row.proposal_from || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function isRoomParty(row, handle) {
  return !!row && (row.party_a === handle || row.party_b === handle);
}

function otherParty(row, handle) {
  return row.party_a === handle ? row.party_b : row.party_a;
}

async function listingById(env, id) {
  if (!id) return null;
  return env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(id).first();
}

async function canOpenRoom(env, listing, me, peer) {
  if (!listing || !peer || peer === me) return false;
  const peerMember = await env.DB.prepare('SELECT handle FROM members WHERE handle = ?').bind(peer).first();
  if (!peerMember) return false;
  if (listing.handle === me || listing.handle === peer) {
    if (listing.handle === peer && listing.handle !== me) return true;
    const trade = await env.DB.prepare(
      'SELECT id FROM trades WHERE listing_id = ? AND ((actor_handle = ? AND owner_handle = ?) OR (actor_handle = ? AND owner_handle = ?))'
    ).bind(listing.id, me, peer, peer, me).first();
    if (trade) return true;
    const offer = await env.DB.prepare(
      'SELECT id FROM want_offers WHERE want_id = ? AND from_handle = ?'
    ).bind(listing.id, listing.handle === me ? peer : me).first();
    if (offer) return true;
    const deal = await env.DB.prepare('SELECT participants FROM deals WHERE listing_id = ?').bind(listing.id).first();
    if (deal) {
      const parts = JSON.parse(deal.participants || '[]');
      if (parts.includes(me) && parts.includes(peer)) return true;
    }
    const existing = await env.DB.prepare(
      'SELECT id FROM negotiate_rooms WHERE listing_id = ? AND ((party_a = ? AND party_b = ?) OR (party_a = ? AND party_b = ?))'
    ).bind(listing.id, me, peer, peer, me).first();
    return !!existing;
  }
  return false;
}

async function notifyMember(env, handle, notice) {
  const id = crypto.randomUUID();
  const at = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO negotiate_notices (id, handle, room_id, listing_id, kind, from_handle, created_at, seen) VALUES (?, ?, ?, ?, ?, ?, ?, 0)'
  ).bind(id, handle, notice.roomId, notice.listingId || null, notice.kind, notice.from || null, at).run();
  try {
    await env.INBOX.getByName(handle).fetch(new Request('https://inbox/notify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'notice', notice: { id, roomId: notice.roomId, listingId: notice.listingId || null, kind: notice.kind, from: notice.from || null, at } })
    }));
  } catch (err) { /* live notice is best-effort; D1 keeps the unread row */ }
}

async function publishRoom(env, roomId, payload) {
  try {
    await env.NEGOTIATE.getByName(roomId).fetch(new Request('https://negotiate/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    }));
  } catch (err) { /* live fanout is best-effort; history stays in D1 */ }
}

async function carryAgreementIntoTrade(env, room) {
  const listing = await listingById(env, room.listing_id);
  if (!listing) return null;
  const owner = listing.handle;
  const actor = room.party_a === owner ? room.party_b : room.party_a;
  let trade = await env.DB.prepare(
    'SELECT * FROM trades WHERE listing_id = ? AND actor_handle = ? AND owner_handle = ?'
  ).bind(listing.id, actor, owner).first();
  const now = new Date().toISOString();
  if (!trade) {
    const id = 'tr-' + crypto.randomUUID();
    await env.DB.prepare(
      'INSERT INTO trades (id, listing_id, actor_handle, owner_handle, state, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(id, listing.id, actor, owner, 'locked', now).run();
    trade = await env.DB.prepare('SELECT * FROM trades WHERE id = ?').bind(id).first();
  } else if (['listed', 'offer', 'negotiation'].includes(trade.state)) {
    await env.DB.prepare('UPDATE trades SET state = ?, updated_at = ? WHERE id = ?').bind('locked', now, trade.id).run();
    trade = { ...trade, state: 'locked' };
  }
  await env.DB.prepare('UPDATE negotiate_rooms SET trade_id = ?, updated_at = ? WHERE id = ?').bind(trade.id, now, room.id).run();
  return trade;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    await ensureSchema(env);
    if (!env.SESSION_SECRET && !isLocalRequest(request)) {
      return json(request, env, { error: 'server misconfigured' }, 503);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'OPTIONS' && !originAllowed(request, env)) {
      return json(request, env, { error: 'origin rejected' }, 403);
    }
    const allLimit = devEchoEnabled(request, env) ? 2000 : 120;
    if (!(await rateLimit(env, request, 'all', allLimit, 60_000))) {
      return json(request, env, { error: 'rate limited' }, 429);
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (request.method === 'GET' && path === '/api/swap/health') {
        return json(request, env, {
          ok: true,
          mode: env.SWAP_BARTER_MODE || 'preview',
          escrow: false,
          email: emailAuthEnabled(request, env),
          emailBound: !!(env.EMAIL && typeof env.EMAIL.send === 'function'),
          passkey: true,
          photos: 'd1',
          chat: 'durable-object',
          freeYearOpen: freeYearOpen(env),
          membershipModel: membershipModel(env)
        });
      }

      if (request.method === 'GET' && path === '/api/swap/me') {
        const member = await memberFromRequest(env, request);
        if (!member) return json(request, env, { member: null });
        const pending = await pendingReviews(env, member.handle);
        return json(request, env, { member: publicMember(member), pendingReviews: pending.length });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/logout') {
        const token = readCookie(request, 'swap_session');
        if (token) {
          const pepper = sessionPepper(env, request);
          if (pepper) {
            const hash = await sha256Hex(token + pepper);
            await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
          }
        }
        return json(request, env, { ok: true }, 200, { 'set-cookie': clearCookie(request) });
      }

      if (request.method === 'GET' && path === '/api/swap/auth/config') {
        return json(request, env, {
          passkey: true,
          email: emailAuthEnabled(request, env),
          emailBound: !!(env.EMAIL && typeof env.EMAIL.send === 'function'),
          freeYearOpen: freeYearOpen(env),
          membershipModel: membershipModel(env)
        });
      }

      if (request.method === 'GET' && path === '/api/swap/free-year/status') {
        const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM free_year_claims').first();
        return json(request, env, { open: freeYearOpen(env), claimed: row ? row.n : 0 });
      }

      if (request.method === 'POST' && path === '/api/swap/membership/claim-free-year') {
        if (!(await rateLimit(env, request, 'freeyear', authBurst(request, env, 8), 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        if (!freeYearOpen(env)) return json(request, env, { error: 'Free First Year claim window is closed' }, 403);
        const got = await requireMember(env, request);
        if (got.error) return got.error;
        if (isPaid(got.member)) return json(request, env, { error: 'Your account already has active membership', member: publicMember(got.member) }, 409);
        const body = await readJson(request);
        const substackEmail = clip(body.substackEmail || body.email, 120).toLowerCase();
        if (!FREE_YEAR_EMAIL_RE.test(substackEmail)) return json(request, env, { error: 'Enter the valid email you use to read The Rubber Duck on Substack' }, 400);
        const existingMemberClaim = await env.DB.prepare('SELECT id FROM free_year_claims WHERE member_id = ?').bind(got.member.id).first();
        if (existingMemberClaim) return json(request, env, { error: 'This account already claimed a Free First Year' }, 409);
        const existingEmailClaim = await env.DB.prepare('SELECT id FROM free_year_claims WHERE substack_email = ?').bind(substackEmail).first();
        if (existingEmailClaim) return json(request, env, { error: 'That Substack email has already claimed a Free First Year' }, 409);
        const nowIso = new Date().toISOString();
        const untilIso = new Date(Date.now() + FREE_YEAR_DAYS * 24 * 3600 * 1000).toISOString();
        const claimId = 'fy-' + crypto.randomUUID();
        await env.DB.prepare(
          'INSERT INTO free_year_claims (id, member_id, handle, substack_email, source, claimed_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).bind(claimId, got.member.id, got.member.handle, substackEmail, 'substack_dec28', nowIso, untilIso).run();
        await env.DB.prepare(
          'UPDATE members SET paid_plan = ?, paid_until = ? WHERE id = ?'
        ).bind('free_year', untilIso, got.member.id).run();
        const updated = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(got.member.id).first();
        return json(request, env, { ok: true, member: publicMember(updated), expiresAt: untilIso });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/start') {
        if (!emailAuthEnabled(request, env)) return json(request, env, { error: 'email codes are not enabled' }, 404);
        if (!(await rateLimit(env, request, 'auth', 8, 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const body = await readJson(request);
        const email = clip(body.email, 120).toLowerCase();
        const handle = handleOf(body.handle);
        const invite = clip(body.invite, 64);
        if (!EMAIL_RE.test(email)) return json(request, env, { error: 'valid email required' }, 400);
        const adminEmail = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
        const existing = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(email).first();
        if (!existing) {
          if (email !== adminEmail) {
            if (!HANDLE_RE.test(handle)) return json(request, env, { error: 'handle must be 3-24 letters, numbers, or underscore' }, 400);
            const taken = await env.DB.prepare('SELECT id FROM members WHERE handle = ?').bind(handle).first();
            if (taken) return json(request, env, { error: 'handle taken' }, 409);
            const invited = (await inviteOk(env, invite)) || (await allowlistOk(env, email));
            if (!invited) return json(request, env, { error: 'invite code or allowlist required' }, 403);
          }
        }
        const otp = await issueOtp(env, request, email, { handle: existing ? existing.handle : (email === adminEmail ? (handle || 'owner') : handle), invite, devEcho: devEchoEnabled(request, env) });
        return json(request, env, {
          ok: true,
          delivery: otp.sent ? 'email' : (otp.echo ? 'dev' : 'pending'),
          devCode: otp.echo
        });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/verify') {
        if (!emailAuthEnabled(request, env)) return json(request, env, { error: 'email codes are not enabled' }, 404);
        if (!(await rateLimit(env, request, 'authv', 12, 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const body = await readJson(request);
        const email = clip(body.email, 120).toLowerCase();
        const code = clip(body.code, 12);
        const row = await env.DB.prepare('SELECT * FROM otp_codes WHERE email = ?').bind(email).first();
        if (!row || Date.parse(row.expires_at) < Date.now()) return json(request, env, { error: 'code expired' }, 400);
        if (row.attempts >= 5) return json(request, env, { error: 'too many attempts' }, 429);
        const pepper = sessionPepper(env, request);
        if (!pepper) return json(request, env, { error: 'server misconfigured' }, 503);
        const hash = await sha256Hex(code + pepper);
        if (!timingSafeEqual(hash, row.code_hash)) {
          await env.DB.prepare('UPDATE otp_codes SET attempts = attempts + 1 WHERE email = ?').bind(email).run();
          return json(request, env, { error: 'invalid code' }, 401);
        }
        await env.DB.prepare('DELETE FROM otp_codes WHERE email = ?').bind(email).run();
        let member = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(email).first();
        const adminEmail = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
        if (!member) {
          const handle = email === adminEmail ? handleOf(body.handle || row.pending_handle || 'owner') : handleOf(row.pending_handle);
          if (!HANDLE_RE.test(handle)) return json(request, env, { error: 'handle required' }, 400);
          if (email !== adminEmail) {
            const invited = (await allowlistOk(env, email)) || (await consumeInvite(env, row.pending_invite));
            if (!invited) return json(request, env, { error: 'invite code or allowlist required' }, 403);
          }
          const id = crypto.randomUUID();
          await env.DB.prepare(
            'INSERT INTO members (id, email, handle, is_admin, created_at) VALUES (?, ?, ?, ?, ?)'
          ).bind(id, email, handle, email === adminEmail ? 1 : 0, new Date().toISOString()).run();
          member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
        } else if (email === adminEmail && !member.is_admin) {
          await env.DB.prepare('UPDATE members SET is_admin = 1 WHERE id = ?').bind(member.id).run();
          member.is_admin = 1;
        }
        const cookie = await createSession(env, request, member.id);
        return json(request, env, { ok: true, member: publicMember(member) }, 200, { 'set-cookie': cookie });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/passkey/register/options') {
        if (!(await rateLimit(env, request, 'pkregopt', authBurst(request, env, 10), 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const body = await readJson(request);
        const member = await memberFromRequest(env, request);
        const email = clip(body.email, 120).toLowerCase();
        const adminEmail = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
        if (email && adminEmail && email === adminEmail && !member) {
          return json(request, env, { error: 'owner setup required' }, 403);
        }
        const isFreeYearClaim = !member && clip(body.claim, 32) === 'substack-free-year';
        let claimEmail = null;
        if (!member) {
          const handle = handleOf(body.handle);
          if (!HANDLE_RE.test(handle)) return json(request, env, { error: 'handle must be 3-24 letters, numbers, or underscore' }, 400);
          const taken = await env.DB.prepare('SELECT id FROM members WHERE handle = ?').bind(handle).first();
          if (taken) return json(request, env, { error: 'handle taken' }, 409);
          if (isFreeYearClaim) {
            if (!freeYearOpen(env)) return json(request, env, { error: 'Free First Year claim window is closed' }, 403);
            claimEmail = clip(body.substackEmail || body.email, 120).toLowerCase();
            if (!FREE_YEAR_EMAIL_RE.test(claimEmail)) return json(request, env, { error: 'Enter the valid email you use to read The Rubber Duck on Substack' }, 400);
            const used = await env.DB.prepare('SELECT id FROM free_year_claims WHERE substack_email = ?').bind(claimEmail).first();
            if (used) return json(request, env, { error: 'That Substack email has already claimed a Free First Year' }, 409);
          } else {
            if (!(await inviteOk(env, clip(body.invite, 64)))) return json(request, env, { error: 'invite code required' }, 403);
          }
        }
        const challenge = randomToken(32);
        const id = crypto.randomUUID();
        const purpose = member && member.is_admin ? 'admin' : (isFreeYearClaim ? 'register_free_year' : 'register');
        await env.DB.prepare(
          'INSERT INTO webauthn_challenges (id, member_id, email, handle, invite, challenge, purpose, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(id, member ? member.id : null, claimEmail, handleOf(body.handle) || null, isFreeYearClaim ? 'SUBSTACK_FREE_YEAR' : (clip(body.invite, 64) || null), challenge, purpose, new Date(Date.now() + 5 * 60 * 1000).toISOString()).run();
        const userHandle = member ? member.handle : handleOf(body.handle);
        return json(request, env, {
          challengeId: id,
          publicKey: {
            challenge,
            rp: { name: 'Rubber Duck Swap Shop', id: rpId(env, request) },
            user: { id: b64url(new TextEncoder().encode(member ? member.id : userHandle || 'new')), name: userHandle || 'member', displayName: userHandle || 'member' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'preferred' },
            timeout: 60000
          }
        });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/passkey/register') {
        if (!(await rateLimit(env, request, 'pkreg', authBurst(request, env, 10), 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const body = await readJson(request);
        const ch = await env.DB.prepare('SELECT * FROM webauthn_challenges WHERE id = ?').bind(body.challengeId).first();
        if (!ch || (ch.purpose !== 'register' && ch.purpose !== 'register_free_year' && ch.purpose !== 'recover' && ch.purpose !== 'admin') || Date.parse(ch.expires_at) < Date.now()) return json(request, env, { error: 'challenge expired' }, 400);
        const clientDataJSON = b64urlToBytes(body.response.clientDataJSON);
        await verifyClientData(clientDataJSON, 'webauthn.create', ch.challenge, originOf(request));
        const parsed = parseAttestation(b64urlToBytes(body.response.attestationObject));
        await verifyRpId(parsed.authData, rpId(env, request));
        let member = await memberFromRequest(env, request);
        if (ch.purpose === 'recover') {
          member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(ch.member_id).first();
          if (!member) return json(request, env, { error: 'recovery expired' }, 400);
        } else if (ch.purpose === 'admin') {
          const sessionMember = await memberFromRequest(env, request);
          member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(ch.member_id).first();
          if (!sessionMember || !member || sessionMember.id !== member.id || !member.is_admin) {
            return json(request, env, { error: 'owner setup required' }, 403);
          }
        } else if (ch.purpose === 'register_free_year' && !member) {
          if (!freeYearOpen(env)) return json(request, env, { error: 'Free First Year claim window is closed' }, 403);
          const handle = handleOf(ch.handle);
          if (!HANDLE_RE.test(handle)) return json(request, env, { error: 'handle required' }, 400);
          const claimEmail = clip(ch.email, 120).toLowerCase();
          if (!FREE_YEAR_EMAIL_RE.test(claimEmail)) return json(request, env, { error: 'valid Substack email required' }, 400);
          const used = await env.DB.prepare('SELECT id FROM free_year_claims WHERE substack_email = ?').bind(claimEmail).first();
          if (used) return json(request, env, { error: 'That Substack email has already claimed a Free First Year' }, 409);
          const id = crypto.randomUUID();
          const nowIso = new Date().toISOString();
          const untilIso = new Date(Date.now() + FREE_YEAR_DAYS * 24 * 3600 * 1000).toISOString();
          await env.DB.prepare(
            'INSERT INTO members (id, email, handle, is_admin, paid_plan, paid_until, founding, complimentary, created_at) VALUES (?, ?, ?, 0, ?, ?, 0, 0, ?)'
          ).bind(id, null, handle, 'free_year', untilIso, nowIso).run();
          await env.DB.prepare(
            'INSERT INTO free_year_claims (id, member_id, handle, substack_email, source, claimed_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).bind('fy-' + crypto.randomUUID(), id, handle, claimEmail, 'substack_dec28', nowIso, untilIso).run();
          member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
        } else if (!member) {
          const handle = handleOf(ch.handle);
          if (!HANDLE_RE.test(handle)) return json(request, env, { error: 'handle required' }, 400);
          const invited = await consumeInvite(env, ch.invite);
          if (!invited) return json(request, env, { error: 'invite code required' }, 403);
          const id = crypto.randomUUID();
          await env.DB.prepare(
            'INSERT INTO members (id, email, handle, is_admin, created_at) VALUES (?, ?, ?, 0, ?)'
          ).bind(id, null, handle, new Date().toISOString()).run();
          member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
        }
        await env.DB.prepare(
          'INSERT INTO passkeys (cred_id, member_id, public_jwk, sign_count, created_at) VALUES (?, ?, ?, ?, ?)'
        ).bind(parsed.credId, member.id, JSON.stringify(parsed.publicJwk), parsed.signCount || 0, new Date().toISOString()).run();
        await env.DB.prepare('DELETE FROM webauthn_challenges WHERE id = ?').bind(ch.id).run();
        const cookie = await createSession(env, request, member.id);
        return json(request, env, { ok: true, member: publicMember(member) }, 200, { 'set-cookie': cookie });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/passkey/login/options') {
        if (!(await rateLimit(env, request, 'pkloginopt', authBurst(request, env, 20), 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const challenge = randomToken(32);
        const id = crypto.randomUUID();
        await env.DB.prepare(
          'INSERT INTO webauthn_challenges (id, challenge, purpose, expires_at) VALUES (?, ?, ?, ?)'
        ).bind(id, challenge, 'login', new Date(Date.now() + 5 * 60 * 1000).toISOString()).run();
        return json(request, env, {
          challengeId: id,
          publicKey: {
            challenge,
            rpId: rpId(env, request),
            userVerification: 'preferred',
            timeout: 60000
          }
        });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/passkey/login') {
        if (!(await rateLimit(env, request, 'pklogin', authBurst(request, env, 20), 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const body = await readJson(request);
        const ch = await env.DB.prepare('SELECT * FROM webauthn_challenges WHERE id = ?').bind(body.challengeId).first();
        if (!ch || ch.purpose !== 'login' || Date.parse(ch.expires_at) < Date.now()) return json(request, env, { error: 'challenge expired' }, 400);
        const credId = body.id;
        const passkey = await env.DB.prepare('SELECT * FROM passkeys WHERE cred_id = ?').bind(credId).first();
        if (!passkey) return json(request, env, { error: 'unknown passkey' }, 401);
        const clientDataJSON = b64urlToBytes(body.response.clientDataJSON);
        await verifyClientData(clientDataJSON, 'webauthn.get', ch.challenge, originOf(request));
        await verifyRpId(b64urlToBytes(body.response.authenticatorData), rpId(env, request));
        await verifyAssertion({
          publicJwk: JSON.parse(passkey.public_jwk),
          authenticatorData: b64urlToBytes(body.response.authenticatorData),
          clientDataJSON,
          signature: b64urlToBytes(body.response.signature)
        });
        await env.DB.prepare('DELETE FROM webauthn_challenges WHERE id = ?').bind(ch.id).run();
        const member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(passkey.member_id).first();
        const cookie = await createSession(env, request, member.id);
        return json(request, env, { ok: true, member: publicMember(member) }, 200, { 'set-cookie': cookie });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/admin-bootstrap') {
        if (!(await rateLimit(env, request, 'bootstrap', authBurst(request, env, 5), 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const body = await readJson(request);
        const secret = String(env.ADMIN_BOOTSTRAP_SECRET || '');
        const adminEmail = String(env.ADMIN_EMAIL || '').trim().toLowerCase();
        if (!secret || !timingSafeEqual(body.secret, secret)) return json(request, env, { error: 'bootstrap rejected' }, 403);
        if (!adminEmail || clip(body.email, 120).toLowerCase() !== adminEmail) return json(request, env, { error: 'bootstrap rejected' }, 403);
        let member = await env.DB.prepare('SELECT * FROM members WHERE email = ?').bind(adminEmail).first();
        if (!member) {
          const id = crypto.randomUUID();
          await env.DB.prepare(
            'INSERT INTO members (id, email, handle, is_admin, complimentary, created_at) VALUES (?, ?, ?, 1, 1, ?)'
          ).bind(id, adminEmail, handleOf(body.handle || 'owner'), new Date().toISOString()).run();
          member = await env.DB.prepare('SELECT * FROM members WHERE id = ?').bind(id).first();
        } else if (!member.is_admin) {
          await env.DB.prepare('UPDATE members SET is_admin = 1, complimentary = 1 WHERE id = ?').bind(member.id).run();
          member.is_admin = 1;
        }
        const cookie = await createSession(env, request, member.id);
        return json(request, env, { ok: true, member: publicMember(member) }, 200, { 'set-cookie': cookie });
      }

      if (request.method === 'POST' && path === '/api/swap/auth/recover') {
        if (!(await rateLimit(env, request, 'recover', 8, 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const body = await readJson(request);
        const handle = handleOf(body.handle);
        const code = clip(body.code, 64);
        const member = await env.DB.prepare('SELECT * FROM members WHERE handle = ?').bind(handle).first();
        if (!member || !code) return json(request, env, { error: 'recovery rejected' }, 403);
        const pepper = sessionPepper(env, request);
        if (!pepper) return json(request, env, { error: 'server misconfigured' }, 503);
        const hash = await sha256Hex(code + pepper);
        const row = await env.DB.prepare('SELECT * FROM recovery_codes WHERE code_hash = ?').bind(hash).first();
        if (!row || row.used || row.member_id !== member.id || Date.parse(row.expires_at) < Date.now()) {
          return json(request, env, { error: 'recovery rejected' }, 403);
        }
        const used = await env.DB.prepare('UPDATE recovery_codes SET used = 1 WHERE code_hash = ? AND used = 0').bind(hash).run();
        if (!(used && used.meta && used.meta.changes)) return json(request, env, { error: 'recovery rejected' }, 403);
        const challenge = randomToken(32);
        const id = crypto.randomUUID();
        await env.DB.prepare(
          'INSERT INTO webauthn_challenges (id, member_id, handle, challenge, purpose, expires_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).bind(id, member.id, member.handle, challenge, 'recover', new Date(Date.now() + 5 * 60 * 1000).toISOString()).run();
        return json(request, env, {
          challengeId: id,
          publicKey: {
            challenge,
            rp: { name: 'Rubber Duck Swap Shop', id: rpId(env, request) },
            user: { id: b64url(new TextEncoder().encode(member.id)), name: member.handle, displayName: member.handle },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'preferred' },
            timeout: 60000
          }
        });
      }

      if (request.method === 'GET' && path === '/api/swap/demand') {
        const listings = await allListings(env);
        const wants = listings.filter((l) => l.kind === 'want');
        const byCategory = {};
        for (const cat of CATEGORIES) byCategory[cat] = 0;
        let budget = 0;
        for (const want of wants) {
          byCategory[want.category] = (byCategory[want.category] || 0) + 1;
          budget += Number(want.estimatedValue) || 0;
        }
        const fulfilled = await env.DB.prepare(
          "SELECT COUNT(*) AS n FROM deals WHERE state IN ('awaiting_reviews','closed','completed')"
        ).first();
        return json(request, env, {
          liveWants: wants.length,
          liveSupply: listings.filter((l) => l.kind !== 'want').length,
          byCategory,
          wantBudgetTotal: budget,
          needsFulfilled: fulfilled ? fulfilled.n : 0,
          honest: true
        });
      }

      if (request.method === 'POST' && path === '/api/swap/have') {
        const body = await readJson(request);
        const items = Array.isArray(body.items) ? body.items : String(body.text || '').split(/\n|,/);
        const queries = items.map((s) => clip(s, 80)).filter(Boolean).slice(0, 20);
        const listings = await allListings(env);
        const wants = listings.filter((l) => l.kind === 'want');
        const results = queries.map((query) => {
          const probe = { title: query, summary: query, acceptsInTrade: '', category: '' };
          const matches = wants.map((want) => ({
            listing: want,
            score: scoreMatch(probe, want)
          })).filter((m) => m.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);
          return {
            query,
            matches: matches.map((m) => m.listing),
            peopleWanting: matches.length
          };
        });
        return json(request, env, { results, honest: true });
      }

      if (request.method === 'GET' && path === '/api/swap/listings') {
        const member = await memberFromRequest(env, request);
        const listings = await allListings(env);
        const kind = url.searchParams.get('kind');
        const q = (url.searchParams.get('q') || '').toLowerCase();
        let rows = listings;
        if (kind && KINDS.includes(kind)) rows = rows.filter((l) => l.kind === kind);
        if (q) rows = rows.filter((l) => `${l.title} ${l.summary} ${l.category} ${l.handle} ${l.location || ''}`.toLowerCase().includes(q));
        const members = await env.DB.prepare('SELECT handle FROM members').all();
        return json(request, env, {
          listings: rows,
          members: (members.results || []).map((m) => ({ handle: m.handle })),
          mixedFeed: true,
          signedIn: !!member
        });
      }

      const listingMatch = path.match(/^\/api\/swap\/listings\/([^/]+)$/);
      if (request.method === 'GET' && listingMatch) {
        const row = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(listingMatch[1]).first();
        if (!row || row.example) return json(request, env, { error: 'not found' }, 404);
        const listing = listingFromRow(row, await photosFor(env, row.id));
        const listings = await allListings(env);
        const matches = listing.kind === 'want' ? matchSupplyToWant(listing, listings) : matchWantsToSupply(listing, listings);
        const offers = listing.kind === 'want'
          ? (await env.DB.prepare('SELECT * FROM want_offers WHERE want_id = ? ORDER BY created_at DESC').bind(listing.id).all()).results || []
          : [];
        const linked = listing.linkedWantId
          ? listingFromRow(await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(listing.linkedWantId).first() || {}, [])
          : null;
        const supply = listing.kind === 'want'
          ? (await env.DB.prepare('SELECT * FROM listings WHERE linked_want_id = ? AND example = 0').bind(listing.id).all()).results || []
          : [];
        return json(request, env, {
          listing,
          matches: await Promise.all(matches.map(async (m) => listingFromRow(
            await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(m.listing.id).first(),
            await photosFor(env, m.listing.id)
          ))),
          offers,
          linkedWant: linked && linked.id ? { id: linked.id, title: linked.title, handle: linked.handle } : null,
          supplyForWant: supply.map((s) => listingFromRow(s, []))
        });
      }

      if (request.method === 'POST' && path === '/api/swap/listings') {
        const body = await readJson(request);
        const kind = KINDS.includes(body.kind) ? body.kind : 'have';
        const got = (membershipModel(env) === 'trade' && kind === 'want')
          ? await requireMember(env, request)
          : await requirePaid(env, request);
        if (got.error) return got.error;
        const listing = {
          id: 'lst-' + crypto.randomUUID(),
          kind,
          category: CATEGORIES.includes(body.category) ? body.category : CATEGORIES[0],
          title: clip(body.title, 120),
          summary: clip(body.summary, 800),
          conditionOrScope: clip(body.conditionOrScope, 400),
          estimatedValue: body.estimatedValue === '' || body.estimatedValue == null ? 0 : (Number(body.estimatedValue) || 0),
          acceptsInTrade: clip(body.acceptsInTrade, 240),
          openToOffers: !!body.openToOffers,
          bulky: !!body.bulky,
          fulfillment: body.bulky ? 'local' : clip(body.fulfillment || 'either', 16),
          tradeModes: Array.isArray(body.tradeModes) && body.tradeModes.length ? body.tradeModes.slice(0, 4) : ['barter'],
          itemOrService: body.category === 'Local Services & Skills' ? 'service' : (body.itemOrService === 'service' ? 'service' : 'item'),
          location: clip(body.location, 80),
          handle: got.member.handle,
          ownershipPhoto: !!body.ownershipPhoto,
          linkedWantId: body.linkedWantId ? clip(body.linkedWantId, 80) : null
        };
        if (!listing.title) return json(request, env, { error: 'title required' }, 400);
        if ([listing.title, listing.summary, listing.conditionOrScope, listing.acceptsInTrade, listing.location].some(containsPii)) {
          return json(request, env, { error: 'listings cannot include email, phone, or street address' }, 400);
        }
        if (listing.kind === 'have' && !listing.ownershipPhoto) return json(request, env, { error: 'HAVE listings need a timestamped ownership photo' }, 400);
        if (listing.kind !== 'sale') listing.estimatedValue = Number(listing.estimatedValue) || 0;
        if (listing.kind === 'sale' && !(listing.estimatedValue > 0)) return json(request, env, { error: 'For Sale listings need a price the member sets' }, 400);
        if (listing.kind !== 'sale' && !listing.acceptsInTrade) return json(request, env, { error: 'Say what you would trade in return' }, 400);
        if (listing.linkedWantId) {
          const want = await env.DB.prepare("SELECT id, kind FROM listings WHERE id = ?").bind(listing.linkedWantId).first();
          if (!want || want.kind !== 'want') return json(request, env, { error: 'linked want not found' }, 400);
        }
        await env.DB.prepare(
          `INSERT INTO listings (id, kind, category, title, summary, condition_or_scope, estimated_value, accepts_in_trade, open_to_offers, bulky, fulfillment, trade_modes, item_or_service, location, handle, ownership_photo, example, linked_want_id, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
        ).bind(
          listing.id, listing.kind, listing.category, listing.title, listing.summary, listing.conditionOrScope,
          listing.estimatedValue, listing.acceptsInTrade, listing.openToOffers ? 1 : 0, listing.bulky ? 1 : 0,
          listing.fulfillment, JSON.stringify(listing.tradeModes), listing.itemOrService, listing.location,
          listing.handle, listing.ownershipPhoto ? 1 : 0, listing.linkedWantId, new Date().toISOString()
        ).run();
        if (body.photo && body.photo.data && body.photo.type) {
          const raw = Uint8Array.from(atob(body.photo.data), (c) => c.charCodeAt(0));
          if (raw.byteLength > PHOTO_MAX) return json(request, env, { error: 'photo too large' }, 400);
          if (!/^image\/(jpeg|png|webp)$/.test(body.photo.type)) return json(request, env, { error: 'photo must be jpeg, png, or webp' }, 400);
          const pid = crypto.randomUUID();
          await env.DB.prepare(
            'INSERT INTO listing_photos (id, listing_id, content_type, bytes, photo_b64, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).bind(pid, listing.id, body.photo.type, raw, body.photo.data, new Date().toISOString()).run();
        }
        const listings = await allListings(env);
        const created = listings.find((l) => l.id === listing.id);
        const matchingWants = created && created.kind !== 'want' ? matchWantsToSupply(created, listings) : [];
        return json(request, env, { listing: created, matchingWants: matchingWants.map((m) => ({ id: m.listing.id, title: m.listing.title, handle: m.listing.handle })) });
      }

      const photoMatch = path.match(/^\/api\/swap\/photos\/([^/]+)$/);
      if (request.method === 'GET' && photoMatch) {
        const member = await memberFromRequest(env, request);
        if (!member) return json(request, env, { error: 'sign in required' }, 401);
        const row = await env.DB.prepare('SELECT content_type, bytes, photo_b64 FROM listing_photos WHERE id = ?').bind(photoMatch[1]).first();
        if (!row) return json(request, env, { error: 'not found' }, 404);
        const payload = row.photo_b64
          ? Uint8Array.from(atob(row.photo_b64), (c) => c.charCodeAt(0))
          : row.bytes;
        return new Response(payload, {
          headers: { 'content-type': row.content_type, 'cache-control': 'private, max-age=300', ...corsHeaders(request, env) }
        });
      }

      const offerMatch = path.match(/^\/api\/swap\/wants\/([^/]+)\/offer$/);
      if (request.method === 'POST' && offerMatch) {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const want = await env.DB.prepare("SELECT * FROM listings WHERE id = ? AND kind = 'want'").bind(offerMatch[1]).first();
        if (!want) return json(request, env, { error: 'want not found' }, 404);
        const body = await readJson(request);
        const id = crypto.randomUUID();
        await env.DB.prepare(
          'INSERT INTO want_offers (id, want_id, from_handle, listing_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).bind(id, want.id, got.member.handle, clip(body.listingId, 80) || null, clip(body.note, 280), new Date().toISOString()).run();
        return json(request, env, { ok: true, id, wantId: want.id });
      }

      if (request.method === 'GET' && path === '/api/swap/matches') {
        const listings = await allListings(env);
        const listingId = url.searchParams.get('listingId');
        if (listingId) {
          const listing = listings.find((l) => l.id === listingId);
          if (!listing) return json(request, env, { error: 'not found' }, 404);
          const matches = listing.kind === 'want' ? matchSupplyToWant(listing, listings) : matchWantsToSupply(listing, listings);
          return json(request, env, { matches });
        }
        const member = await memberFromRequest(env, request);
        if (!member) return json(request, env, { matches: [] });
        const mine = listings.filter((l) => l.handle === member.handle && l.kind !== 'want');
        const matches = [];
        for (const supply of mine) {
          for (const m of matchWantsToSupply(supply, listings)) matches.push({ supplyId: supply.id, want: m.listing, score: m.score });
        }
        return json(request, env, { matches: matches.slice(0, 20) });
      }

      if (request.method === 'GET' && path === '/api/swap/members') {
        const handle = handleOf(url.searchParams.get('handle'));
        const member = await env.DB.prepare('SELECT handle FROM members WHERE handle = ?').bind(handle).first();
        const listings = (await allListings(env)).filter((l) => l.handle === handle);
        const reviews = await env.DB.prepare("SELECT * FROM reviews WHERE to_handle = ? AND status = 'approved' ORDER BY created_at DESC").bind(handle).all();
        return json(request, env, {
          member: member || { handle },
          listings,
          reviews: (reviews.results || []).map((r) => ({
            id: r.id, from: r.from_handle, to: r.to_handle, role: r.role, stars: r.stars, text: r.text, status: r.status
          }))
        });
      }

      if (request.method === 'GET' && path === '/api/swap/deals') {
        const got = await requireMember(env, request);
        if (got.error) return got.error;
        const rows = await env.DB.prepare('SELECT * FROM deals ORDER BY created_at DESC LIMIT 100').all();
        const deals = (rows.results || []).filter((d) => JSON.parse(d.participants || '[]').includes(got.member.handle) || got.member.is_admin)
          .map((d) => ({
            id: d.id, listingId: d.listing_id, title: d.title, mode: d.mode, state: d.state,
            participants: JSON.parse(d.participants || '[]'), roles: JSON.parse(d.roles || '{}')
          }));
        const trades = await env.DB.prepare('SELECT * FROM trades WHERE actor_handle = ? OR owner_handle = ?').bind(got.member.handle, got.member.handle).all();
        return json(request, env, {
          deals,
          trades: (trades.results || []).map((t) => ({
            id: t.id, listingId: t.listing_id, actorHandle: t.actor_handle, ownerHandle: t.owner_handle, state: t.state
          }))
        });
      }

      if (request.method === 'POST' && path === '/api/swap/trades') {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const body = await readJson(request);
        const listing = await env.DB.prepare('SELECT * FROM listings WHERE id = ?').bind(clip(body.listingId, 80)).first();
        if (!listing) return json(request, env, { error: 'listing not found' }, 404);
        if (listing.handle === got.member.handle) return json(request, env, { error: 'cannot trade your own listing' }, 400);
        let trade = await env.DB.prepare('SELECT * FROM trades WHERE listing_id = ? AND (actor_handle = ? OR owner_handle = ?)').bind(listing.id, got.member.handle, got.member.handle).first();
        if (!trade) {
          const id = 'tr-' + crypto.randomUUID();
          await env.DB.prepare(
            'INSERT INTO trades (id, listing_id, actor_handle, owner_handle, state, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).bind(id, listing.id, got.member.handle, listing.handle, 'listed', new Date().toISOString()).run();
          trade = await env.DB.prepare('SELECT * FROM trades WHERE id = ?').bind(id).first();
        }
        const action = clip(body.action, 24);
        const map = {
          listed: { offer: 'offer' },
          offer: { negotiate: 'negotiation', accept: 'locked' },
          negotiation: { accept: 'locked', offer: 'offer' },
          locked: { ship: 'fulfilling', pickup: 'fulfilling' },
          fulfilling: { deliver: 'delivered', dispute: 'disputed' },
          delivered: { confirm: 'completed', dispute: 'disputed' },
          disputed: { resolve: 'completed' }
        };
        const next = (map[trade.state] && map[trade.state][action]) || trade.state;
        await env.DB.prepare('UPDATE trades SET state = ?, updated_at = ? WHERE id = ?').bind(next, new Date().toISOString(), trade.id).run();
        let deal = await env.DB.prepare('SELECT * FROM deals WHERE listing_id = ?').bind(listing.id).first();
        if (next === 'completed') {
          const mode = listing.kind === 'sale' ? 'sale' : 'barter';
          const roles = {};
          if (mode === 'sale') {
            roles[listing.handle] = 'seller';
            roles[trade.actor_handle] = 'buyer';
          } else {
            roles[listing.handle] = 'barter';
            roles[trade.actor_handle] = 'barter';
          }
          if (!deal) {
            const dealId = 'deal-' + crypto.randomUUID();
            await env.DB.prepare(
              'INSERT INTO deals (id, listing_id, title, mode, state, participants, roles, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(dealId, listing.id, listing.title, mode, 'awaiting_reviews', JSON.stringify([listing.handle, trade.actor_handle]), JSON.stringify(roles), new Date().toISOString()).run();
            deal = await env.DB.prepare('SELECT * FROM deals WHERE id = ?').bind(dealId).first();
          } else {
            await env.DB.prepare("UPDATE deals SET state = 'awaiting_reviews' WHERE id = ?").bind(deal.id).run();
          }
        }
        return json(request, env, { trade: { ...trade, state: next }, deal: deal ? { id: deal.id, state: next === 'completed' ? 'awaiting_reviews' : deal.state, listingId: listing.id } : null });
      }

      if (request.method === 'GET' && path === '/api/swap/reviews') {
        const member = await memberFromRequest(env, request);
        const mine = url.searchParams.get('mine') === '1';
        if (mine) {
          const got = await requireMember(env, request);
          if (got.error) return got.error;
          const rows = await env.DB.prepare('SELECT * FROM reviews WHERE from_handle = ? OR to_handle = ?').bind(got.member.handle, got.member.handle).all();
          return json(request, env, {
            reviews: (rows.results || []).map((r) => ({
              id: r.id, dealId: r.deal_id, from: r.from_handle, to: r.to_handle, role: r.role,
              stars: r.stars, text: r.text, status: r.status, adminNote: r.admin_note
            }))
          });
        }
        const rows = await env.DB.prepare("SELECT id, deal_id, from_handle, to_handle, role, stars, text, status FROM reviews WHERE status = 'approved'").all();
        return json(request, env, {
          reviews: (rows.results || []).map((r) => ({
            id: r.id, dealId: r.deal_id, from: r.from_handle, to: r.to_handle, role: r.role, stars: r.stars, text: r.text, status: r.status
          })),
          signedIn: !!member
        });
      }

      if (request.method === 'POST' && path === '/api/swap/reviews') {
        const got = await requireMember(env, request);
        if (got.error) return got.error;
        const body = await readJson(request);
        const deal = await env.DB.prepare('SELECT * FROM deals WHERE id = ?').bind(clip(body.dealId, 80)).first();
        if (!deal) return json(request, env, { error: 'deal not found' }, 404);
        const parts = JSON.parse(deal.participants || '[]');
        if (!parts.includes(got.member.handle)) return json(request, env, { error: 'not a participant' }, 403);
        const to = parts.find((h) => h !== got.member.handle);
        const stars = Math.round(Number(body.stars) || 0);
        const text = clip(body.text, 800);
        const role = ['seller', 'buyer', 'barter'].includes(body.role) ? body.role : 'barter';
        if (stars < 1 || stars > 5 || text.length < 8) return json(request, env, { error: 'star rating and written review required' }, 400);
        if (containsPii(text)) return json(request, env, { error: 'reviews cannot include email, phone, or street address' }, 400);
        const existing = await env.DB.prepare('SELECT id FROM reviews WHERE deal_id = ? AND from_handle = ?').bind(deal.id, got.member.handle).first();
        if (existing) return json(request, env, { error: 'review already submitted' }, 409);
        const id = 'rv-' + crypto.randomUUID();
        await env.DB.prepare(
          'INSERT INTO reviews (id, deal_id, from_handle, to_handle, role, stars, text, status, admin_note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(id, deal.id, got.member.handle, to, role, stars, text, 'pending', '', new Date().toISOString()).run();
        const both = await env.DB.prepare('SELECT from_handle FROM reviews WHERE deal_id = ?').bind(deal.id).all();
        const reviewed = new Set((both.results || []).map((r) => r.from_handle));
        if (parts.every((h) => reviewed.has(h))) {
          await env.DB.prepare("UPDATE deals SET state = 'closed' WHERE id = ?").bind(deal.id).run();
        }
        return json(request, env, { ok: true, id, status: 'pending' });
      }

      if (request.method === 'GET' && path === '/api/swap/blog') {
        const rows = await env.DB.prepare('SELECT * FROM blog_posts ORDER BY created_at DESC LIMIT 50').all();
        return json(request, env, { posts: (rows.results || []).map((p) => ({ id: p.id, handle: p.handle, title: p.title, body: p.body, at: p.created_at })) });
      }

      if (request.method === 'POST' && path === '/api/swap/blog') {
        const got = await requireMember(env, request);
        if (got.error) return got.error;
        const body = await readJson(request);
        const title = clip(body.title, 120);
        const text = clip(body.body, 2000);
        if (!title || !text) return json(request, env, { error: 'title and post required' }, 400);
        if (containsPii(title) || containsPii(text)) return json(request, env, { error: 'posts cannot include email, phone, or street address' }, 400);
        const id = crypto.randomUUID();
        await env.DB.prepare('INSERT INTO blog_posts (id, handle, title, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, got.member.handle, title, text, new Date().toISOString()).run();
        return json(request, env, { post: { id, handle: got.member.handle, title, body: text } });
      }

      if (path === '/api/swap/chat/ws') {
        const got = await requireMember(env, request);
        if (got.error) return got.error;
        return (await chatStub(env)).fetch(request);
      }

      if (request.method === 'GET' && path === '/api/swap/chat') {
        const stub = await chatStub(env);
        const hist = await stub.fetch(new Request('https://chat/history'));
        const data = await hist.json();
        if (!(data.messages || []).length) {
          const rows = await env.DB.prepare('SELECT id, handle, text, created_at AS at FROM chat_messages ORDER BY created_at ASC LIMIT 200').all();
          return json(request, env, { messages: rows.results || [] });
        }
        return json(request, env, data);
      }

      if (request.method === 'POST' && path === '/api/swap/chat') {
        const got = await requireMember(env, request);
        if (got.error) return got.error;
        if (!(await rateLimit(env, request, 'chat', 20, 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const body = await readJson(request);
        const text = clip(body.text, 280);
        if (!text) return json(request, env, { error: 'message required' }, 400);
        if (containsPii(text)) return json(request, env, { error: 'chat cannot include email, phone, or street address' }, 400);
        const stub = await chatStub(env);
        const published = await stub.fetch(new Request('https://chat/publish', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ handle: got.member.handle, text })
        }));
        const data = await published.json();
        await env.DB.prepare('INSERT INTO chat_messages (id, handle, text, created_at) VALUES (?, ?, ?, ?)').bind(data.message.id, data.message.handle, data.message.text, data.message.at).run();
        return json(request, env, data);
      }

      if (request.method === 'POST' && path === '/api/swap/keys') {
        const got = await requireMember(env, request);
        if (got.error) return got.error;
        const body = await readJson(request);
        if (!body.publicJwk || body.privateJwk) return json(request, env, { error: 'public key only' }, 400);
        await env.DB.prepare('INSERT OR REPLACE INTO public_keys (handle, public_jwk, updated_at) VALUES (?, ?, ?)').bind(got.member.handle, JSON.stringify(body.publicJwk), new Date().toISOString()).run();
        return json(request, env, { ok: true });
      }

      if (request.method === 'GET' && path === '/api/swap/keys') {
        const handle = handleOf(url.searchParams.get('handle'));
        const row = await env.DB.prepare('SELECT public_jwk FROM public_keys WHERE handle = ?').bind(handle).first();
        if (!row) return json(request, env, { error: 'no public key yet' }, 404);
        return json(request, env, { handle, publicJwk: JSON.parse(row.public_jwk) });
      }

      if (request.method === 'GET' && path === '/api/swap/messages') {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const peer = handleOf(url.searchParams.get('with'));
        const rows = await env.DB.prepare(
          'SELECT * FROM messages WHERE (from_handle = ? AND to_handle = ?) OR (from_handle = ? AND to_handle = ?) ORDER BY created_at ASC LIMIT 200'
        ).bind(got.member.handle, peer, peer, got.member.handle).all();
        return json(request, env, {
          messages: (rows.results || []).map((m) => ({
            id: m.id, from: m.from_handle, to: m.to_handle, listingId: m.listing_id,
            envelope: { alg: m.alg, iv: m.iv, ciphertext: m.ciphertext },
            senderPub: m.sender_pub ? JSON.parse(m.sender_pub) : null,
            at: m.created_at
          })),
          ciphertextOnly: true
        });
      }

      if (request.method === 'POST' && path === '/api/swap/messages') {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const body = await readJson(request);
        if (body.plaintext || (body.envelope && body.envelope.plaintext)) return json(request, env, { error: 'plaintext rejected' }, 400);
        const envelope = body.envelope || {};
        if (!envelope.ciphertext || !envelope.iv) return json(request, env, { error: 'ciphertext required' }, 400);
        const to = handleOf(body.to);
        if (!to) return json(request, env, { error: 'recipient required' }, 400);
        const id = crypto.randomUUID();
        await env.DB.prepare(
          'INSERT INTO messages (id, from_handle, to_handle, listing_id, alg, iv, ciphertext, sender_pub, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(id, got.member.handle, to, clip(body.listingId, 80) || null, clip(envelope.alg, 40), clip(envelope.iv, 80), clip(envelope.ciphertext, 8000), body.senderPub ? JSON.stringify(body.senderPub) : null, new Date().toISOString()).run();
        return json(request, env, { stored: true, id, ciphertextOnly: true });
      }

      if (path === '/api/swap/negotiate/inbox/ws') {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        return env.INBOX.getByName(got.member.handle).fetch(request);
      }

      if (request.method === 'GET' && path === '/api/swap/negotiate/notices') {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const rows = await env.DB.prepare(
          'SELECT id, room_id, listing_id, kind, from_handle, created_at, seen FROM negotiate_notices WHERE handle = ? ORDER BY created_at DESC LIMIT 40'
        ).bind(got.member.handle).all();
        return json(request, env, {
          notices: (rows.results || []).map((n) => ({
            id: n.id, roomId: n.room_id, listingId: n.listing_id, kind: n.kind,
            from: n.from_handle, at: n.created_at, seen: !!n.seen
          }))
        });
      }

      if (request.method === 'POST' && path === '/api/swap/negotiate/notices/seen') {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const body = await readJson(request);
        if (body.roomId) {
          await env.DB.prepare('UPDATE negotiate_notices SET seen = 1 WHERE handle = ? AND room_id = ?').bind(got.member.handle, clip(body.roomId, 80)).run();
        } else {
          await env.DB.prepare('UPDATE negotiate_notices SET seen = 1 WHERE handle = ?').bind(got.member.handle).run();
        }
        return json(request, env, { ok: true });
      }

      if (request.method === 'GET' && path === '/api/swap/negotiate/rooms') {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const listingId = clip(url.searchParams.get('listingId'), 80);
        const rows = listingId
          ? await env.DB.prepare(
            'SELECT * FROM negotiate_rooms WHERE listing_id = ? AND (party_a = ? OR party_b = ?) ORDER BY updated_at DESC'
          ).bind(listingId, got.member.handle, got.member.handle).all()
          : await env.DB.prepare(
            'SELECT * FROM negotiate_rooms WHERE party_a = ? OR party_b = ? ORDER BY updated_at DESC LIMIT 40'
          ).bind(got.member.handle, got.member.handle).all();
        return json(request, env, { rooms: (rows.results || []).map(roomPublic) });
      }

      if (request.method === 'POST' && path === '/api/swap/negotiate/rooms') {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const body = await readJson(request);
        let listingId = clip(body.listingId, 80);
        let tradeId = clip(body.tradeId, 80) || null;
        let dealId = clip(body.dealId, 80) || null;
        let peer = handleOf(body.peer);
        if (dealId) {
          const deal = await env.DB.prepare('SELECT * FROM deals WHERE id = ?').bind(dealId).first();
          if (!deal) return json(request, env, { error: 'deal not found' }, 404);
          const parts = JSON.parse(deal.participants || '[]');
          if (!parts.includes(got.member.handle)) return json(request, env, { error: 'not a participant' }, 403);
          listingId = listingId || deal.listing_id;
          peer = peer || parts.find((h) => h !== got.member.handle);
        }
        if (tradeId) {
          const trade = await env.DB.prepare('SELECT * FROM trades WHERE id = ?').bind(tradeId).first();
          if (!trade) return json(request, env, { error: 'trade not found' }, 404);
          if (trade.actor_handle !== got.member.handle && trade.owner_handle !== got.member.handle) {
            return json(request, env, { error: 'not a participant' }, 403);
          }
          listingId = listingId || trade.listing_id;
          peer = peer || (trade.actor_handle === got.member.handle ? trade.owner_handle : trade.actor_handle);
        }
        const listing = await listingById(env, listingId);
        if (!listing) return json(request, env, { error: 'listing not found' }, 404);
        if (!peer) peer = listing.handle === got.member.handle ? '' : listing.handle;
        if (!(await canOpenRoom(env, listing, got.member.handle, peer))) {
          return json(request, env, { error: 'cannot open a room with that member' }, 403);
        }
        const [partyA, partyB] = pairHandles(got.member.handle, peer);
        let room = await env.DB.prepare(
          'SELECT * FROM negotiate_rooms WHERE listing_id = ? AND party_a = ? AND party_b = ?'
        ).bind(listing.id, partyA, partyB).first();
        const now = new Date().toISOString();
        let created = false;
        if (!room) {
          const id = 'nr-' + crypto.randomUUID();
          const trade = tradeId ? { id: tradeId } : await env.DB.prepare(
            'SELECT id FROM trades WHERE listing_id = ? AND ((actor_handle = ? AND owner_handle = ?) OR (actor_handle = ? AND owner_handle = ?))'
          ).bind(listing.id, got.member.handle, peer, peer, got.member.handle).first();
          await env.DB.prepare(
            'INSERT INTO negotiate_rooms (id, listing_id, trade_id, deal_id, party_a, party_b, created_by, state, proposal_from, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(id, listing.id, trade ? trade.id : null, dealId, partyA, partyB, got.member.handle, 'open', null, now, now).run();
          room = await env.DB.prepare('SELECT * FROM negotiate_rooms WHERE id = ?').bind(id).first();
          created = true;
          await notifyMember(env, peer, { roomId: room.id, listingId: listing.id, kind: 'opened', from: got.member.handle });
        }
        return json(request, env, {
          room: roomPublic(room),
          listing: { id: listing.id, title: listing.title, kind: listing.kind, handle: listing.handle },
          created
        });
      }

      const roomMatch = path.match(/^\/api\/swap\/negotiate\/rooms\/([^/]+)$/);
      if (request.method === 'GET' && roomMatch) {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const room = await env.DB.prepare('SELECT * FROM negotiate_rooms WHERE id = ?').bind(roomMatch[1]).first();
        if (!room) return json(request, env, { error: 'not found' }, 404);
        if (!isRoomParty(room, got.member.handle)) return json(request, env, { error: 'not a participant' }, 403);
        const listing = await listingById(env, room.listing_id);
        const rows = await env.DB.prepare(
          'SELECT * FROM negotiate_messages WHERE room_id = ? ORDER BY created_at ASC LIMIT 200'
        ).bind(room.id).all();
        await env.DB.prepare(
          'INSERT OR REPLACE INTO negotiate_reads (room_id, handle, last_read_at) VALUES (?, ?, ?)'
        ).bind(room.id, got.member.handle, new Date().toISOString()).run();
        await env.DB.prepare('UPDATE negotiate_notices SET seen = 1 WHERE handle = ? AND room_id = ?').bind(got.member.handle, room.id).run();
        return json(request, env, {
          room: roomPublic(room),
          listing: listing ? { id: listing.id, title: listing.title, kind: listing.kind, handle: listing.handle, estimatedValue: listing.estimated_value, acceptsInTrade: listing.accepts_in_trade } : null,
          messages: (rows.results || []).map((m) => ({
            id: m.id, from: m.from_handle, kind: m.kind,
            envelope: { alg: m.alg, iv: m.iv, ciphertext: m.ciphertext },
            senderPub: m.sender_pub ? JSON.parse(m.sender_pub) : null,
            at: m.created_at
          })),
          ciphertextOnly: true
        });
      }

      const roomWsMatch = path.match(/^\/api\/swap\/negotiate\/rooms\/([^/]+)\/ws$/);
      if (roomWsMatch) {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        const room = await env.DB.prepare('SELECT * FROM negotiate_rooms WHERE id = ?').bind(roomWsMatch[1]).first();
        if (!room) return json(request, env, { error: 'not found' }, 404);
        if (!isRoomParty(room, got.member.handle)) return json(request, env, { error: 'not a participant' }, 403);
        return env.NEGOTIATE.getByName(room.id).fetch(request);
      }

      const roomMsgMatch = path.match(/^\/api\/swap\/negotiate\/rooms\/([^/]+)\/messages$/);
      if (request.method === 'POST' && roomMsgMatch) {
        const got = await requirePaid(env, request);
        if (got.error) return got.error;
        if (!(await rateLimit(env, request, 'negotiate', 40, 60_000))) return json(request, env, { error: 'rate limited' }, 429);
        const room = await env.DB.prepare('SELECT * FROM negotiate_rooms WHERE id = ?').bind(roomMsgMatch[1]).first();
        if (!room) return json(request, env, { error: 'not found' }, 404);
        if (!isRoomParty(room, got.member.handle)) return json(request, env, { error: 'not a participant' }, 403);
        const body = await readJson(request);
        if (body.plaintext || body.text || body.terms || (body.envelope && body.envelope.plaintext)) {
          return json(request, env, { error: 'plaintext rejected' }, 400);
        }
        const envelope = body.envelope || {};
        if (!envelope.ciphertext || !envelope.iv) return json(request, env, { error: 'ciphertext required' }, 400);
        const kind = ['chat', 'proposal', 'counter', 'accept'].includes(body.kind) ? body.kind : 'chat';
        if (kind === 'accept') {
          if (room.state === 'agreed') return json(request, env, { error: 'already agreed' }, 409);
          if (!room.proposal_from || room.proposal_from === got.member.handle) {
            return json(request, env, { error: 'accept the other member\'s proposal' }, 400);
          }
        }
        if ((kind === 'proposal' || kind === 'counter') && room.state === 'agreed') {
          return json(request, env, { error: 'agreement already reached' }, 409);
        }
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        await env.DB.prepare(
          'INSERT INTO negotiate_messages (id, room_id, from_handle, kind, alg, iv, ciphertext, sender_pub, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(
          id, room.id, got.member.handle, kind, clip(envelope.alg, 40), clip(envelope.iv, 80),
          clip(envelope.ciphertext, 8000), body.senderPub ? JSON.stringify(body.senderPub) : null, now
        ).run();
        let nextState = room.state;
        let proposalFrom = room.proposal_from;
        if (kind === 'proposal' || kind === 'counter') {
          nextState = 'proposed';
          proposalFrom = got.member.handle;
        }
        let trade = null;
        if (kind === 'accept') {
          nextState = 'agreed';
          trade = await carryAgreementIntoTrade(env, room);
        }
        await env.DB.prepare(
          'UPDATE negotiate_rooms SET state = ?, proposal_from = ?, updated_at = ? WHERE id = ?'
        ).bind(nextState, proposalFrom, now, room.id).run();
        const message = {
          id, from: got.member.handle, kind,
          envelope: { alg: clip(envelope.alg, 40), iv: clip(envelope.iv, 80), ciphertext: clip(envelope.ciphertext, 8000) },
          senderPub: body.senderPub || null,
          at: now
        };
        const updated = await env.DB.prepare('SELECT * FROM negotiate_rooms WHERE id = ?').bind(room.id).first();
        await publishRoom(env, room.id, { type: 'message', room: roomPublic(updated), message, trade: trade ? { id: trade.id, state: trade.state } : null });
        const peer = otherParty(room, got.member.handle);
        await notifyMember(env, peer, {
          roomId: room.id,
          listingId: room.listing_id,
          kind: kind === 'chat' ? 'message' : kind,
          from: got.member.handle
        });
        return json(request, env, { stored: true, ciphertextOnly: true, message, room: roomPublic(updated), trade: trade ? { id: trade.id, state: trade.state, listingId: trade.listing_id } : null });
      }

      if (request.method === 'GET' && path === '/api/swap/founding') {
        const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE founding = 1').first();
        return json(request, env, { count: row ? row.n : 0, cap: 50 });
      }

      if (path.startsWith('/api/swap/admin/')) {
        const got = await requireAdmin(env, request);
        if (got.error) return got.error;

        if (request.method === 'GET' && path === '/api/swap/admin/reviews') {
          const status = url.searchParams.get('status') || 'pending';
          const rows = status === 'all'
            ? await env.DB.prepare('SELECT * FROM reviews ORDER BY created_at DESC').all()
            : await env.DB.prepare('SELECT * FROM reviews WHERE status = ? ORDER BY created_at DESC').bind(status).all();
          return json(request, env, { reviews: rows.results || [] });
        }

        if (request.method === 'POST' && path === '/api/swap/admin/reviews') {
          const body = await readJson(request);
          const review = await env.DB.prepare('SELECT * FROM reviews WHERE id = ?').bind(clip(body.id, 80)).first();
          if (!review) return json(request, env, { error: 'not found' }, 404);
          const action = clip(body.action, 16);
          const next = action === 'approve' ? 'approved' : action === 'hold' ? 'flagged' : action === 'reject' ? 'rejected' : '';
          if (!next) return json(request, env, { error: 'unknown action' }, 400);
          const note = clip(body.note, 400);
          if ((next === 'flagged' || next === 'rejected') && !note) return json(request, env, { error: 'moderation reason required' }, 400);
          await env.DB.prepare('UPDATE reviews SET status = ?, admin_note = ?, moderated_at = ? WHERE id = ?').bind(next, note, new Date().toISOString(), review.id).run();
          return json(request, env, { ok: true, status: next });
        }

        if (request.method === 'GET' && path === '/api/swap/admin/members') {
          const rows = await env.DB.prepare('SELECT id, email, handle, is_admin, paid_plan, paid_until, founding, complimentary, created_at FROM members ORDER BY created_at DESC').all();
          return json(request, env, { members: rows.results || [] });
        }

        if (request.method === 'POST' && path === '/api/swap/admin/members') {
          const body = await readJson(request);
          const handle = handleOf(body.handle);
          const member = await env.DB.prepare('SELECT * FROM members WHERE handle = ?').bind(handle).first();
          if (!member) return json(request, env, { error: 'member not found' }, 404);
          const plan = PLANS.includes(body.plan) ? body.plan : null;
          if (!plan) return json(request, env, { error: 'plan required' }, 400);
          if (plan === 'founding') {
            const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM members WHERE founding = 1').first();
            if ((count && count.n >= 50) && !member.founding) return json(request, env, { error: 'founding cap reached' }, 409);
          }
          let until = null;
          if (plan === 'monthly') until = new Date(Date.now() + 31 * 24 * 3600 * 1000).toISOString();
          if (plan === 'annual') until = new Date(Date.now() + 366 * 24 * 3600 * 1000).toISOString();
          if (plan === 'free_year') until = new Date(Date.now() + FREE_YEAR_DAYS * 24 * 3600 * 1000).toISOString();
          await env.DB.prepare(
            'UPDATE members SET paid_plan = ?, paid_until = ?, founding = ?, complimentary = ? WHERE id = ?'
          ).bind(plan, until, plan === 'founding' ? 1 : 0, plan === 'complimentary' ? 1 : 0, member.id).run();
          return json(request, env, { ok: true, handle, plan });
        }

        if (request.method === 'POST' && path === '/api/swap/admin/invites') {
          const body = await readJson(request);
          const code = clip(body.code, 64) || randomToken(9);
          await env.DB.prepare(
            'INSERT INTO invites (code, created_by, max_uses, uses, expires_at, note, created_at) VALUES (?, ?, ?, 0, ?, ?, ?)'
          ).bind(code, got.member.handle, Number(body.maxUses) || 1, body.expiresAt || null, clip(body.note, 120), new Date().toISOString()).run();
          return json(request, env, { code });
        }

        if (request.method === 'GET' && path === '/api/swap/admin/invites') {
          const rows = await env.DB.prepare('SELECT code, max_uses, uses, expires_at, note, created_at FROM invites ORDER BY created_at DESC').all();
          return json(request, env, { invites: rows.results || [] });
        }

        if (request.method === 'GET' && path === '/api/swap/admin/free-year') {
          const rows = await env.DB.prepare('SELECT id, member_id, handle, substack_email, source, claimed_at, expires_at FROM free_year_claims ORDER BY claimed_at DESC').all();
          return json(request, env, { claims: rows.results || [], open: freeYearOpen(env) });
        }

        if (request.method === 'POST' && path === '/api/swap/admin/recovery') {
          const body = await readJson(request);
          const handle = handleOf(body.handle);
          const member = await env.DB.prepare('SELECT * FROM members WHERE handle = ?').bind(handle).first();
          if (!member) return json(request, env, { error: 'member not found' }, 404);
          const code = randomToken(9);
          const pepper = sessionPepper(env, request);
          if (!pepper) return json(request, env, { error: 'server misconfigured' }, 503);
          const hash = await sha256Hex(code + pepper);
          await env.DB.prepare(
            'INSERT INTO recovery_codes (code_hash, member_id, expires_at, used, created_at) VALUES (?, ?, ?, 0, ?)'
          ).bind(hash, member.id, new Date(Date.now() + 24 * 3600 * 1000).toISOString(), new Date().toISOString()).run();
          return json(request, env, { handle, code, expiresInHours: 24 });
        }

        if (request.method === 'POST' && path === '/api/swap/admin/allowlist') {
          const body = await readJson(request);
          const email = clip(body.email, 120).toLowerCase();
          if (!EMAIL_RE.test(email)) return json(request, env, { error: 'valid email required' }, 400);
          await env.DB.prepare('INSERT OR REPLACE INTO allowlist (email, created_at) VALUES (?, ?)').bind(email, new Date().toISOString()).run();
          return json(request, env, { ok: true, email });
        }

        return json(request, env, { error: 'not found' }, 404);
      }

      if (request.method === 'POST' && path === '/api/swap/rates') {
        const body = await readJson(request);
        try {
          if (env.SHIPPO_API_KEY) {
            const parcel = body.parcel || {};
            const res = await fetch('https://api.goshippo.com/shipments/', {
              method: 'POST',
              headers: { Authorization: `ShippoToken ${env.SHIPPO_API_KEY}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                address_from: { zip: String(body.fromZip || ''), country: 'US' },
                address_to: { zip: String(body.toZip || ''), country: 'US' },
                parcels: [{
                  length: String(parcel.lengthIn || 1), width: String(parcel.widthIn || 1), height: String(parcel.heightIn || 1),
                  distance_unit: 'in', weight: String(parcel.weightLb || 1), mass_unit: 'lb'
                }],
                async: false
              })
            });
            if (res.ok) {
              const data = await res.json();
              return json(request, env, { source: 'live', provider: 'shippo', options: data.rates || [] });
            }
          }
        } catch (err) {
          console.error(JSON.stringify({ msg: 'live rates failed, using preview', err: String(err) }));
        }
        return json(request, env, previewRates(body));
      }

      if (request.method === 'POST' && path === '/api/swap/webhooks/tracking') {
        const body = await readJson(request);
        console.log(JSON.stringify({ msg: 'tracking webhook', event: body.event || body.tracking_status || 'unknown' }));
        return json(request, env, { received: true });
      }

      if (path.startsWith('/api/swap/escrow')) {
        return json(request, env, { error: 'Swap Shop does not operate escrow. Optional protection is arranged outside therubberduck.net.' }, 410);
      }

      return json(request, env, { error: 'not found' }, 404);
    } catch (err) {
      console.error(JSON.stringify({ msg: 'swap worker error', err: String(err) }));
      return json(request, env, { error: 'request failed' }, 400);
    }
  }
};
