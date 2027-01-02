import { clip, timingSafeEqual } from './lib.js';

export function smsEnabled(env) {
  return String(env.SMS_ENABLED || '').toLowerCase() === 'true';
}

export async function sendSms(env, to, body) {
  if (!smsEnabled(env)) return { skipped: true, reason: 'sms_disabled' };
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_FROM_NUMBER) {
    throw new Error('twilio_unconfigured');
  }
  const url = 'https://api.twilio.com/2010-04-01/Accounts/' + encodeURIComponent(env.TWILIO_ACCOUNT_SID) + '/Messages.json';
  const auth = btoa(env.TWILIO_ACCOUNT_SID + ':' + env.TWILIO_AUTH_TOKEN);
  const form = new URLSearchParams({
    To: to,
    From: env.TWILIO_FROM_NUMBER,
    Body: clip(body, 320)
  });
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + auth,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: form.toString()
  });
  if (!res.ok) throw new Error('twilio_send_failed');
  return res.json();
}

export async function verifyTwilioSignature(env, request, params) {
  const token = env.TWILIO_AUTH_TOKEN;
  const header = request.headers.get('X-Twilio-Signature') || '';
  if (!token || !header) return false;
  const url = request.url;
  const keys = Object.keys(params).sort();
  let data = url;
  for (const key of keys) data += key + params[key];
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(token),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(data));
  const expected = btoa(String.fromCharCode(...new Uint8Array(sig)));
  return timingSafeEqual(expected, header);
}

export function smsKeyword(body) {
  const word = clip(body, 40).toUpperCase().replace(/[^A-Z]/g, '');
  if (['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'].includes(word)) return 'stop';
  if (['START', 'UNSTOP', 'YES'].includes(word)) return 'start';
  if (['HELP', 'INFO'].includes(word)) return 'help';
  return '';
}

export function twiml(message) {
  const safe = String(message || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return '<?xml version="1.0" encoding="UTF-8"?><Response><Message>' + safe + '</Message></Response>';
}
