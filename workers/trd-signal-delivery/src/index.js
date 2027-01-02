import {
  CONSENT_TEXT, clip, clientIp, corsHeaders, e164, html, inSendWindow, json,
  mailingAddress, nowIso, nyParts, uuid, validEmail
} from './lib.js';
import { newItems, readFeed } from './feed.js';
import {
  createCheckoutSession, createPortalSession, mapStripeStatus, planFromSubscription, retrieveCheckoutSession, retrieveSubscription, verifyStripeSignature
} from './stripe.js';
import { emailReady, sendEmail } from './mail.js';
import { sendSms, smsEnabled, smsKeyword, twiml, verifyTwilioSignature } from './sms.js';
import { digestEmail, digestSms, helpSms, itemGuids, readToken, signToken, startSms, stopSms, welcomeSms } from './digest.js';
import { clearSubscriberCookie, gttfBenefitLine, readSubscriberCookie, subscriberCookie } from './session.js';

function withCors(req, env, response) {
  const headers = new Headers(response.headers);
  const extra = corsHeaders(req, env);
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(response.body, { status: response.status, headers });
}

function isAdmin(req, env) {
  const a = req.headers.get('authorization') || '';
  return !!env.ADMIN_TOKEN && a === 'Bearer ' + env.ADMIN_TOKEN;
}

async function readJson(request) {
  const text = await request.text();
  if (text.length > 8000) return { error: 'too_large' };
  try {
    const data = JSON.parse(text || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'bad_json' };
    return { data };
  } catch {
    return { error: 'bad_json' };
  }
}

async function subscriberByEmail(env, email) {
  return env.DB.prepare('SELECT * FROM subscribers WHERE email = ?').bind(email).first();
}

async function subscriberById(env, id) {
  return env.DB.prepare('SELECT * FROM subscribers WHERE id = ?').bind(id).first();
}

async function subscriberByPhone(env, phone) {
  return env.DB.prepare('SELECT * FROM subscribers WHERE phone = ?').bind(phone).first();
}

async function upsertPending(env, row) {
  const existing = await subscriberByEmail(env, row.email);
  const stamp = nowIso();
  if (existing) {
    await env.DB.prepare(
      `UPDATE subscribers SET phone = ?, sms_consent = ?, sms_consent_at = ?, consent_text = ?, consent_ip = ?,
       plan = ?, status = CASE WHEN status = 'active' THEN status ELSE 'pending' END,
       stripe_checkout_id = ?, updated_at = ? WHERE id = ?`
    ).bind(
      row.phone || existing.phone, row.sms_consent, row.sms_consent_at, row.consent_text, row.consent_ip,
      row.plan, row.stripe_checkout_id, stamp, existing.id
    ).run();
    return existing.id;
  }
  const id = uuid();
  await env.DB.prepare(
    `INSERT INTO subscribers (id, email, phone, sms_consent, sms_consent_at, consent_text, consent_ip, plan, status,
      stripe_checkout_id, email_optout, sms_optout, welcome_sms_sent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 0, 0, 0, ?, ?)`
  ).bind(
    id, row.email, row.phone || null, row.sms_consent, row.sms_consent_at, row.consent_text, row.consent_ip,
    row.plan, row.stripe_checkout_id, stamp, stamp
  ).run();
  return id;
}

