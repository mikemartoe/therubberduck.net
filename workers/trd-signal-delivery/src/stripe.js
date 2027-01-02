import { randomLetters, timingSafeEqual } from './lib.js';

const STRIPE_VERSION = '2026-12-16.endive';

export function stripeForm(obj) {
  const params = new URLSearchParams();
  function walk(value, key) {
    if (value == null || value === '') return;
    if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, key + '[' + i + ']'));
    } else if (typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, key ? key + '[' + k + ']' : k);
    } else {
      params.append(key, String(value));
    }
  }
  walk(obj, '');
  return params;
}

export async function stripeRequest(env, method, path, body) {
  if (!env.STRIPE_SECRET_KEY) throw new Error('stripe_unconfigured');
  const headers = {
    Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY,
    'Stripe-Version': STRIPE_VERSION
  };
  const init = { method, headers };
  if (body) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    init.body = stripeForm(body).toString();
  }
  const res = await fetch('https://api.stripe.com' + path, init);
  const data = await res.json();
  if (!res.ok) {
    const err = new Error((data && data.error && data.error.message) || 'stripe_error');
    err.status = res.status;
    throw err;
  }
  return data;
}

export function planFromPriceId(env, priceId) {
  const id = String(priceId || '');
  if (id && env.STRIPE_PRICE_YEARLY && id === env.STRIPE_PRICE_YEARLY) return 'yearly';
  if (id && env.STRIPE_PRICE_MONTHLY && id === env.STRIPE_PRICE_MONTHLY) return 'monthly';
  return '';
}

export function planFromSubscription(env, sub) {
  const item = sub && sub.items && sub.items.data && sub.items.data[0];
  const price = item && item.price;
  const priceId = typeof price === 'string' ? price : price && price.id;
  return planFromPriceId(env, priceId);
}

export async function createCheckoutSession(env, { plan, email, phone, smsConsent, consentText }) {
  const price = plan === 'yearly' ? env.STRIPE_PRICE_YEARLY : env.STRIPE_PRICE_MONTHLY;
  if (!price) throw new Error('price_unconfigured');
  const site = env.SITE || 'https://therubberduck.net';
  return stripeRequest(env, 'POST', '/v1/checkout/sessions', {
    mode: 'subscription',
    customer_email: email,
    client_reference_id: email,
    success_url: site + '/signal-delivery/thanks/?session_id={CHECKOUT_SESSION_ID}',
    cancel_url: site + '/signal-delivery/',
    line_items: [{ price, quantity: 1 }],
    metadata: {
      plan,
      email,
      phone: phone || '',
      sms_consent: smsConsent ? '1' : '0',
      consent_text: consentText || ''
    },
    subscription_data: {
      metadata: {
        plan,
        email,
        phone: phone || '',
        sms_consent: smsConsent ? '1' : '0'
      }
    },
    integration_identifier: 'trd_signal_delivery_' + randomLetters(8)
  });
}

export async function createPortalSession(env, customerId) {
  const site = env.SITE || 'https://therubberduck.net';
  return stripeRequest(env, 'POST', '/v1/billing_portal/sessions', {
    customer: customerId,
    return_url: site + '/signal-delivery/'
  });
}

export async function retrieveSubscription(env, id) {
  return stripeRequest(env, 'GET', '/v1/subscriptions/' + encodeURIComponent(id));
}

export async function retrieveCheckoutSession(env, id) {
  return stripeRequest(env, 'GET', '/v1/checkout/sessions/' + encodeURIComponent(id));
}

export async function verifyStripeSignature(payload, header, secret, nowSec) {
  if (!header || !secret) return false;
  const parts = {};
  for (const piece of String(header).split(',')) {
    const i = piece.indexOf('=');
    if (i === -1) continue;
    const k = piece.slice(0, i).trim();
    const v = piece.slice(i + 1).trim();
    if (!parts[k]) parts[k] = [];
    parts[k].push(v);
  }
  const timestamp = (parts.t && parts.t[0]) || '';
  const signatures = parts.v1 || [];
  if (!timestamp || !signatures.length) return false;
  const age = Math.abs((nowSec || Math.floor(Date.now() / 1000)) - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + '.' + payload));
  const hex = [...new Uint8Array(signed)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return signatures.some((sig) => timingSafeEqual(sig, hex));
}

export function mapStripeStatus(status) {
  if (status === 'active' || status === 'trialing') return 'active';
  if (status === 'past_due' || status === 'unpaid') return 'past_due';
  if (status === 'canceled' || status === 'incomplete_expired') return 'canceled';
  return status || 'pending';
}
