import { mailingAddress } from './lib.js';

export function emailReady(env) {
  return !!mailingAddress(env);
}

async function sendCloudflare(env, message) {
  if (!env.EMAIL || typeof env.EMAIL.send !== 'function') throw new Error('email_binding_missing');
  return env.EMAIL.send({
    to: message.to,
    from: { email: env.FROM_EMAIL || 'signal@therubberduck.net', name: env.FROM_NAME || 'THE SIGNAL' },
    subject: message.subject,
    html: message.html,
    text: message.text,
    headers: message.headers || {}
  });
}

async function sendResend(env, message) {
  if (!env.RESEND_API_KEY) throw new Error('resend_unconfigured');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.RESEND_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from: (env.FROM_NAME || 'THE SIGNAL') + ' <' + (env.FROM_EMAIL || 'signal@therubberduck.net') + '>',
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
      headers: message.headers || {}
    })
  });
  if (!res.ok) throw new Error('resend_failed');
  return res.json();
}

export async function sendEmail(env, message) {
  if (!emailReady(env)) {
    const err = new Error('mailing_address_required');
    err.code = 'mailing_address_required';
    throw err;
  }
  const provider = String(env.EMAIL_PROVIDER || 'cloudflare').toLowerCase();
  if (provider === 'resend') return sendResend(env, message);
  return sendCloudflare(env, message);
}
