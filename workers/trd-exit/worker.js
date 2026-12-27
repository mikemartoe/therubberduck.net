/* Same-origin store for Form TRD-EXIT-01 (Visitor Debriefing).
   POST /api/exit  JSON from assets/trd/exit-interview.js
   GET  /api/exit/health
   GET  /api/exit/report  Authorization: Bearer <EXIT_READ_TOKEN>
   Browser posts used to go to FormSubmit.co; that host now answers the CORS
   preflight with a Cloudflare challenge, so the page could not save. */

const ALLOWED_ORIGINS = new Set([
  'https://therubberduck.net',
  'https://www.therubberduck.net'
]);
const MAX_BODY = 8000;
const MAX_PER_IP_HOUR = 20;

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

async function save(request, env, origin) {
  if (await rateLimited(env, request)) {
    console.log(JSON.stringify({ event: 'exit_rate_limited' }));
    return json({ success: false, message: 'rate_limited' }, 429, origin);
  }
  const parsed = await readBody(request);
  if (parsed.error) return json({ success: false, message: parsed.error }, parsed.error === 'too_large' ? 413 : 400, origin);
  const src = parsed.data;
  if (clip(src._honey, 80)) {
    return json({ success: true }, 200, origin);
  }
  const row = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    brought: clip(src.brought, 80) || '(not given)',
    found: clip(src.found, 80) || '(not given)',
    rating: clip(src.rating, 20) || '(not given)',
    review: clip(src.review, 280) || '(not given)',
    name: clip(src.name, 60) || '(not given)',
    public_ok: clip(src.public_ok, 8) === 'yes' ? 'yes' : 'no',
    page: clip(src.page, 400)
  };
  await env.EXIT.put('sub:' + row.at + ':' + row.id, JSON.stringify(row));
  console.log(JSON.stringify({ event: 'exit_saved', id: row.id }));
  return json({ success: true, id: row.id }, 200, origin);
}

async function report(request, env, origin) {
  const token = env.EXIT_READ_TOKEN || '';
  const auth = request.headers.get('Authorization') || '';
  if (!token || auth !== 'Bearer ' + token) {
    return json({ success: false, message: 'unauthorized' }, 401, origin);
  }
  const listed = await env.EXIT.list({ prefix: 'sub:', limit: 1000 });
  const rows = [];
  for (const key of listed.keys) {
    const raw = await env.EXIT.get(key.name);
    if (!raw) continue;
    try { rows.push(JSON.parse(raw)); } catch { /* skip bad rows */ }
  }
  rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return json({ success: true, count: rows.length, submissions: rows }, 200, origin);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') {
      if (origin && !ALLOWED_ORIGINS.has(origin) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return new Response(null, { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin || 'https://therubberduck.net') });
    }
    if (url.pathname === '/api/exit/health' && request.method === 'GET') {
      return json({ ok: true, service: 'trd-exit' }, 200, origin);
    }
    if (url.pathname === '/api/exit/report' && request.method === 'GET') {
      return report(request, env, origin);
    }
    if (url.pathname === '/api/exit' && request.method === 'POST') {
      if (origin && !ALLOWED_ORIGINS.has(origin) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return json({ success: false, message: 'forbidden' }, 403, origin);
      }
      try {
        return await save(request, env, origin);
      } catch (err) {
        console.error(JSON.stringify({ event: 'exit_save_failed', message: String(err && err.message || err) }));
        return json({ success: false, message: 'save_failed' }, 500, origin);
      }
    }
    return json({ success: false, message: 'not_found' }, 404, origin);
  }
};