async function applySubscription(env, sub, extras = {}) {
  const email = validEmail(extras.email || (sub.metadata && sub.metadata.email) || '');
  const customer = typeof sub.customer === 'string' ? sub.customer : (sub.customer && sub.customer.id) || extras.customer;
  const status = extras.status || mapStripeStatus(sub.status);
  const period = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : extras.current_period_end || null;
  const plan = planFromSubscription(env, sub) || (sub.metadata && sub.metadata.plan) || extras.plan || '';
  const phone = e164((sub.metadata && sub.metadata.phone) || extras.phone || '');
  const smsConsent = String((sub.metadata && sub.metadata.sms_consent) || extras.sms_consent || '') === '1' ? 1 : 0;
  let row = null;
  if (sub.id) row = await env.DB.prepare('SELECT * FROM subscribers WHERE stripe_subscription_id = ?').bind(sub.id).first();
  if (!row && customer) row = await env.DB.prepare('SELECT * FROM subscribers WHERE stripe_customer_id = ?').bind(customer).first();
  if (!row && email) row = await subscriberByEmail(env, email);
  const stamp = nowIso();
  if (!row) {
    if (!email) return null;
    const id = uuid();
    await env.DB.prepare(
      `INSERT INTO subscribers (id, email, phone, sms_consent, plan, status, stripe_customer_id, stripe_subscription_id,
        current_period_end, email_optout, sms_optout, welcome_sms_sent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`
    ).bind(id, email, phone || null, smsConsent, plan || 'monthly', status, customer || null, sub.id || null, period, stamp, stamp).run();
    return subscriberById(env, id);
  }
  await env.DB.prepare(
    `UPDATE subscribers SET status = ?, stripe_customer_id = COALESCE(?, stripe_customer_id),
      stripe_subscription_id = COALESCE(?, stripe_subscription_id), current_period_end = COALESCE(?, current_period_end),
      plan = CASE WHEN ? != '' THEN ? ELSE plan END, phone = COALESCE(?, phone),
      sms_consent = CASE WHEN ? = 1 THEN 1 ELSE sms_consent END, updated_at = ? WHERE id = ?`
  ).bind(status, customer || null, sub.id || null, period, plan, plan, phone || null, smsConsent, stamp, row.id).run();
  return subscriberById(env, row.id);
}

async function alreadyProcessed(env, eventId) {
  const row = await env.DB.prepare('SELECT id FROM webhook_events WHERE id = ?').bind(eventId).first();
  return !!row;
}

async function markProcessed(env, event) {
  await env.DB.prepare('INSERT OR IGNORE INTO webhook_events (id, type, processed_at) VALUES (?, ?, ?)')
    .bind(event.id, event.type, nowIso()).run();
}

async function handleCheckout(req, env) {
  const parsed = await readJson(req);
  if (parsed.error) return json({ error: parsed.error }, 400);
  const plan = parsed.data.plan === 'yearly' ? 'yearly' : parsed.data.plan === 'monthly' ? 'monthly' : '';
  const email = validEmail(parsed.data.email);
  const phone = e164(parsed.data.phone);
  const smsConsent = parsed.data.sms_consent === true || parsed.data.sms_consent === 1 || parsed.data.sms_consent === '1';
  if (!plan) return json({ error: 'choose monthly or yearly' }, 400);
  if (!email) return json({ error: 'enter a valid email' }, 400);
  if (smsConsent && !phone) return json({ error: 'add a mobile number for texts, or leave consent unchecked' }, 400);
  if (phone && !smsConsent) return json({ error: 'text consent is required to store a mobile number' }, 400);
  if (String(env.SEND_ENABLED) !== 'true' && String(env.PREVIEW_CHECKOUT || '') !== 'true') {
    // Preview default: refuse live checkout until the owner turns sending on.
    if (!env.STRIPE_SECRET_KEY) return json({ error: 'checkout is not open yet. this page is a preview.' }, 503);
  }
  try {
    const session = await createCheckoutSession(env, {
      plan,
      email,
      phone,
      smsConsent,
      consentText: smsConsent ? CONSENT_TEXT : ''
    });
    await upsertPending(env, {
      email,
      phone: smsConsent ? phone : '',
      sms_consent: smsConsent ? 1 : 0,
      sms_consent_at: smsConsent ? nowIso() : null,
      consent_text: smsConsent ? CONSENT_TEXT : null,
      consent_ip: smsConsent ? clientIp(req) : null,
      plan,
      stripe_checkout_id: session.id
    });
    return json({ url: session.url, id: session.id });
  } catch (err) {
    const msg = err && err.message === 'price_unconfigured'
      ? 'checkout is not open yet. this page is a preview.'
      : 'checkout could not start';
    return json({ error: msg }, 503);
  }
}

