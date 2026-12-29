// TRD Intelligence Worker for therubberduck.net
// Hardened first-party analytics, research/media intelligence, network ASN classification,
// and Cloudflare Zone GraphQL traffic forensics. Salted IP hashes only; zero visitor cookies.

import { renderLoginHtml, renderDashboardHtml } from './dashboard.js';
import { buildSearchIntent, parseFeed } from './search-intent.js';

const ALLOWED_ORIGINS = new Set([
  'https://therubberduck.net',
  'https://www.therubberduck.net',
]);

const MAX_BODY_BYTES = 16384;
const MAX_EVENTS_PER_BATCH = 25;
const MAX_EVENTS_PER_IP_HOUR = 200;
const MAX_GLOBAL_EVENTS_DAY = 80000;
const MAX_LOGIN_FAILS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const SESSION_TTL_SEC = 86400; // 24h
const RETENTION_DAYS = 90;
const COOKIE_NAME = 'trd_intel_sess';

const INTEL_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

function intelHeaders(contentType = 'text/html; charset=utf-8', extra = {}) {
  return {
    'Content-Type': contentType,
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    'Pragma': 'no-cache',
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
    'Content-Security-Policy': INTEL_CSP,
    ...extra,
  };
}

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: intelHeaders('application/json; charset=utf-8', extraHeaders),
  });
}

// --- Crypto helpers ---
const enc = new TextEncoder();

async function sha256Bytes(str) {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(String(str)));
  return new Uint8Array(buf);
}

function toHex(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

async function hashIp(ip, salt) {
  const bytes = await sha256Bytes(String(salt || 'fallback-salt') + ':' + String(ip || '0.0.0.0'));
  return toHex(bytes).slice(0, 32);
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function verifyPassword(inputPwd, expectedPwd) {
  if (!expectedPwd || typeof inputPwd !== 'string') return false;
  const [h1, h2] = await Promise.all([sha256Bytes(inputPwd), sha256Bytes(expectedPwd)]);
  return timingSafeEqualBytes(h1, h2);
}

async function hmacSignHex(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(String(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(message)));
  return toHex(new Uint8Array(sig));
}

async function createSessionToken(secret) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const rand = new Uint8Array(16);
  crypto.getRandomValues(rand);
  const nonce = toHex(rand);
  const payload = `${exp}.${nonce}`;
  const sig = await hmacSignHex(secret, payload);
  return `${payload}.${sig}`;
}

async function verifySessionToken(cookieHeader, secret) {
  if (!cookieHeader || !secret) return false;
  const parts = cookieHeader.split(';');
  let token = '';
  for (const p of parts) {
    const idx = p.indexOf('=');
    if (idx === -1) continue;
    const k = p.slice(0, idx).trim();
    if (k === COOKIE_NAME) {
      token = p.slice(idx + 1).trim();
      break;
    }
  }
  if (!token) return false;
  const segs = token.split('.');
  if (segs.length !== 3) return false;
  const [expStr, nonce, sig] = segs;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  if (!/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{64}$/.test(sig)) return false;
  const expectedSig = await hmacSignHex(secret, `${expStr}.${nonce}`);
  return timingSafeEqualBytes(enc.encode(sig), enc.encode(expectedSig));
}

// --- Edge Network Intelligence (ASN) Classifier ---
const MIL_ASNS = new Set([721, 749, 27064, 27065, 27066, 27067, 5082, 568, 668, 1254, 1500, 1785, 2407, 4229, 7170, 26391, 30776]);
const GOV_ASNS = new Set([120, 297, 369, 690, 1455, 2117, 2551, 3561, 4058, 5650, 6395, 7035, 10876, 11404, 13448, 14061, 16591, 19861, 21985, 22481, 22616, 23456, 32934]);
const VPN_DC_RE = /\b(amazon|aws|google cloud|google llc|microsoft|azure|digitalocean|hetzner|ovh|linode|akamai|vultr|oracle cloud|cloudflare|mullvad|nordvpn|proton|expressvpn|surfshark|private internet access|pia|m247|datacamp|choopa|leaseweb|contabo|scaleway|rackspace|softlayer|fastly|fly\.io|render|vercel|heroku|tor exit|vpn|hosting|datacenter|data center|colocation|server|vps|cloud)\b/i;
const MIL_RE = /\b(department of defense|dod network|disa|us army|us navy|us air force|marine corps|pentagon|military|defence|defense information systems|navy\.mil|army\.mil|af\.mil)\b/i;
const GOV_RE = /\b(government|federal|united states|u\.s\. house|u\.s\. senate|congress|department of |dept\. of |justice|homeland security|dhs|fbi|cia|nsa|treasury|state department|white house|executive office|parliament|ministry of|municipal|county of|city of|state of |commonwealth of|gov\.|gsa|nasa|noaa|nih|cdc|fda|sec\.gov|irs)\b/i;
const EDU_RE = /\b(university|college|institute of technology|school district|academy|polytechnic|internet2|geant|janet|eduroam|research network|academic|campus|seminary)\b/i;
const CORP_RE = /\b(apple inc|meta platforms|facebook|netflix|nvidia|intel corp|ibm|cisco|salesforce|adobe|goldman sachs|jpmorgan|morgan stanley|bank of america|citigroup|wells fargo|blackrock|bloomberg|reuters|associated press|new york times|washington post|fox news|cnn|turner|nbcuniversal|disney|warner|paramount|news corp|x corp|twitter|tesla|spacex|palantir|lockheed|raytheon|northrop|boeing|general dynamics|deloitte|pwc|kpmg|mckinsey|accenture)\b/i;
const ISP_RE = /\b(comcast|xfinity|charter|spectrum|at&t|verizon|t-mobile|cox communications|frontier|centurylink|lumen|windstream|mediacom|optimum|altice|starlink|spacex starlink|rogers|bell canada|telus|shaw|bt |virgin media|sky uk|vodafone|orange|telefonica|deutsche telekom|telstra|optus|ntt|kddi|softbank|telecom|broadband|cable|wireless|mobile|fiber|isp|residential)\b/i;

function classifyNetwork(asn, asOrg) {
  const org = String(asOrg || '').trim();
  const n = Number(asn || 0);
  if (!org && !n) return 'unknown';
  if (MIL_ASNS.has(n) || MIL_RE.test(org)) return 'mil';
  if (GOV_RE.test(org)) return 'gov';
  if (EDU_RE.test(org)) return 'edu';
  // Check ISP before VPN_DC for Starlink etc., but check VPN_DC before CORP
  if (ISP_RE.test(org) && !/cloud|hosting|vpn/i.test(org)) return 'isp';
  if (VPN_DC_RE.test(org)) return 'vpn_dc';
  if (CORP_RE.test(org)) return 'corp';
  if (GOV_ASNS.has(n)) return 'gov';
  return 'isp';
}

// --- User-Agent parser ---
function parseUA(uaRaw) {
  const ua = String(uaRaw || '');
  let device_type = 'desktop';
  if (/bot|crawl|spider|slurp|curl|wget|python|headless/i.test(ua)) device_type = 'bot';
  else if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) device_type = 'tablet';
  else if (/mobi|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) device_type = 'mobile';

  let browser = 'Other';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/brave/i.test(ua)) browser = 'Brave';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/crios|chrome/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua)) browser = 'Safari';

  let os = 'Other';
  if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  return { device_type, browser, os };
}

