export const CONSENT_TEXT =
  'I agree to receive recurring automated daily text messages from THE SIGNAL by The Rubber Duck at the mobile number provided. Message frequency is daily, and texts go out only when THE SIGNAL publishes a new dispatch. Msg & data rates may apply. Reply STOP to cancel, HELP for help. Consent is not a condition of purchase.';

export const te = new TextEncoder();

export function clip(value, n) {
  return String(value == null ? '' : value).trim().slice(0, n);
}

export function json(data, status, extra) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...(extra || {})
    }
  });
}

export function html(body, status) {
  return new Response(body, {
    status: status || 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
  });
}

export function corsHeaders(req, env) {
  const origin = req.headers.get('origin') || '';
  const allow = String(env.ALLOWED_ORIGINS || 'https://therubberduck.net,https://www.therubberduck.net')
    .split(',')
    .map((s) => s.trim());
  const headers = { Vary: 'Origin' };
  if (allow.includes(origin) || origin === 'http://localhost:8787' || origin.startsWith('http://127.0.0.1')) {
    headers['Access-Control-Allow-Origin'] = origin || 'https://therubberduck.net';
    headers['Access-Control-Allow-Methods'] = 'GET,POST,OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'content-type, authorization';
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';
}

export function validEmail(value) {
  const email = clip(value, 180).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : '';
}

export function e164(value) {
  const raw = clip(value, 32);
  if (!raw) return '';
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^\+1\d{10}$/.test(digits)) return digits;
  if (/^1\d{10}$/.test(digits)) return '+' + digits;
  if (/^\d{10}$/.test(digits)) return '+1' + digits;
  return '';
}

export function nyParts(d = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(d).map((x) => [x.type, x.value])
  );
  return {
    date: parts.year + '-' + parts.month + '-' + parts.day,
    hour: Number(parts.hour),
    minute: Number(parts.minute)
  };
}

export function inSendWindow(d = new Date()) {
  const { hour, minute } = nyParts(d);
  if (hour < 8) return false;
  if (hour > 12) return false;
  if (hour === 12 && minute > 30) return false;
  return true;
}

export const MONEY_LINE =
  'therubberduck.net is always free, with no paywalls. Viewing and downloads stay free. Only premium tools cost money, because of what they cost to run.';

export async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', te.encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', te.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, te.encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqual(a, b) {
  const aa = String(a || '');
  const bb = String(b || '');
  if (aa.length !== bb.length) return false;
  let out = 0;
  for (let i = 0; i < aa.length; i++) out |= aa.charCodeAt(i) ^ bb.charCodeAt(i);
  return out === 0;
}

export function randomLetters(n) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz';
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  let out = '';
  for (let i = 0; i < n; i++) out += alphabet[bytes[i] % 26];
  return out;
}

export function mailingAddress(env) {
  return clip(env.MAILING_ADDRESS, 300);
}

export function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function nowIso() {
  return new Date().toISOString();
}

export function uuid() {
  return crypto.randomUUID();
}
