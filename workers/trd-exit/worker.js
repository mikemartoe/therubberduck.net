/* Same-origin store for site forms on therubberduck.net.
   POST /api/exit              JSON from exit, suggestion, sponsor, and signup forms
   GET  /api/exit/health
   GET  /api/exit/report       Authorization: Bearer <EXIT_READ_TOKEN>
                               optional ?type=exit|suggestion|sponsor|signup
   Browser posts used to go to FormSubmit.co; that host now answers the CORS
   preflight with a Cloudflare challenge, so the pages could not save. */

const ALLOWED_ORIGINS = new Set([
  'https://therubberduck.net',
  'https://www.therubberduck.net'
]);
const FORM_TYPES = new Set(['exit', 'suggestion', 'sponsor', 'signup']);
const MAX_BODY = 12000;
const MAX_PER_IP_HOUR = 30;
const FROM_EMAIL = 'forms@therubberduck.net';

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.has(origin) ? origin : 'https://therubberduck.net';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow'
  };
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) }
  });
}

function clip(value, n) {
  return String(value == null ? '' : value).trim().slice(0, n);
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
}

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function rateLimited(env, request) {
  const hour = new Date().toISOString().slice(0, 13);
  const key = 'rl:' + hour + ':' + (await sha256Hex(clientIp(request))).slice(0, 24);
  const current = Number((await env.EXIT.get(key)) || '0');
  if (current >= MAX_PER_IP_HOUR) return true;
  await env.EXIT.put(key, String(current + 1), { expirationTtl: 2 * 3600 });
  return false;
}

async function readBody(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) return { error: 'too_large' };
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'bad_json' };
    return { data };
  } catch {
    return { error: 'bad_json' };
  }
}

function detectType(src) {
  const named = clip(src.type, 20);
  if (FORM_TYPES.has(named)) return named;
  if (src.suggestion != null) return 'suggestion';
  if (src.signups != null) return 'signup';
  if (src.business != null || src.level != null || src.website != null) return 'sponsor';
  return 'exit';
}

function fieldLimit(key) {
  if (key === 'message' || key === 'suggestion' || key === 'review') return 2000;
  if (key === 'page') return 400;
  return 400;
}

const RESERVED = new Set(['id', 'at', 'type', 'fields', 'context', 'submission_id', 'submitted_at']);

function preserveFields(src) {
  const fields = {};
  for (const [key, value] of Object.entries(src)) {
    if (key === '_honey' || RESERVED.has(key)) continue;
    if (value == null) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      fields[key] = clip(value, fieldLimit(key));
    }
  }
  return fields;
}

function clipNum(value, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(max, Math.round(n)));
}

function deviceType(uaRaw) {
  const ua = String(uaRaw || '');
  if (/bot|crawl|spider|slurp|curl|wget|python|headless/i.test(ua)) return 'bot';
  if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) return 'tablet';
  if (/mobi|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) return 'mobile';
  return 'desktop';
}

function sanitizeContext(raw, request) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const ctx = {};
  const strings = {
    sid: 64, vid: 64, path: 256, referrer: 400, page_lang: 32, browser_lang: 32,
    hash: 120, open_item: 120, landing_path: 256, first_referrer: 400,
    utm_source: 64, utm_medium: 64, utm_campaign: 64, opened_by: 40
  };
  for (const [key, n] of Object.entries(strings)) {
    const v = clip(src[key], n);
    if (v) ctx[key] = v;
  }
  if (src.vw != null) ctx.vw = clipNum(src.vw, 10000);
  if (src.vh != null) ctx.vh = clipNum(src.vh, 10000);
  if (src.visit_seconds != null) ctx.visit_seconds = clipNum(src.visit_seconds, 86400);
  if (src.search_count != null) ctx.search_count = clipNum(src.search_count, 10000);
  if (typeof src.standalone === 'boolean') ctx.standalone = src.standalone;
  if (src.last_search && typeof src.last_search === 'object') {
    ctx.last_search = {
      query: clip(src.last_search.query, 180),
      room: clip(src.last_search.room, 40),
      result_count: src.last_search.result_count == null ? null : clipNum(src.last_search.result_count, 100000),
      timestamp: clipNum(src.last_search.timestamp, 1e15)
    };
  }
  const cf = request.cf || {};
  const country = clip(cf.country, 8);
  const timezone = clip(cf.timezone, 64);
  if (country) ctx.country = country;
  if (timezone) ctx.timezone = timezone;
  ctx.device = deviceType(request.headers.get('User-Agent'));
  return ctx;
}