async function handleWebhook(req, env) {
  const payload = await req.text();
  const ok = await verifyStripeSignature(payload, req.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return json({ error: 'invalid_signature' }, 400);
  let event;
  try { event = JSON.parse(payload); } catch { return json({ error: 'bad_json' }, 400); }
  if (!event || !event.id) return json({ error: 'bad_event' }, 400);
  if (await alreadyProcessed(env, event.id)) return json({ ok: true, duplicate: true });

  const obj = event.data && event.data.object ? event.data.object : {};
  try {
    if (event.type === 'checkout.session.completed') {
      const email = validEmail(obj.customer_email || (obj.metadata && obj.metadata.email) || obj.client_reference_id);
      let sub = { id: obj.subscription, customer: obj.customer, metadata: obj.metadata || {}, status: 'active', current_period_end: null };
      if (obj.subscription && env.STRIPE_SECRET_KEY) {
        try { sub = await retrieveSubscription(env, obj.subscription); } catch { /* keep session fields */ }
      }
      await applySubscription(env, sub, {
        email,
        customer: obj.customer,
        plan: obj.metadata && obj.metadata.plan,
        phone: obj.metadata && obj.metadata.phone,
        sms_consent: obj.metadata && obj.metadata.sms_consent,
        status: 'active'
      });
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      await applySubscription(env, obj, {
        status: event.type === 'customer.subscription.deleted' ? 'canceled' : mapStripeStatus(obj.status)
      });
    } else if (event.type === 'invoice.paid') {
      const subId = typeof obj.subscription === 'string' ? obj.subscription : obj.subscription && obj.subscription.id;
      if (subId && env.STRIPE_SECRET_KEY) {
        const sub = await retrieveSubscription(env, subId);
        await applySubscription(env, sub, { status: 'active', customer: obj.customer, email: obj.customer_email });
      }
    } else if (event.type === 'invoice.payment_failed') {
      const subId = typeof obj.subscription === 'string' ? obj.subscription : obj.subscription && obj.subscription.id;
      if (subId) {
        await env.DB.prepare(`UPDATE subscribers SET status = 'past_due', updated_at = ? WHERE stripe_subscription_id = ?`)
          .bind(nowIso(), subId).run();
      }
    } else if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
      const customer = obj.customer;
      if (customer) {
        await env.DB.prepare(`UPDATE subscribers SET status = 'past_due', updated_at = ? WHERE stripe_customer_id = ?`)
          .bind(nowIso(), customer).run();
      }
    }
    await markProcessed(env, event);
    return json({ ok: true });
  } catch (err) {
    return json({ error: 'webhook_failed' }, 500);
  }
}

function withCookie(response, cookie) {
  const headers = new Headers(response.headers);
  if (cookie) headers.append('Set-Cookie', cookie);
  return new Response(response.body, { status: response.status, headers });
}

async function activeSubscriber(env, id) {
  const row = await subscriberById(env, id);
  if (!row || row.status !== 'active') return null;
  return row;
}

async function handleSubscriber(req, env) {
  const id = await readSubscriberCookie(req, env);
  const row = id ? await activeSubscriber(env, id) : null;
  const body = {
    subscriber: !!row,
    plan: row ? row.plan : null,
    gttfBenefit: gttfBenefitLine()
  };
  const res = json(body);
  if (id && !row) return withCookie(res, clearSubscriberCookie());
  return res;
}

async function handleClaim(req, env) {
  const parsed = await readJson(req);
  if (parsed.error) return json({ error: parsed.error }, 400);
  const sessionId = clip(parsed.data.session_id, 200);
  if (!sessionId || !env.STRIPE_SECRET_KEY) return json({ subscriber: false }, 400);
  try {
    const session = await retrieveCheckoutSession(env, sessionId);
    const paid = session && (session.payment_status === 'paid' || session.status === 'complete');
    if (!paid) return json({ subscriber: false }, 400);
    const email = validEmail(session.customer_email || (session.metadata && session.metadata.email) || session.client_reference_id);
    let row = email ? await subscriberByEmail(env, email) : null;
    if ((!row || row.status !== 'active') && session.subscription && env.STRIPE_SECRET_KEY) {
      const sub = await retrieveSubscription(env, session.subscription);
      row = await applySubscription(env, sub, {
        email,
        customer: session.customer,
        status: 'active'
      });
    }
    if (!row || row.status !== 'active') return json({ subscriber: false }, 409);
    return withCookie(json({ subscriber: true, plan: row.plan }), await subscriberCookie(env, row.id));
  } catch {
    return json({ subscriber: false }, 400);
  }
}