function classifyBot(uaRaw, host, path, status) {
  const ua = String(uaRaw || '');
  const p = String(path || '').toLowerCase();
  const h = String(host || '').toLowerCase();
  if (/gptbot|oai-searchbot|chatgpt-user|claudebot|claude-web|anthropic-ai|perplexitybot|google-extended|bytespider|ccbot|applebot-extended|meta-externalagent|cohere-ai|diffbot|amazonbot/i.test(ua)) {
    return 'ai_crawler';
  }
  if (/googlebot|bingbot|duckduckbot|yandexbot|baiduspider|applebot|petalbot|semrushbot|ahrefsbot|mj12bot|dotbot/i.test(ua)) {
    return 'search_bot';
  }
  if (/twitterbot|facebookexternalhit|facebot|linkedinbot|telegrambot|discordbot|whatsapp|slackbot|redditbot|pinterest/i.test(ua)) {
    return 'social_bot';
  }
  if (Number(status) === 404 || /(\.env|\.git|wp-login|wp-admin|xmlrpc|phpmyadmin|\.php|config\.json|passwd|cgi-bin)/i.test(p)) {
    return 'probe_404';
  }
  if ((h.startsWith('memes.') || h.startsWith('media.')) && p.endsWith('.pdf')) {
    return 'direct_pdf';
  }
  if (/curl|wget|python|scrapy|go-http-client|httpie|axios|node-fetch|libwww|java\/|headless|playwright|puppeteer|bot|crawl|spider/i.test(ua)) {
    return 'scraper';
  }
  return 'human_or_other';
}

function cleanStr(v, maxLen = 256) {
  if (v == null) return '';
  return String(v).trim().slice(0, maxLen);
}

function rangeToSinceMs(range) {
  const now = Date.now();
  if (range === '7d') return now - 7 * 86400 * 1000;
  if (range === '30d') return now - 30 * 86400 * 1000;
  if (range === '90d') return now - 90 * 86400 * 1000;
  return now - 86400 * 1000; // 24h default
}

function rangeToSinceHourIso(range) {
  const d = new Date(rangeToSinceMs(range));
  return d.toISOString().slice(0, 13) + ':00:00Z';
}

// --- Low-read ingestion rate counters ---
// Including the whole oldest overlapping hour makes the rolling 24-hour cap
// conservative. The database trigger also counts events written by trd-exit.
const COUNTER_HOUR_MS = 3600 * 1000;
const INGEST_COUNTER_TRIGGER = `CREATE TRIGGER IF NOT EXISTS trg_events_ingest_hourly_counts
AFTER INSERT ON events
BEGIN
  INSERT INTO ingest_hourly_counts (hour_bucket, event_count)
  VALUES (CAST(NEW.ts / 3600000 AS INTEGER), 1)
  ON CONFLICT(hour_bucket) DO UPDATE SET event_count = event_count + 1;
END`;

async function initializeIngestCounters(db, now) {
  const startBucket = Math.floor((now - 86400 * 1000) / COUNTER_HOUR_MS);
  // D1 batches are transactional, so backfill and trigger creation cannot miss
  // or double-count concurrent inserts. The state row makes repeated runs safe.
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS ingest_hourly_counts (hour_bucket INTEGER PRIMARY KEY, event_count INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS ingest_counter_state (id INTEGER PRIMARY KEY CHECK (id = 1), initialized_at INTEGER NOT NULL)'),
    db.prepare('INSERT INTO ingest_hourly_counts (hour_bucket, event_count) SELECT CAST(ts / 3600000 AS INTEGER), COUNT(*) FROM events WHERE ts >= ? AND NOT EXISTS (SELECT 1 FROM ingest_counter_state WHERE id = 1) GROUP BY CAST(ts / 3600000 AS INTEGER)').bind(startBucket * COUNTER_HOUR_MS),
    db.prepare('INSERT OR IGNORE INTO ingest_counter_state (id, initialized_at) VALUES (1, ?)').bind(now),
    db.prepare(INGEST_COUNTER_TRIGGER),
  ]);
}