function visitorEmail(fields) {
  const raw = clip(fields.email || fields._replyto, 120);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw) ? raw : '';
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

async function notify(env, row) {
  try {
    if (!env.EMAIL || typeof env.EMAIL.send !== 'function') {
      console.log(JSON.stringify({ event: 'form_notify_skipped', reason: 'no_binding', id: row.id }));
      return;
    }
    const to = clip(env.NOTIFY_EMAIL, 120);
    if (!to) {
      console.log(JSON.stringify({ event: 'form_notify_skipped', reason: 'no_notify_email', id: row.id }));
      return;
    }
    const lines = Object.entries(row.fields).map(([k, v]) => k + ': ' + v);
    const text = ['New ' + row.type + ' submission', 'id: ' + row.id, 'at: ' + row.at, ''].concat(lines).join('\n');
    const html = '<p>New <b>' + escapeHtml(row.type) + '</b> submission</p><pre>' + escapeHtml(text) + '</pre>';
    const message = {
      to,
      from: { email: FROM_EMAIL, name: 'The Rubber Duck forms' },
      subject: 'therubberduck.net ' + row.type + ' form',
      text,
      html
    };
    const reply = visitorEmail(row.fields);
    if (reply) message.replyTo = reply;
    await env.EMAIL.send(message);
    console.log(JSON.stringify({ event: 'form_notify_sent', id: row.id, type: row.type }));
  } catch (err) {
    console.error(JSON.stringify({ event: 'form_notify_failed', id: row.id, message: String(err && err.message || err) }));
  }
}

async function save(request, env, origin, ctx) {
  if (await rateLimited(env, request)) {
    console.log(JSON.stringify({ event: 'form_rate_limited' }));
    return json({ success: false, message: 'rate_limited' }, 429, origin);
  }
  const parsed = await readBody(request);
  if (parsed.error) return json({ success: false, message: parsed.error }, parsed.error === 'too_large' ? 413 : 400, origin);
  const src = parsed.data;
  if (clip(src._honey, 80)) {
    return json({ success: true }, 200, origin);
  }
  const type = detectType(src);
  const fields = preserveFields(src);
  if (type === 'exit') {
    fields.brought = fields.brought || '(not given)';
    fields.found = fields.found || '(not given)';
    fields.rating = fields.rating || '(not given)';
    fields.review = fields.review || '(not given)';
    fields.name = fields.name || '(not given)';
    fields.public_ok = fields.public_ok === 'yes' ? 'yes' : 'no';
  }
  let context = {};
  try { context = sanitizeContext(src.context, request); } catch { context = { device: deviceType(request.headers.get('User-Agent')) }; }
  const id = crypto.randomUUID();
  const at = new Date().toISOString();
  const row = {
    ...fields,
    id,
    at,
    submission_id: id,
    submitted_at: at,
    type,
    fields,
    context
  };
  await env.EXIT.put('sub:' + type + ':' + row.at + ':' + row.id, JSON.stringify(row));
  console.log(JSON.stringify({ event: 'form_saved', id: row.id, type }));
  const background = Promise.all([notify(env, row), enrichFromIntel(env, row)]);
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(background);
  else background.catch(() => {});
  return json({ success: true, id: row.id, type }, 200, origin);
}

