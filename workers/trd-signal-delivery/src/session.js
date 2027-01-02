import { hmacHex, timingSafeEqual } from './lib.js';

const COOKIE = 'trd_signal_sub';
const MAX_AGE = 60 * 60 * 24 * 30;

function secret(env) {
  return env.UNSUBSCRIBE_SECRET || env.ADMIN_TOKEN || '';
}

export async function signSession(env, subscriberId, exp) {
  const key = secret(env);
  if (!key) throw new Error('token_secret_missing');
  const payload = subscriberId + '.' + exp;
  const sig = await hmacHex(key, 'sess.' + payload);
  return payload + '.' + sig;
}

export async function readSession(env, token) {
  const key = secret(env);
  const parts = String(token || '').split('.');
  if (!key || parts.length !== 3) return '';
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return '';
  const payload = parts[0] + '.' + parts[1];
  const sig = await hmacHex(key, 'sess.' + payload);
  if (!timingSafeEqual(sig, parts[2])) return '';
  return parts[0];
}

export function readCookie(request) {
  const raw = request.headers.get('Cookie') || '';
  const parts = raw.split(';');
  for (const part of parts) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    if (part.slice(0, i).trim() === COOKIE) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return '';
}

export async function readSubscriberCookie(request, env) {
  return readSession(env, readCookie(request));
}

export async function subscriberCookie(env, subscriberId) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const value = await signSession(env, subscriberId, exp);
  return COOKIE + '=' + encodeURIComponent(value) + '; Path=/; Max-Age=' + MAX_AGE + '; Secure; HttpOnly; SameSite=Lax';
}

export function clearSubscriberCookie() {
  return COOKIE + '=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax';
}

export function gttfBenefitLine() {
  return 'The GTTF tracker stays free for everyone, limited time through Jan 28, 2027 unless the task force is extended';
}