async function readIngestLimitCounts(db, ipHash, now) {
  const firstBucket = Math.floor((now - 86400 * 1000) / COUNTER_HOUR_MS);
  return db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM (
        SELECT 1 FROM events
        WHERE ip_hash = ? AND ts >= ?
        LIMIT ?
      )) AS ip_count,
      (SELECT COALESCE(SUM(event_count), 0) FROM ingest_hourly_counts
        WHERE hour_bucket >= ?) AS day_count,
      EXISTS (SELECT 1 FROM ingest_counter_state WHERE id = 1) AS ready
  `).bind(ipHash, now - COUNTER_HOUR_MS, MAX_EVENTS_PER_IP_HOUR, firstBucket).first();
}

// --- Ingest handler: POST /api/intel ---
async function handleIngest(request, env) {
  const origin = request.headers.get('Origin') || '';
  if (!ALLOWED_ORIGINS.has(origin)) {
    return new Response('Forbidden origin', { status: 403 });
  }

  const contentLen = Number(request.headers.get('Content-Length') || 0);
  if (contentLen > MAX_BODY_BYTES) {
    return new Response('Payload too large', { status: 413 });
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return new Response('Bad body', { status: 400 });
  }
  if (!rawText || rawText.length > MAX_BODY_BYTES) {
    return new Response('Payload too large', { status: 413 });
  }

  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  const sid = cleanStr(payload.sid, 64);
  const vid = cleanStr(payload.vid, 64);
  const rawEvents = Array.isArray(payload.events) ? payload.events.slice(0, MAX_EVENTS_PER_BATCH) : [];
  if (!sid || !vid || !rawEvents.length) {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin } });
  }

  const clientIp = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
  const ipHash = await hashIp(clientIp, env.IP_SALT);
  const now = Date.now();

  // Free-tier D1 write-budget guards
  try {
    let counts;
    try {
      counts = await readIngestLimitCounts(env.DB, ipHash, now);
    } catch (err) {
      if (!/no such table: (main\.)?ingest_(hourly_counts|counter_state)/i.test(String(err && err.message || err))) {
        throw err;
      }
      counts = null;
    }
    if (!counts || !Number(counts.ready)) {
      await initializeIngestCounters(env.DB, now);
      counts = await readIngestLimitCounts(env.DB, ipHash, now);
    }
    if (
      counts &&
      (Number(counts.ip_count) >= MAX_EVENTS_PER_IP_HOUR ||
        Number(counts.day_count) >= MAX_GLOBAL_EVENTS_DAY)
    ) {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin } });
    }
  } catch {
    // Fail open without breaking site
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin } });
  }

  const cf = request.cf || {};
  const country = cleanStr(cf.country, 8);
  const region = cleanStr(cf.region, 64);
  const city = cleanStr(cf.city, 64);
  const timezone = cleanStr(cf.timezone, 64);
  const asn = Number.isFinite(Number(cf.asn)) ? Number(cf.asn) : null;
  const asOrg = cleanStr(cf.asOrganization, 128);
  const netCategory = classifyNetwork(asn, asOrg);
  const { device_type, browser, os } = parseUA(request.headers.get('User-Agent'));

  const landingPath = cleanStr(payload.landing || rawEvents[0]?.path || '/', 256);
  const referrer = cleanStr(payload.ref, 512);
  let referrerHost = '';
  if (referrer) {
    try {
      const u = new URL(referrer);
      if (u.hostname && !u.hostname.endsWith('therubberduck.net')) {
        referrerHost = u.hostname.slice(0, 128);
      }
    } catch {}
  }
  const utmSource = cleanStr(payload.utm_s, 64);
  const utmMedium = cleanStr(payload.utm_m, 64);
  const utmCampaign = cleanStr(payload.utm_c, 64);
  const isReturning = payload.ret ? 1 : 0;

  let pvDelta = 0;
  let maxScroll = 0;
  let addDurSec = 0;

  const stmts = [];
  for (const ev of rawEvents) {
    const evType = cleanStr(ev.t, 40);
    if (!evType) continue;
    const evTs = Number.isFinite(Number(ev.ts)) && Math.abs(now - Number(ev.ts)) < 86400000 ? Number(ev.ts) : now;
    const path = cleanStr(ev.p, 256);
    const room = cleanStr(ev.r, 40);
    const target = cleanStr(ev.k, 256);
    const query = cleanStr(ev.q, 200);
    const resultCount = ev.rc != null && Number.isFinite(Number(ev.rc)) ? Number(ev.rc) : null;
    let metaJson = null;
    if (ev.m && typeof ev.m === 'object') {
      try {
        metaJson = JSON.stringify(ev.m).slice(0, 1024);
      } catch {}
      if (Number.isFinite(Number(ev.m.scroll))) {
        maxScroll = Math.max(maxScroll, Math.min(100, Math.max(0, Math.round(Number(ev.m.scroll)))));
      }
      if (Number.isFinite(Number(ev.m.sec))) {
        addDurSec = Math.max(addDurSec, Math.min(7200, Math.max(0, Math.round(Number(ev.m.sec)))));
      }
    }
    if (evType === 'pageview') pvDelta++;

    stmts.push(
      env.DB.prepare(
        'INSERT INTO events (ts, session_id, visitor_id, ip_hash, event_type, path, room, target, query, result_count, meta_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(evTs, sid, vid, ipHash, evType, path, room, target, query, resultCount, metaJson)
    );
  }

  if (!stmts.length) {
    return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': origin } });
  }

  const upsertSession = env.DB.prepare(`
    INSERT INTO sessions (
      session_id, visitor_id, ip_hash, started_at, last_seen_at,
      landing_path, referrer, referrer_host, utm_source, utm_medium, utm_campaign,
      country, region, city, timezone, device_type, browser, os,
      asn, as_org, net_category, is_returning,
      pageviews, events_count, max_scroll_pct, duration_sec
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(session_id) DO UPDATE SET
      last_seen_at = MAX(sessions.last_seen_at, excluded.last_seen_at),
      pageviews = sessions.pageviews + excluded.pageviews,
      events_count = sessions.events_count + excluded.events_count,
      max_scroll_pct = MAX(sessions.max_scroll_pct, excluded.max_scroll_pct),
      duration_sec = MAX(sessions.duration_sec, CAST((MAX(sessions.last_seen_at, excluded.last_seen_at) - sessions.started_at) / 1000 AS INTEGER), excluded.duration_sec)
  `).bind(
    sid, vid, ipHash, now, now,
    landingPath, referrer, referrerHost, utmSource, utmMedium, utmCampaign,
    country, region, city, timezone, device_type, browser, os,
    asn, asOrg, netCategory, isReturning,
    pvDelta, stmts.length, maxScroll, addDurSec
  );

  await env.DB.batch([upsertSession, ...stmts]);

  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Vary': 'Origin',
    },
  });
}

// --- Auth handlers ---
async function handleLoginPost(request, env) {
  const clientIp = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
  const ipHash = await hashIp(clientIp, env.IP_SALT);
  const now = Date.now();

  const attempt = await env.DB.prepare(
    'SELECT failed_count, locked_until FROM auth_attempts WHERE ip_hash = ?'
  ).bind(ipHash).first();

  if (attempt && Number(attempt.locked_until) > now) {
    const mins = Math.ceil((Number(attempt.locked_until) - now) / 60000);
    return new Response(renderLoginHtml(`Too many failed attempts. Try again in ${mins} minute(s).`, mins), {
      status: 429,
      headers: intelHeaders(),
    });
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return new Response(renderLoginHtml('Invalid form submission.'), { status: 400, headers: intelHeaders() });
  }

  const username = String(form.get('username') || '').trim().toLowerCase();
  const password = String(form.get('password') || '');
  const userOk = username === 'duck' || username === 'admin';
  const passOk = await verifyPassword(password, env.INTEL_PASSWORD);

  if (!userOk || !passOk) {
    const prevCount = attempt && Number(attempt.locked_until) <= now ? Number(attempt.failed_count || 0) : 0;
    const nextCount = prevCount + 1;
    const lockedUntil = nextCount >= MAX_LOGIN_FAILS ? now + LOCKOUT_MS : 0;
    await env.DB.prepare(
      'INSERT INTO auth_attempts (ip_hash, failed_count, locked_until, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(ip_hash) DO UPDATE SET failed_count = excluded.failed_count, locked_until = excluded.locked_until, updated_at = excluded.updated_at'
    ).bind(ipHash, nextCount, lockedUntil, now).run();

    const msg = lockedUntil > 0
      ? 'Too many failed attempts. Locked for 15 minutes.'
      : 'Invalid credentials.';
    return new Response(renderLoginHtml(msg, lockedUntil > 0 ? 15 : 0), {
      status: lockedUntil > 0 ? 429 : 401,
      headers: intelHeaders(),
    });
  }

  await env.DB.prepare('DELETE FROM auth_attempts WHERE ip_hash = ?').bind(ipHash).run();
  const token = await createSessionToken(env.SESSION_SECRET);
  return new Response(null, {
    status: 303,
    headers: intelHeaders('text/plain', {
      'Location': '/intel/',
      'Set-Cookie': `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/intel; Max-Age=${SESSION_TTL_SEC}`,
    }),
  });
}

function handleLogoutPost() {
  return new Response(null, {
    status: 303,
    headers: intelHeaders('text/plain', {
      'Location': '/intel/',
      'Set-Cookie': `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/intel; Max-Age=0`,
    }),
  });
}

// --- Dashboard API handlers ---

// --- Search Intent (computed server-side from stored events) ---
const SI_MAX_SEARCH_ROWS = 5000;
const SI_MAX_SESSIONS = 300;
const SI_MAX_EVENT_ROWS = 20000;
let siFeedCache = { at: 0, items: [] };

async function loadSignalFeed() {
  const now = Date.now();
  if (siFeedCache.items.length && now - siFeedCache.at < 10 * 60 * 1000) return siFeedCache.items;
  try {
    const res = await fetch('https://therubberduck.net/newsroom/feed.xml', {
      headers: { 'User-Agent': 'trd-intel-search-intent' },
      cf: { cacheTtl: 600, cacheEverything: true },
    });
    if (!res.ok) return siFeedCache.items;
    const items = parseFeed(await res.text());
    if (items.length) siFeedCache = { at: now, items };
    return siFeedCache.items;
  } catch {
    return siFeedCache.items;
  }
}

async function loadExitSubmissions(env) {
  if (!env.EXIT || typeof env.EXIT.list !== 'function') return { rows: [], available: false };
  const rows = [];
  try {
    const listed = await env.EXIT.list({ prefix: 'sub:', limit: 200 });
    const names = (listed.keys || []).map((k) => k.name).slice(0, 200);
    for (let i = 0; i < names.length; i += 20) {
      const chunk = names.slice(i, i + 20);
      const vals = await Promise.all(chunk.map((n) => env.EXIT.get(n)));
      for (const v of vals) {
        if (!v) continue;
        try { rows.push(JSON.parse(v)); } catch {}
      }
    }
    return { rows, available: true };
  } catch {
    return { rows: [], available: false };
  }
}

async function handleApiSearchIntent(env, sinceMs, range) {
  // Sessions that searched inside the window (bounded).
  const sidRows = await env.DB.prepare(
    "SELECT session_id, MAX(ts) AS last_ts FROM events WHERE event_type = 'search' AND query != '' AND ts >= ? GROUP BY session_id ORDER BY last_ts DESC LIMIT ?"
  ).bind(sinceMs, SI_MAX_SESSIONS).all();
  const sids = (sidRows.results || []).map((r) => r.session_id);

  const searches = [];
  const sessionEvents = [];
  const sessions = [];
  for (let i = 0; i < sids.length; i += 50) {
    const chunk = sids.slice(i, i + 50);
    const ph = chunk.map(() => '?').join(',');
    const [sr, ev, se] = await Promise.all([
      env.DB.prepare(
        `SELECT id, ts, session_id, event_type, path, room, query, result_count, meta_json FROM events WHERE session_id IN (${ph}) AND event_type = 'search' ORDER BY ts ASC LIMIT ${SI_MAX_SEARCH_ROWS}`
      ).bind(...chunk).all(),
      env.DB.prepare(
        `SELECT id, ts, session_id, event_type, path, room, target, meta_json FROM events WHERE session_id IN (${ph}) AND event_type != 'video_heartbeat' AND event_type != 'listen_heartbeat' ORDER BY ts ASC LIMIT ${SI_MAX_EVENT_ROWS}`
      ).bind(...chunk).all(),
      env.DB.prepare(
        `SELECT session_id, visitor_id, started_at, last_seen_at, landing_path, referrer, referrer_host, utm_source, utm_medium, utm_campaign, country, device_type, is_returning FROM sessions WHERE session_id IN (${ph})`
      ).bind(...chunk).all(),
    ]);
    searches.push(...(sr.results || []));
    sessionEvents.push(...(ev.results || []));
    sessions.push(...(se.results || []));
  }

  const [feedItems, exit] = await Promise.all([loadSignalFeed(), loadExitSubmissions(env)]);

  // Exit submissions may belong to visits without a search in range; include their sessions for matching.
  const out = buildSearchIntent({
    searches, sessionEvents, sessions, submissions: exit.rows, feedItems, sinceMs, range,
  });
  out.exit_store_available = exit.available;
  out.sessions_truncated = sids.length >= SI_MAX_SESSIONS;
  return out;
}

async function handleApiOverview(env, sinceMs) {
  const [kpis, geo, referrers, devices, topPages, recent] = await Promise.all([
    env.DB.prepare(`
      SELECT
        COUNT(DISTINCT visitor_id) AS visitors,
        COUNT(*) AS sessions,
        SUM(CASE WHEN is_returning = 1 THEN 1 ELSE 0 END) AS returning_sessions,
        COALESCE(SUM(pageviews), 0) AS pageviews,
        COALESCE(SUM(events_count), 0) AS events,
        COALESCE(AVG(duration_sec), 0) AS avg_duration,
        COALESCE(AVG(max_scroll_pct), 0) AS avg_scroll
      FROM sessions WHERE last_seen_at >= ?
    `).bind(sinceMs).first(),
    env.DB.prepare(`
      SELECT city, region, country, COUNT(*) AS sessions
      FROM sessions WHERE last_seen_at >= ?
      GROUP BY city, region, country ORDER BY sessions DESC LIMIT 15
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT COALESCE(NULLIF(referrer_host, ''), '(direct)') AS referrer_host, COUNT(*) AS sessions
      FROM sessions WHERE last_seen_at >= ?
      GROUP BY referrer_host ORDER BY sessions DESC LIMIT 15
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT device_type, browser, COUNT(*) AS sessions
      FROM sessions WHERE last_seen_at >= ?
      GROUP BY device_type, browser ORDER BY sessions DESC LIMIT 15
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT path, COUNT(*) AS views
      FROM events WHERE event_type = 'pageview' AND ts >= ?
      GROUP BY path ORDER BY views DESC LIMIT 15
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT session_id, visitor_id, started_at, last_seen_at, landing_path,
             city, region, country, device_type, browser, asn, as_org, net_category,
             pageviews, duration_sec, max_scroll_pct
      FROM sessions WHERE last_seen_at >= ?
      ORDER BY last_seen_at DESC LIMIT 40
    `).bind(sinceMs).all(),
  ]);

  return {
    kpis: kpis || {},
    geo: geo.results || [],
    referrers: referrers.results || [],
    devices: devices.results || [],
    top_pages: topPages.results || [],
    recent_sessions: recent.results || [],
  };
}

async function handleApiSession(env, sid) {
  const [session, events] = await Promise.all([
    env.DB.prepare('SELECT * FROM sessions WHERE session_id = ?').bind(sid).first(),
    env.DB.prepare(
      'SELECT ts, event_type, path, room, target, query, result_count, meta_json FROM events WHERE session_id = ? ORDER BY ts ASC LIMIT 300'
    ).bind(sid).all(),
  ]);
  return { session: session || null, events: events.results || [] };
}

async function handleApiResearch(env, sinceMs) {
  const [zeroSearches, ledgerSearches, topDrops, topEos, topScif, xSearches, outbound, scrollDist] = await Promise.all([
    env.DB.prepare(`
      SELECT room, LOWER(query) AS query, COUNT(*) AS cnt
      FROM events
      WHERE event_type = 'search' AND query != '' AND result_count = 0 AND ts >= ?
      GROUP BY room, LOWER(query) ORDER BY cnt DESC LIMIT 25
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT LOWER(query) AS query, COUNT(*) AS cnt, AVG(COALESCE(result_count, 0)) AS avg_hits
      FROM events
      WHERE event_type = 'search' AND room = 'ledger' AND query != '' AND ts >= ?
      GROUP BY LOWER(query) ORDER BY cnt DESC LIMIT 25
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT target, COUNT(*) AS cnt
      FROM events
      WHERE event_type IN ('drop_open', 'drop_lightbox') AND target != '' AND ts >= ?
      GROUP BY target ORDER BY cnt DESC LIMIT 25
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT target, event_type, COUNT(*) AS cnt
      FROM events
      WHERE event_type IN ('eo_open', 'eo_pdf') AND target != '' AND ts >= ?
      GROUP BY target, event_type ORDER BY cnt DESC LIMIT 25
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT target, event_type, COUNT(*) AS cnt
      FROM events
      WHERE event_type IN ('scif_open', 'scif_download') AND target != '' AND ts >= ?
      GROUP BY target, event_type ORDER BY cnt DESC LIMIT 25
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT LOWER(query) AS query, COUNT(*) AS cnt
      FROM events
      WHERE event_type = 'search' AND room = 'x' AND query != '' AND ts >= ?
      GROUP BY LOWER(query) ORDER BY cnt DESC LIMIT 20
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT target, COUNT(*) AS cnt
      FROM events
      WHERE event_type IN ('outbound_click', 'source_click') AND target != '' AND ts >= ?
      GROUP BY target ORDER BY cnt DESC LIMIT 25
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT
        CASE
          WHEN max_scroll_pct >= 95 THEN '95-100%'
          WHEN max_scroll_pct >= 75 THEN '75-94%'
          WHEN max_scroll_pct >= 50 THEN '50-74%'
          WHEN max_scroll_pct >= 25 THEN '25-49%'
          ELSE '0-24%'
        END AS bucket,
        COUNT(*) AS cnt
      FROM sessions WHERE last_seen_at >= ?
      GROUP BY bucket ORDER BY bucket DESC
    `).bind(sinceMs).all(),
  ]);

  return {
    zero_searches: zeroSearches.results || [],
    ledger_searches: ledgerSearches.results || [],
    top_drops: topDrops.results || [],
    top_eos: topEos.results || [],
    top_scif: topScif.results || [],
    x_searches: xSearches.results || [],
    outbound: outbound.results || [],
    scroll_dist: scrollDist.results || [],
  };
}

async function handleApiMedia(env, sinceMs) {
  const [audioEvents, videoListen, rumbleDownloads] = await Promise.all([
    env.DB.prepare(`
      SELECT target, event_type, meta_json
      FROM events
      WHERE event_type IN ('audio_play', 'audio_complete', 'audio_skip', 'audio_abandon') AND ts >= ?
      LIMIT 5000
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT room, target, event_type, COUNT(*) AS cnt
      FROM events
      WHERE event_type IN ('video_open', 'video_heartbeat', 'listen_open', 'listen_heartbeat') AND ts >= ?
      GROUP BY room, target, event_type ORDER BY cnt DESC LIMIT 30
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT target, event_type, COUNT(*) AS cnt
      FROM events
      WHERE event_type IN ('rumble_click', 'media_download', 'pdf_download') AND target != '' AND ts >= ?
      GROUP BY target, event_type ORDER BY cnt DESC LIMIT 30
    `).bind(sinceMs).all(),
  ]);

  const byTrack = new Map();
  for (const row of audioEvents.results || []) {
    const k = row.target || 'Unknown Track';
    if (!byTrack.has(k)) {
      byTrack.set(k, { track: k, plays: 0, completes: 0, skips: 0, abandons: 0, pctSum: 0, pctN: 0 });
    }
    const t = byTrack.get(k);
    if (row.event_type === 'audio_play') t.plays++;
    else if (row.event_type === 'audio_complete') t.completes++;
    else if (row.event_type === 'audio_skip') t.skips++;
    else if (row.event_type === 'audio_abandon') t.abandons++;
    if (row.meta_json) {
      try {
        const m = JSON.parse(row.meta_json);
        if (Number.isFinite(Number(m.pct))) {
          t.pctSum += Number(m.pct);
          t.pctN++;
        }
      } catch {}
    }
  }

  const tracks = Array.from(byTrack.values())
    .map((t) => ({
      track: t.track,
      plays: t.plays,
      completes: t.completes,
      skips: t.skips,
      abandons: t.abandons,
      avg_pct: t.pctN ? t.pctSum / t.pctN : 0,
    }))
    .sort((a, b) => (b.plays + b.completes) - (a.plays + a.completes));

  return {
    tracks,
    video_listen: videoListen.results || [],
    rumble_downloads: rumbleDownloads.results || [],
  };
}

async function handleApiForensics(env, sinceHourIso) {
  const [hourly, bots, probes, directPdfs, metaRows] = await Promise.all([
    env.DB.prepare(`
      SELECT bucket_hour, SUM(requests) AS requests
      FROM forensics_hourly WHERE bucket_hour >= ?
      GROUP BY bucket_hour ORDER BY bucket_hour ASC LIMIT 168
    `).bind(sinceHourIso).all(),
    env.DB.prepare(`
      SELECT bot_category, user_agent, SUM(requests) AS requests
      FROM forensics_hourly
      WHERE bucket_hour >= ? AND bot_category IN ('ai_crawler', 'search_bot', 'social_bot', 'scraper')
      GROUP BY bot_category, user_agent ORDER BY requests DESC LIMIT 30
    `).bind(sinceHourIso).all(),
    env.DB.prepare(`
      SELECT host, path, status, SUM(requests) AS requests
      FROM forensics_hourly
      WHERE bucket_hour >= ? AND (bot_category = 'probe_404' OR status = 404)
      GROUP BY host, path, status ORDER BY requests DESC LIMIT 30
    `).bind(sinceHourIso).all(),
    env.DB.prepare(`
      SELECT host, path, country, SUM(requests) AS requests
      FROM forensics_hourly
      WHERE bucket_hour >= ? AND (bot_category = 'direct_pdf' OR host LIKE 'memes.%' OR host LIKE 'media.%')
      GROUP BY host, path, country ORDER BY requests DESC LIMIT 30
    `).bind(sinceHourIso).all(),
    env.DB.prepare('SELECT key, value, updated_at FROM cron_meta').all(),
  ]);

  const meta = {};
  for (const r of metaRows.results || []) meta[r.key] = r.value;

  return {
    cron_status: {
      token_configured: Boolean(env.CF_ANALYTICS_TOKEN),
      last_sync: meta.last_sync || '',
      note: meta.last_status || (env.CF_ANALYTICS_TOKEN ? 'Awaiting next hourly cron' : 'Add CF_ANALYTICS_TOKEN secret to enable hourly Cloudflare Zone GraphQL ingestion'),
    },
    hourly: hourly.results || [],
    bots: bots.results || [],
    probes: probes.results || [],
    direct_pdfs: directPdfs.results || [],
  };
}

async function handleApiNetwork(env, sinceMs, catFilter, asnFilter) {
  let sessQuery = `
    SELECT session_id, last_seen_at, landing_path, city, region, country, asn, as_org, net_category, pageviews, duration_sec
    FROM sessions WHERE last_seen_at >= ?
  `;
  const sessBinds = [sinceMs];
  if (catFilter) {
    sessQuery += ' AND net_category = ?';
    sessBinds.push(catFilter);
  } else if (asnFilter && Number.isFinite(Number(asnFilter))) {
    sessQuery += ' AND asn = ?';
    sessBinds.push(Number(asnFilter));
  }
  sessQuery += ' ORDER BY last_seen_at DESC LIMIT 40';

  const [categories, topAsns, sessions] = await Promise.all([
    env.DB.prepare(`
      SELECT net_category, COUNT(*) AS sessions, COUNT(DISTINCT visitor_id) AS visitors
      FROM sessions WHERE last_seen_at >= ?
      GROUP BY net_category ORDER BY sessions DESC
    `).bind(sinceMs).all(),
    env.DB.prepare(`
      SELECT asn, as_org, net_category, COUNT(*) AS sessions
      FROM sessions WHERE last_seen_at >= ? AND net_category != 'isp' AND as_org != ''
      GROUP BY asn, as_org, net_category ORDER BY sessions DESC LIMIT 25
    `).bind(sinceMs).all(),
    env.DB.prepare(sessQuery).bind(...sessBinds).all(),
  ]);

  return {
    categories: categories.results || [],
    top_asns: topAsns.results || [],
    sessions: sessions.results || [],
  };
}

// --- Hourly Cron: 90-day retention + Cloudflare Zone GraphQL Forensics ---
async function runHourlyCron(env) {
  const now = Date.now();
  const cutoffMs = now - RETENTION_DAYS * 86400 * 1000;
  const cutoffIso = new Date(cutoffMs).toISOString().slice(0, 13) + ':00:00Z';
  const authCutoff = now - 86400 * 1000;

  // 1. 90-day retention prune
  await env.DB.batch([
    env.DB.prepare('DELETE FROM events WHERE ts < ?').bind(cutoffMs),
    env.DB.prepare('DELETE FROM sessions WHERE last_seen_at < ?').bind(cutoffMs),
    env.DB.prepare('DELETE FROM forensics_hourly WHERE bucket_hour < ?').bind(cutoffIso),
    env.DB.prepare('DELETE FROM auth_attempts WHERE updated_at < ?').bind(authCutoff),
  ]);

  // 2. Cloudflare Zone GraphQL pull (if CF_ANALYTICS_TOKEN is configured)
  if (!env.CF_ANALYTICS_TOKEN) {
    await env.DB.prepare(
      'INSERT INTO cron_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    ).bind('last_status', 'pending_token', now).run();
    return;
  }

  const end = new Date();
  end.setUTCMinutes(0, 0, 0);
  const start = new Date(end.getTime() - 3600 * 1000);
  const bucketHour = start.toISOString().slice(0, 13) + ':00:00Z';

  const query = `
    query ($zoneTag: String!, $since: Time!, $until: Time!) {
      viewer {
        zones(filter: { zoneTag: $zoneTag }) {
          httpRequestsAdaptiveGroups(
            limit: 500
            orderBy: [count_DESC]
            filter: { datetime_geq: $since, datetime_lt: $until }
          ) {
            count
            dimensions {
              clientRequestHTTPHost
              clientRequestPath
              edgeResponseStatus
              clientCountryName
              clientDeviceType
              userAgent
              clientIP
            }
          }
        }
      }
    }
  `;

  try {
    const resp = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.CF_ANALYTICS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        variables: {
          zoneTag: env.CF_ZONE_ID,
          since: start.toISOString(),
          until: end.toISOString(),
        },
      }),
    });

    const data = await resp.json();
    const groups = data?.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups || [];
    if (data.errors && data.errors.length) {
      await env.DB.prepare(
        'INSERT INTO cron_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
      ).bind('last_status', 'graphql_error: ' + cleanStr(data.errors[0]?.message, 120), now).run();
      return;
    }

    const inserts = [];
    for (const g of groups) {
      const d = g.dimensions || {};
      const host = cleanStr(d.clientRequestHTTPHost, 128);
      const path = cleanStr(d.clientRequestPath, 256);
      const status = Number(d.edgeResponseStatus || 0);
      const country = cleanStr(d.clientCountryName, 16);
      const device = cleanStr(d.clientDeviceType, 32);
      const ua = cleanStr(d.userAgent, 256);
      const ipHash = d.clientIP ? await hashIp(d.clientIP, env.IP_SALT) : '';
      const botCat = classifyBot(ua, host, path, status);
      const reqs = Number(g.count || 0);
      if (reqs <= 0) continue;

      inserts.push(
        env.DB.prepare(`
          INSERT OR REPLACE INTO forensics_hourly
            (bucket_hour, host, path, status, country, device_type, user_agent, bot_category, ip_hash, requests)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(bucketHour, host, path, status, country, device, ua, botCat, ipHash, reqs)
      );
    }

    // Batch in chunks of 100
    for (let i = 0; i < inserts.length; i += 100) {
      await env.DB.batch(inserts.slice(i, i + 100));
    }

    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO cron_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
      ).bind('last_sync', bucketHour, now),
      env.DB.prepare(
        'INSERT INTO cron_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
      ).bind('last_status', `ok (${inserts.length} groups)`, now),
    ]);
  } catch (err) {
    await env.DB.prepare(
      'INSERT INTO cron_meta (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    ).bind('last_status', 'error: ' + cleanStr(err?.message || String(err), 120), now).run();
  }
}