async function enrichFromIntel(env, row) {
  try {
    if (!env.INTEL || !row.context || !row.context.sid || !row.context.vid) return;
    const session = await env.INTEL.prepare(
      'SELECT session_id, visitor_id, ip_hash, started_at, landing_path, referrer, referrer_host, utm_source, utm_medium, utm_campaign FROM sessions WHERE session_id = ? AND visitor_id = ?'
    ).bind(row.context.sid, row.context.vid).first();
    if (!session) return;
    const last = await env.INTEL.prepare(
      "SELECT query, room, result_count, ts FROM events WHERE session_id = ? AND event_type = 'search' ORDER BY ts DESC LIMIT 1"
    ).bind(session.session_id).first();
    const countRow = await env.INTEL.prepare(
      "SELECT COUNT(*) AS c FROM events WHERE session_id = ? AND event_type = 'search'"
    ).bind(session.session_id).first();
    const context = { ...row.context };
    if (session.landing_path) context.landing_path = clip(session.landing_path, 256);
    if (session.referrer_host && session.referrer) context.first_referrer = clip(session.referrer, 400);
    if (session.utm_source) context.utm_source = clip(session.utm_source, 64);
    if (session.utm_medium) context.utm_medium = clip(session.utm_medium, 64);
    if (session.utm_campaign) context.utm_campaign = clip(session.utm_campaign, 64);
    if (Number.isFinite(Number(session.started_at))) {
      context.visit_seconds = Math.max(0, Math.round((Date.now() - Number(session.started_at)) / 1000));
    }
    context.search_count = Number(countRow && countRow.c) || 0;
    if (last) {
      context.last_search = {
        query: clip(last.query, 180),
        room: clip(last.room, 40),
        result_count: last.result_count == null ? null : Number(last.result_count),
        timestamp: Number(last.ts) || 0
      };
    }
    const updated = { ...row, context };
    await env.EXIT.put('sub:' + row.type + ':' + row.at + ':' + row.id, JSON.stringify(updated));
    await env.INTEL.prepare(
      'INSERT INTO events (ts, session_id, visitor_id, ip_hash, event_type, path, room, target, query, result_count, meta_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      Date.now(),
      session.session_id,
      session.visitor_id,
      session.ip_hash,
      'form_submit',
      clip(row.context.path, 256),
      '',
      row.type,
      '',
      null,
      JSON.stringify({ submission_id: row.id })
    ).run();
  } catch (err) {
    console.error(JSON.stringify({ event: 'form_intel_enrich_failed', id: row.id, message: String(err && err.message || err) }));
  }
}

async function report(request, env, origin) {
  const token = env.EXIT_READ_TOKEN || '';
  const auth = request.headers.get('Authorization') || '';
  if (!token || auth !== 'Bearer ' + token) {
    return json({ success: false, message: 'unauthorized' }, 401, origin);
  }
  const url = new URL(request.url);
  const wanted = clip(url.searchParams.get('type'), 20);
  if (wanted && !FORM_TYPES.has(wanted)) {
    return json({ success: false, message: 'bad_type' }, 400, origin);
  }
  const prefix = wanted ? 'sub:' + wanted + ':' : 'sub:';
  const listed = await env.EXIT.list({ prefix, limit: 1000 });
  const rows = [];
  for (const key of listed.keys) {
    const raw = await env.EXIT.get(key.name);
    if (!raw) continue;
    try {
      const row = JSON.parse(raw);
      if (!row.type) row.type = 'exit';
      if (wanted && row.type !== wanted) continue;
      rows.push(row);
    } catch { /* skip bad rows */ }
  }
  rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return json({ success: true, count: rows.length, type: wanted || 'all', submissions: rows }, 200, origin);
}

function originAllowed(origin) {
  return !origin || ALLOWED_ORIGINS.has(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') {
      if (!originAllowed(origin)) return new Response(null, { status: 403, headers: { 'X-Robots-Tag': 'noindex, nofollow' } });
      return new Response(null, { status: 204, headers: corsHeaders(origin || 'https://therubberduck.net') });
    }
    if (url.pathname === '/api/exit/health' && request.method === 'GET') {
      return json({ ok: true, service: 'trd-exit' }, 200, origin);
    }
    if (url.pathname === '/api/exit/report' && request.method === 'GET') {
      return report(request, env, origin);
    }
    if (url.pathname === '/api/exit' && request.method === 'POST') {
      if (!originAllowed(origin)) return json({ success: false, message: 'forbidden' }, 403, origin);
      try {
        return await save(request, env, origin, ctx);
      } catch (err) {
        console.error(JSON.stringify({ event: 'form_save_failed', message: String(err && err.message || err) }));
        return json({ success: false, message: 'save_failed' }, 500, origin);
      }
    }
    return json({ success: false, message: 'not_found' }, 404, origin);
  }
};
