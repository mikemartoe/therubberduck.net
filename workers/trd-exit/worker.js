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
    'Cache-Control': 'no-store'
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

function preserveFields(src) {
  const fields = {};
  for (const [key, value] of Object.entries(src)) {
    if (key === '_honey' || key === 'type') continue;
    if (value == null) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      fields[key] = clip(value, fieldLimit(key));
    }
  }
  return fields;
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
  const row = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    type,
    fields,
    ...fields
  };
  await env.EXIT.put('sub:' + type + ':' + row.at + ':' + row.id, JSON.stringify(row));
  console.log(JSON.stringify({ event: 'form_saved', id: row.id, type }));
  if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(notify(env, row));
  else notify(env, row);
  return json({ success: true, id: row.id, type }, 200, origin);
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
      if (!originAllowed(origin)) return new Response(null, { status: 403 });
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