let lastMaintCheckMs = 0;
async function maybeRunHourlyMaintenance(env) {
  const now = Date.now();
  if (now - lastMaintCheckMs < 5 * 60 * 1000) return; // fast in-isolate debounce
  lastMaintCheckMs = now;
  try {
    const row = await env.DB.prepare("SELECT value FROM cron_meta WHERE key = 'last_maint_ms'").first();
    const lastMs = row ? Number(row.value || 0) : 0;
    if (now - lastMs < 55 * 60 * 1000) return;
    await env.DB.prepare(
      "INSERT INTO cron_meta (key, value, updated_at) VALUES ('last_maint_ms', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at"
    ).bind(String(now), now).run();
    await runHourlyCron(env);
  } catch {}
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;

    // Health endpoint
    if (p === '/api/intel/health' && request.method === 'GET') {
      return new Response(JSON.stringify({ ok: true, service: 'trd-intel' }), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    // Beacon ingest endpoint
    if (p === '/api/intel') {
      if (request.method === 'OPTIONS') {
        const origin = request.headers.get('Origin') || '';
        if (!ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
        return new Response(null, {
          status: 204,
          headers: {
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
            'Access-Control-Max-Age': '86400',
            'Vary': 'Origin',
          },
        });
      }
      if (request.method === 'POST') {
        if (ctx && ctx.waitUntil) ctx.waitUntil(maybeRunHourlyMaintenance(env));
        return handleIngest(request, env);
      }
      return new Response('Method Not Allowed', { status: 405 });
    }

    // Private dashboard & API under /intel*
    if (p === '/intel' || p === '/intel/') {
      if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405, headers: intelHeaders('text/plain') });
      if (p === '/intel') {
        return new Response(null, { status: 302, headers: intelHeaders('text/plain', { Location: '/intel/' }) });
      }
      const authed = await verifySessionToken(request.headers.get('Cookie'), env.SESSION_SECRET);
      if (!authed) {
        return new Response(renderLoginHtml(), { status: 200, headers: intelHeaders() });
      }
      return new Response(renderDashboardHtml(), { status: 200, headers: intelHeaders() });
    }

    if (p === '/intel/login' && request.method === 'POST') {
      return handleLoginPost(request, env);
    }

    if (p === '/intel/logout' && request.method === 'POST') {
      return handleLogoutPost();
    }

    if (p === '/intel/api/sync-forensics' && request.method === 'POST') {
      const authed = await verifySessionToken(request.headers.get('Cookie'), env.SESSION_SECRET);
      if (!authed) return jsonResp({ error: 'Unauthorized' }, 401);
      await runHourlyCron(env);
      return jsonResp({ ok: true });
    }

    if (p.startsWith('/intel/api/')) {
      if (request.method !== 'GET') return jsonResp({ error: 'Method Not Allowed' }, 405);
      const authed = await verifySessionToken(request.headers.get('Cookie'), env.SESSION_SECRET);
      if (!authed) return jsonResp({ error: 'Unauthorized' }, 401);

      const range = url.searchParams.get('range') || '24h';
      const sinceMs = rangeToSinceMs(range);

      if (p === '/intel/api/overview') return jsonResp(await handleApiOverview(env, sinceMs));
      if (p === '/intel/api/session') {
        const sid = cleanStr(url.searchParams.get('id'), 64);
        if (!sid) return jsonResp({ error: 'Missing id' }, 400);
        return jsonResp(await handleApiSession(env, sid));
      }
      if (p === '/intel/api/research') return jsonResp(await handleApiResearch(env, sinceMs));
      if (p === '/intel/api/search-intent') return jsonResp(await handleApiSearchIntent(env, sinceMs, range));
      if (p === '/intel/api/media') return jsonResp(await handleApiMedia(env, sinceMs));
      if (p === '/intel/api/forensics') return jsonResp(await handleApiForensics(env, rangeToSinceHourIso(range)));
      if (p === '/intel/api/network') {
        return jsonResp(await handleApiNetwork(
          env,
          sinceMs,
          cleanStr(url.searchParams.get('cat'), 20),
          cleanStr(url.searchParams.get('asn'), 20)
        ));
      }
      return jsonResp({ error: 'Not found' }, 404);
    }

    return new Response('Not Found', { status: 404, headers: intelHeaders('text/plain') });
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runHourlyCron(env));
  },
};
