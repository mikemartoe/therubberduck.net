import { mailingAddress } from './lib.js';

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const DEFAULT_FROM_EMAIL = 'therubberduk@gmail.com';
const DEFAULT_FROM_NAME = 'The Rubber Duck - THE SIGNAL';

let cachedToken = { value: '', exp: 0 };

export function fromEmail(env) {
  return String(env.FROM_EMAIL || DEFAULT_FROM_EMAIL).trim() || DEFAULT_FROM_EMAIL;
}

export function fromName(env) {
  return String(env.FROM_NAME || DEFAULT_FROM_NAME).trim() || DEFAULT_FROM_NAME;
}

export function gmailConfigured(env) {
  return !!(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN);
}

export function emailReady(env) {
  return !!mailingAddress(env) && gmailConfigured(env);
}

function encodeHeader(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function b64url(bytes) {
  let bin = '';
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function utf8(text) {
  return new TextEncoder().encode(String(text || ''));
}

export function rfc2822(env, message) {
  const from = encodeHeader(fromName(env)) + ' <' + encodeHeader(fromEmail(env)) + '>';
  const boundary = 'trd_signal_' + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const headers = [
    'From: ' + from,
    'To: ' + encodeHeader(message.to),
    'Subject: ' + encodeHeader(message.subject),
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' + boundary + '"'
  ];
  const extra = message.headers || {};
  for (const [k, v] of Object.entries(extra)) {
    if (!k || v == null) continue;
    headers.push(encodeHeader(k) + ': ' + encodeHeader(v));
  }
  const text = String(message.text || '');
  const html = String(message.html || '');
  return headers.join('\r\n') + '\r\n\r\n' +
    '--' + boundary + '\r\n' +
    'Content-Type: text/plain; charset="UTF-8"\r\n' +
    'Content-Transfer-Encoding: 8bit\r\n\r\n' +
    text + '\r\n' +
    '--' + boundary + '\r\n' +
    'Content-Type: text/html; charset="UTF-8"\r\n' +
    'Content-Transfer-Encoding: 8bit\r\n\r\n' +
    html + '\r\n' +
    '--' + boundary + '--\r\n';
}

async function refreshAccessToken(env) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken.value && cachedToken.exp > now + 60) return cachedToken.value;
  const body = new URLSearchParams({
    client_id: env.GMAIL_CLIENT_ID,
    client_secret: env.GMAIL_CLIENT_SECRET,
    refresh_token: env.GMAIL_REFRESH_TOKEN,
    grant_type: 'refresh_token'
  });
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error('gmail_token_failed');
  cachedToken = {
    value: data.access_token,
    exp: now + Number(data.expires_in || 3500)
  };
  return cachedToken.value;
}

export function resetGmailTokenCache() {
  cachedToken = { value: '', exp: 0 };
}

export async function sendEmail(env, message) {
  if (!mailingAddress(env)) {
    const err = new Error('mailing_address_required');
    err.code = 'mailing_address_required';
    throw err;
  }
  if (!gmailConfigured(env)) {
    const err = new Error('gmail_unconfigured');
    err.code = 'gmail_unconfigured';
    throw err;
  }
  const token = await refreshAccessToken(env);
  const raw = b64url(utf8(rfc2822(env, message)));
  const res = await fetch(SEND_URL, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ raw })
  });
  if (!res.ok) throw new Error('gmail_send_failed');
  return res.json();
}