async function handleLogin(req, env) {
  const parsed = await readJson(req);
  if (parsed.error) return json({ error: parsed.error }, 400);
  const email = validEmail(parsed.data.email);
  const generic = { message: 'if that email is on file, a sign-in link is on the way.' };
  if (!email) return json({ error: 'enter a valid email' }, 400);
  const row = await subscriberByEmail(env, email);
  if (!row || row.status !== 'active') return json(generic);
  if (String(env.SEND_ENABLED) !== 'true' || !emailReady(env)) return json(generic);
  try {
    const token = await signToken(env, row.id, 'login');
    const site = env.SITE || 'https://therubberduck.net';
    const link = site + '/api/signal-delivery/login/claim?token=' + encodeURIComponent(token);
    await sendEmail(env, {
      to: email,
      subject: 'THE SIGNAL: sign in on this browser',
      text: 'open this link to sign in: ' + link + '\n\n' + mailingAddress(env),
      html: '<p><a href="' + link + '">sign in for THE SIGNAL subscriber benefits</a></p><p>' + mailingAddress(env) + '</p>',
      headers: {}
    });
  } catch { /* generic reply either way */ }
  return json(generic);
}

async function handleLoginClaim(req, env) {
  const url = new URL(req.url);
  const id = await readToken(env, url.searchParams.get('token') || '', 'login');
  const row = id ? await activeSubscriber(env, id) : null;
  const site = env.SITE || 'https://therubberduck.net';
  if (!row) return html('<p>that sign-in link is not valid.</p>', 400);
  const res = Response.redirect(site + '/gttf/', 302);
  return withCookie(res, await subscriberCookie(env, row.id));
}

async function handleManage(req, env) {
  const parsed = await readJson(req);
  if (parsed.error) return json({ error: parsed.error }, 400);
  const email = validEmail(parsed.data.email);
  const generic = { message: 'if that email is on file, a manage link is on the way.' };
  if (!email) return json({ error: 'enter a valid email' }, 400);
  const row = await subscriberByEmail(env, email);
  if (!row || !row.stripe_customer_id) return json(generic);
  try {
    const portal = await createPortalSession(env, row.stripe_customer_id);
    if (emailReady(env) && String(env.SEND_ENABLED) === 'true') {
      const site = env.SITE || 'https://therubberduck.net';
      await sendEmail(env, {
        to: email,
        subject: 'THE SIGNAL: manage your delivery subscription',
        text: 'manage or cancel: ' + portal.url + '\n\n' + mailingAddress(env),
        html: '<p><a href="' + portal.url + '">manage or cancel THE SIGNAL delivery</a></p><p>' + mailingAddress(env) + '</p>',
        headers: {}
      });
    }
    return json(generic);
  } catch {
    return json(generic);
  }
}

async function handleUnsubscribe(req, env) {
  const url = new URL(req.url);
  const token = url.searchParams.get('token') || '';
  const id = await readToken(env, token, 'unsub');
  if (!id) return html('<p>that unsubscribe link is not valid.</p>', 400);
  await env.DB.prepare('UPDATE subscribers SET email_optout = 1, updated_at = ? WHERE id = ?').bind(nowIso(), id).run();
  if (req.method === 'POST') return json({ ok: true });
  return html('<!doctype html><meta charset="utf-8"><title>unsubscribed</title><body style="background:#0C1020;color:#F6F1E4;font-family:Georgia,serif;padding:32px"><p>you are unsubscribed from THE SIGNAL delivery email.</p><p>THE SIGNAL stays free on the site. <a href="https://therubberduck.net/newsroom.html" style="color:#E4C98A">read it here</a>.</p></body>');
}

async function handleSmsInbound(req, env) {
  const form = await req.formData();
  const params = {};
  for (const [k, v] of form.entries()) params[k] = String(v);
  const valid = await verifyTwilioSignature(env, req, params);
  if (!valid && String(env.SMS_SKIP_SIGNATURE || '') !== 'true') {
    return new Response('invalid signature', { status: 403 });
  }
  const phone = e164(params.From);
  const keyword = smsKeyword(params.Body);
  const row = phone ? await subscriberByPhone(env, phone) : null;
  let reply = helpSms();
  if (keyword === 'stop') {
    if (row) await env.DB.prepare('UPDATE subscribers SET sms_optout = 1, updated_at = ? WHERE id = ?').bind(nowIso(), row.id).run();
    reply = stopSms();
  } else if (keyword === 'start') {
    if (row) await env.DB.prepare('UPDATE subscribers SET sms_optout = 0, sms_consent = 1, updated_at = ? WHERE id = ?').bind(nowIso(), row.id).run();
    reply = startSms();
  } else if (keyword === 'help') {
    reply = helpSms();
  }
  return new Response(twiml(reply), { headers: { 'content-type': 'text/xml; charset=utf-8' } });
}

async function deliveredSet(env) {
  const rows = await env.DB.prepare('SELECT guid FROM delivered_items').all();
  return new Set((rows.results || []).map((r) => r.guid));
}

async function alreadySent(env, sendDate, channel, subscriberId, guids) {
  const row = await env.DB.prepare(
    'SELECT id FROM sends WHERE send_date = ? AND channel = ? AND subscriber_id = ? AND item_guids = ?'
  ).bind(sendDate, channel, subscriberId, guids).first();
  return !!row;
}

async function logSend(env, sendDate, channel, subscriberId, guids, status) {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO sends (id, send_date, channel, subscriber_id, item_guids, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(uuid(), sendDate, channel, subscriberId, guids, status, nowIso()).run();
}

export async function buildPreview(env) {
  const items = await readFeed(env);
  const delivered = await deliveredSet(env);
  const fresh = newItems(items, delivered);
  return {
    sendEnabled: String(env.SEND_ENABLED) === 'true',
    smsEnabled: smsEnabled(env),
    mailingAddressSet: emailReady(env),
    newCount: fresh.length,
    skip: fresh.length === 0,
    items: fresh.map((item) => ({ title: item.title, link: item.link, guid: item.guid, pubDate: item.pubDate })),
    email: fresh.length ? digestEmail({
      items: fresh,
      unsubscribeUrl: (env.SITE || 'https://therubberduck.net') + '/api/signal-delivery/unsubscribe?token=preview',
      manageUrl: (env.SITE || 'https://therubberduck.net') + '/signal-delivery/',
      address: mailingAddress(env) || '(mailing address not set)',
      site: env.SITE || 'https://therubberduck.net'
    }) : null,
    sms: fresh.length ? digestSms(fresh) : null
  };
}

export async function runDailySend(env, { force = false, dryRun = false } = {}) {
  const stamp = new Date();
  if (!force && !inSendWindow(stamp)) {
    return { skipped: true, reason: 'outside_send_window' };
  }
  const { date } = nyParts(stamp);
  const items = await readFeed(env);
  const delivered = await deliveredSet(env);
  const baseline = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind('feed_baseline').first();
  if (!baseline) {
    for (const item of items) {
      await env.DB.prepare('INSERT OR IGNORE INTO delivered_items (guid, delivered_at) VALUES (?, ?)').bind(item.guid, nowIso()).run();
    }
    await env.DB.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind('feed_baseline', nowIso()).run();
    await env.DB.prepare(
      'INSERT INTO send_runs (id, send_date, item_guids, skipped, skip_reason, email_sent, sms_sent, created_at) VALUES (?, ?, ?, 1, ?, 0, 0, ?)'
    ).bind(uuid(), date, '', 'baseline', nowIso()).run();
    return { skipped: true, reason: 'baseline', counted: items.length };
  }
  const fresh = newItems(items, delivered);
  if (!fresh.length) {
    await env.DB.prepare(
      'INSERT INTO send_runs (id, send_date, item_guids, skipped, skip_reason, email_sent, sms_sent, created_at) VALUES (?, ?, ?, 1, ?, 0, 0, ?)'
    ).bind(uuid(), date, '', 'nothing_new', nowIso()).run();
    return { skipped: true, reason: 'nothing_new' };
  }
  if (!emailReady(env)) {
    return { skipped: true, reason: 'mailing_address_required', items: fresh.length };
  }
  const live = String(env.SEND_ENABLED) === 'true' && !dryRun;
  const guids = itemGuids(fresh);
  const site = env.SITE || 'https://therubberduck.net';
  const address = mailingAddress(env);
  const subs = await env.DB.prepare(
    `SELECT * FROM subscribers WHERE status = 'active' AND email_optout = 0`
  ).all();
  let emailSent = 0;
  let smsSent = 0;
  for (const sub of subs.results || []) {
    const unsub = site + '/api/signal-delivery/unsubscribe?token=' + encodeURIComponent(await signToken(env, sub.id, 'unsub'));
    let manageUrl = site + '/signal-delivery/';
    if (sub.stripe_customer_id && env.STRIPE_SECRET_KEY && live) {
      try {
        const portal = await createPortalSession(env, sub.stripe_customer_id);
        if (portal && portal.url) manageUrl = portal.url;
      } catch { /* keep page link */ }
    }
    const mail = digestEmail({ items: fresh, unsubscribeUrl: unsub, manageUrl, address, site });
    if (!(await alreadySent(env, date, 'email', sub.id, guids))) {
      if (live) {
        await sendEmail(env, {
          to: sub.email,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          headers: {
            'List-Unsubscribe': '<' + unsub + '>',
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
          }
        });
      }
      await logSend(env, date, 'email', sub.id, guids, live ? 'sent' : 'dry_run');
      emailSent++;
    }
    const canSms = smsEnabled(env) && sub.sms_consent && !sub.sms_optout && sub.phone;
    if (canSms && !(await alreadySent(env, date, 'sms', sub.id, guids))) {
      if (live) {
        if (!sub.welcome_sms_sent) {
          await sendSms(env, sub.phone, welcomeSms());
          await env.DB.prepare('UPDATE subscribers SET welcome_sms_sent = 1, updated_at = ? WHERE id = ?').bind(nowIso(), sub.id).run();
        }
        await sendSms(env, sub.phone, digestSms(fresh));
      }
      await logSend(env, date, 'sms', sub.id, guids, live ? 'sent' : 'dry_run');
      smsSent++;
    }
  }
  if (live) {
    for (const item of fresh) {
      await env.DB.prepare('INSERT OR IGNORE INTO delivered_items (guid, delivered_at) VALUES (?, ?)').bind(item.guid, nowIso()).run();
    }
  }
  await env.DB.prepare(
    'INSERT INTO send_runs (id, send_date, item_guids, skipped, skip_reason, email_sent, sms_sent, created_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?)'
  ).bind(uuid(), date, guids, live ? null : 'dry_run', emailSent, smsSent, nowIso()).run();
  return { skipped: false, live, emailSent, smsSent, items: fresh.length };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (req.method === 'OPTIONS') return withCors(req, env, new Response(null, { status: 204 }));

    try {
      if (path === '/api/signal-delivery/health' && req.method === 'GET') {
        return withCors(req, env, json({
          ok: true,
          service: 'trd-signal-delivery',
          sendEnabled: String(env.SEND_ENABLED) === 'true',
          smsEnabled: smsEnabled(env),
          mailingAddressSet: emailReady(env),
          gttfBenefit: gttfBenefitLine()
        }));
      }
      if (path === '/api/signal-delivery/checkout' && req.method === 'POST') {
        return withCors(req, env, await handleCheckout(req, env));
      }
      if (path === '/api/signal-delivery/webhook' && req.method === 'POST') {
        return handleWebhook(req, env);
      }
      if (path === '/api/signal-delivery/manage' && req.method === 'POST') {
        return withCors(req, env, await handleManage(req, env));
      }
      if (path === '/api/signal-delivery/subscriber' && req.method === 'GET') {
        return withCors(req, env, await handleSubscriber(req, env));
      }
      if (path === '/api/signal-delivery/claim' && req.method === 'POST') {
        return withCors(req, env, await handleClaim(req, env));
      }
      if (path === '/api/signal-delivery/login' && req.method === 'POST') {
        return withCors(req, env, await handleLogin(req, env));
      }
      if (path === '/api/signal-delivery/login/claim' && req.method === 'GET') {
        return handleLoginClaim(req, env);
      }
      if (path === '/api/signal-delivery/unsubscribe' && (req.method === 'GET' || req.method === 'POST')) {
        return handleUnsubscribe(req, env);
      }
      if (path === '/api/signal-delivery/sms/inbound' && req.method === 'POST') {
        return handleSmsInbound(req, env);
      }
      if (path === '/api/signal-delivery/admin/preview' && req.method === 'GET') {
        if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);
        return json(await buildPreview(env));
      }
      if (path === '/api/signal-delivery/admin/send' && req.method === 'POST') {
        if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);
        return json(await runDailySend(env, { force: true, dryRun: true }));
      }
      return json({ error: 'not_found' }, 404);
    } catch (err) {
      return json({ error: 'server_error' }, 500);
    }
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runDailySend(env).catch((err) => {
      console.log(JSON.stringify({ at: nowIso(), event: 'daily_send_failed', error: String(err && err.message || err) }));
    }));
  }
};
