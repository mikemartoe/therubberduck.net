import {
  CONSENT_TEXT, MONEY_LINE, clip, clientIp, corsHeaders, e164, html, inSendWindow, json,
  mailingAddress, nowIso, nyParts, timingSafeEqual, uuid, validEmail
} from './lib.js';
import { newItems, readFeed, readGttfTracker } from './feed.js';
import {
  createCheckoutSession, createPortalSession, findCustomerByEmail, invoiceSubscriptionId,
  mapStripeStatus, planFromSubscription, retrieveCheckoutSession, retrieveSubscription,
  subscriptionIsSignal, verifyStripeSignature
} from './stripe.js';
import { emailReady, sendEmail } from './mail.js';
import { sendSms, smsEnabled, smsKeyword, twiml, verifyTwilioSignature } from './sms.js';
import { digestEmail, digestSms, helpSms, itemGuids, readToken, signToken, startSms, stopSms, welcomeSms } from './digest.js';
import { clearSubscriberCookie, gttfBenefitLine, readSubscriberCookie, subscriberCookie } from './session.js';

const DAILY_BATCH_SIZE = 20;
const GMAIL_DAILY_CAP = 450;

function withCors(req, env, response) {
  const headers = new Headers(response.headers);
  const extra = corsHeaders(req, env);
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  return new Response(response.body, { status: response.status, headers });
}

function bearer(req) {
  const a = req.headers.get('authorization') || '';
  return a.startsWith('Bearer ') ? a.slice(7) : '';
}

function secretMatch(got, expected) {
  return !!expected && timingSafeEqual(got, expected);
}

function isAdmin(req, env) {
  return secretMatch(bearer(req), env.ADMIN_TOKEN || '');
}

function isCronCaller(req, env) {
  const token = bearer(req);
  return secretMatch(token, env.CRON_SECRET || '') || secretMatch(token, env.ADMIN_TOKEN || '');
}

function sendEnabled(env) {
  return String(env.SEND_ENABLED) === 'true';
}

function batchSize(env) {
  const n = Number(env.DAILY_BATCH_SIZE || DAILY_BATCH_SIZE);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 30) : DAILY_BATCH_SIZE;
}

function gmailCap(env) {
  const n = Number(env.GMAIL_DAILY_CAP || GMAIL_DAILY_CAP);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : GMAIL_DAILY_CAP;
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

async function metaGet(env, key) {
  const row = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first();
  return row ? row.value : '';
}

async function metaSet(env, key, value) {
  await env.DB.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind(key, String(value)).run();
}

async function gmailSentToday(env, date) {
  return Number(await metaGet(env, 'gmail_sent_' + date) || 0) || 0;
}

async function bumpGmailSent(env, date) {
  const next = (await gmailSentToday(env, date)) + 1;
  await metaSet(env, 'gmail_sent_' + date, next);
  return next;
}

async function logGmailOverflow(env, date, leftover) {
  const prev = Number(await metaGet(env, 'gmail_overflow_' + date) || 0) || 0;
  await metaSet(env, 'gmail_overflow_' + date, prev + leftover);
  console.log(JSON.stringify({
    at: nowIso(),
    event: 'gmail_daily_cap',
    date,
    leftover,
    cap: gmailCap(env)
  }));
}

async function sendCountedEmail(env, date, message) {
  const cap = gmailCap(env);
  const sent = await gmailSentToday(env, date);
  if (sent >= cap) {
    await logGmailOverflow(env, date, 1);
    const err = new Error('gmail_daily_cap');
    err.code = 'gmail_daily_cap';
    throw err;
  }
  const result = await sendEmail(env, message);
  await bumpGmailSent(env, date);
  return result;
}

async function applySubscription(env, sub, extras = {}) {
  if (!subscriptionIsSignal(env, sub) && extras.requireSignal !== false) {
    if (env.STRIPE_PRICE_MONTHLY || env.STRIPE_PRICE_YEARLY) return null;
  }
  const email = validEmail(extras.email || (sub.metadata && sub.metadata.email) || '');
  const customer = typeof sub.customer === 'string' ? sub.customer : (sub.customer && sub.customer.id) || extras.customer;
  const status = extras.status || mapStripeStatus(sub.status);
  const period = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : extras.current_period_end || null;
  const plan = planFromSubscription(env, sub) || (sub.metadata && sub.metadata.plan) || extras.plan || '';
  const phone = e164((sub.metadata && sub.metadata.phone) || extras.phone || '');
  const smsConsent = String((sub.metadata && sub.metadata.sms_consent) || extras.sms_consent || '') === '1' ? 1 : 0;
  const consentText = (sub.metadata && sub.metadata.consent_text) || extras.consent_text || null;
  let row = null;
  if (sub.id) row = await env.DB.prepare('SELECT * FROM subscribers WHERE stripe_subscription_id = ?').bind(sub.id).first();
  if (!row && customer) row = await env.DB.prepare('SELECT * FROM subscribers WHERE stripe_customer_id = ?').bind(customer).first();
  if (!row && email) row = await subscriberByEmail(env, email);
  const stamp = nowIso();
  const clearOptout = status === 'active' ? 1 : 0;
  if (!row) {
    if (!email) return null;
    const id = uuid();
    await env.DB.prepare(
      `INSERT INTO subscribers (id, email, phone, sms_consent, sms_consent_at, consent_text, plan, status,
        stripe_customer_id, stripe_subscription_id, current_period_end, email_optout, sms_optout, welcome_sms_sent, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`
    ).bind(
      id, email, phone || null, smsConsent, smsConsent ? stamp : null, consentText, plan || 'monthly', status,
      customer || null, sub.id || null, period, stamp, stamp
    ).run();
    return subscriberById(env, id);
  }
  await env.DB.prepare(
    `UPDATE subscribers SET status = ?, stripe_customer_id = COALESCE(?, stripe_customer_id),
      stripe_subscription_id = COALESCE(?, stripe_subscription_id), current_period_end = COALESCE(?, current_period_end),
      plan = CASE WHEN ? != '' THEN ? ELSE plan END, phone = COALESCE(?, phone),
      sms_consent = CASE WHEN ? = 1 THEN 1 ELSE sms_consent END,
      consent_text = CASE WHEN ? IS NOT NULL THEN ? ELSE consent_text END,
      email_optout = CASE WHEN ? = 1 THEN 0 ELSE email_optout END,
      updated_at = ? WHERE id = ?`
  ).bind(
    status, customer || null, sub.id || null, period, plan, plan, phone || null, smsConsent,
    consentText, consentText, clearOptout, stamp, row.id
  ).run();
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

async function loadSignalSubscription(env, subOrId) {
  if (!subOrId) return null;
  if (typeof subOrId === 'object' && subOrId.items) {
    return subscriptionIsSignal(env, subOrId) ? subOrId : null;
  }
  const id = typeof subOrId === 'string' ? subOrId : subOrId.id;
  if (!id || !env.STRIPE_SECRET_KEY) {
    return typeof subOrId === 'object' ? (subscriptionIsSignal(env, subOrId) ? subOrId : null) : null;
  }
  const sub = await retrieveSubscription(env, id);
  return subscriptionIsSignal(env, sub) ? sub : null;
}

async function handleCheckout(req, env) {
  if (!sendEnabled(env)) {
    return json({ error: 'checkout is not open yet. this page is a preview.' }, 503);
  }
  const parsed = await readJson(req);
  if (parsed.error) return json({ error: parsed.error }, 400);
  const plan = parsed.data.plan === 'yearly' ? 'yearly' : parsed.data.plan === 'monthly' ? 'monthly' : '';
  const email = validEmail(parsed.data.email);
  const smsOn = smsEnabled(env);
  const phone = smsOn ? e164(parsed.data.phone) : '';
  const smsConsent = smsOn && (parsed.data.sms_consent === true || parsed.data.sms_consent === 1 || parsed.data.sms_consent === '1');
  if (!plan) return json({ error: 'choose monthly or yearly' }, 400);
  if (!email) return json({ error: 'enter a valid email' }, 400);
  if (smsConsent && !phone) return json({ error: 'add a mobile number for texts, or leave consent unchecked' }, 400);
  if (phone && !smsConsent) return json({ error: textConsentError() }, 400);

  const existing = await subscriberByEmail(env, email);
  if (existing && existing.status === 'active') {
    return json({
      error: 'this email already has an active THE SIGNAL delivery subscription. use cancel or manage instead of buying again.',
      manage: true
    }, 409);
  }

  try {
    let customerId = existing && existing.stripe_customer_id ? existing.stripe_customer_id : '';
    if (!customerId && env.STRIPE_SECRET_KEY) {
      try {
        const customer = await findCustomerByEmail(env, email);
        if (customer && customer.id) customerId = customer.id;
      } catch { /* create with email if lookup fails */ }
    }
    const session = await createCheckoutSession(env, {
      plan,
      email,
      phone,
      smsConsent,
      consentText: smsConsent ? CONSENT_TEXT : '',
      customerId
    });
    return json({ url: session.url, id: session.id });
  } catch (err) {
    const msg = err && err.message === 'price_unconfigured'
      ? 'checkout is not open yet. this page is a preview.'
      : 'checkout could not start';
    return json({ error: msg }, 503);
  }
}

function textConsentError() {
  return 'text consent is required to store a mobile number';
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
      const loaded = await loadSignalSubscription(env, obj.subscription);
      if (obj.subscription && env.STRIPE_SECRET_KEY && !loaded) {
        await markProcessed(env, event);
        return json({ ok: true, ignored: true });
      }
      if (loaded) sub = loaded;
      else if (!subscriptionIsSignal(env, sub) && (env.STRIPE_PRICE_MONTHLY || env.STRIPE_PRICE_YEARLY)) {
        await markProcessed(env, event);
        return json({ ok: true, ignored: true });
      }
      await applySubscription(env, sub, {
        email,
        customer: obj.customer,
        plan: obj.metadata && obj.metadata.plan,
        phone: obj.metadata && obj.metadata.phone,
        sms_consent: obj.metadata && obj.metadata.sms_consent,
        consent_text: obj.metadata && obj.metadata.consent_text,
        status: 'active'
      });
    } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
      if (!subscriptionIsSignal(env, obj) && (env.STRIPE_PRICE_MONTHLY || env.STRIPE_PRICE_YEARLY || (obj.items && obj.items.data))) {
        if (!subscriptionIsSignal(env, obj)) {
          await markProcessed(env, event);
          return json({ ok: true, ignored: true });
        }
      }
      if (!subscriptionIsSignal(env, obj)) {
        await markProcessed(env, event);
        return json({ ok: true, ignored: true });
      }
      await applySubscription(env, obj, {
        status: event.type === 'customer.subscription.deleted' ? 'canceled' : mapStripeStatus(obj.status)
      });
    } else if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
      const subId = invoiceSubscriptionId(obj);
      if (!subId) {
        await markProcessed(env, event);
        return json({ ok: true, ignored: true });
      }
      if (env.STRIPE_SECRET_KEY) {
        const sub = await loadSignalSubscription(env, subId);
        if (!sub) {
          await markProcessed(env, event);
          return json({ ok: true, ignored: true });
        }
        if (event.type === 'invoice.paid') {
          await applySubscription(env, sub, { status: 'active', customer: obj.customer, email: obj.customer_email });
        } else {
          await env.DB.prepare(`UPDATE subscribers SET status = 'past_due', updated_at = ? WHERE stripe_subscription_id = ?`)
            .bind(nowIso(), subId).run();
        }
      }
    } else if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
      const customer = obj.customer;
      if (customer) {
        await env.DB.prepare(
          `UPDATE subscribers SET status = 'past_due', updated_at = ? WHERE stripe_customer_id = ? AND stripe_subscription_id IS NOT NULL`
        ).bind(nowIso(), customer).run();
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
      const sub = await loadSignalSubscription(env, session.subscription);
      if (sub) {
        row = await applySubscription(env, sub, {
          email,
          customer: session.customer,
          status: 'active'
        });
      }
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
  if (!sendEnabled(env) || !emailReady(env)) return json(generic);
  try {
    const token = await signToken(env, row.id, 'login');
    const site = env.SITE || 'https://therubberduck.net';
    const link = site + '/api/signal-delivery/login/claim?token=' + encodeURIComponent(token);
    const { date } = nyParts();
    await sendCountedEmail(env, date, {
      to: email,
      subject: 'THE SIGNAL: sign in on this browser',
      text: 'open this link to sign in: ' + link + '\n\n' + MONEY_LINE + '\n' + mailingAddress(env),
      html: '<p><a href="' + link + '">sign in for THE SIGNAL subscriber benefits</a></p><p>' + MONEY_LINE + '</p><p>' + mailingAddress(env) + '</p>',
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

async function portalUrlFor(env, row) {
  if (!row || !row.stripe_customer_id || !env.STRIPE_SECRET_KEY) return '';
  const portal = await createPortalSession(env, row.stripe_customer_id);
  return portal && portal.url ? portal.url : '';
}

async function handleManage(req, env) {
  const parsed = await readJson(req);
  if (parsed.error) return json({ error: parsed.error }, 400);
  const email = validEmail(parsed.data.email);
  const generic = { message: 'if that email is on file, a manage and cancel link is on the way.' };
  if (!email) return json({ error: 'enter a valid email' }, 400);
  const row = await subscriberByEmail(env, email);
  if (!row || !row.stripe_customer_id) return json(generic);
  try {
    if (emailReady(env) && sendEnabled(env)) {
      const token = await signToken(env, row.id, 'portal');
      const site = env.SITE || 'https://therubberduck.net';
      const link = site + '/api/signal-delivery/portal?token=' + encodeURIComponent(token);
      const { date } = nyParts();
      await sendCountedEmail(env, date, {
        to: email,
        subject: 'THE SIGNAL: manage or cancel delivery',
        text: 'open this link to manage or cancel: ' + link + '\n\nbilling continues until you cancel.\n\n' + MONEY_LINE + '\n' + mailingAddress(env),
        html: '<p><a href="' + link + '">manage or cancel THE SIGNAL delivery</a></p><p>billing continues until you cancel.</p><p>' + MONEY_LINE + '</p><p>' + mailingAddress(env) + '</p>',
        headers: {}
      });
    }
    return json(generic);
  } catch {
    return json(generic);
  }
}

async function handlePortalClick(req, env) {
  const parsed = req.method === 'POST' ? await readJson(req) : { data: {} };
  if (parsed.error) return json({ error: parsed.error }, 400);
  const url = new URL(req.url);
  const token = url.searchParams.get('token') || (parsed.data && parsed.data.token) || '';
  let row = null;
  if (token) {
    const id = await readToken(env, token, 'portal');
    row = id ? await subscriberById(env, id) : null;
  } else {
    const email = validEmail(parsed.data && parsed.data.email);
    row = email ? await subscriberByEmail(env, email) : null;
  }
  if (!row || !row.stripe_customer_id) {
    if (req.method === 'GET') return html('<p>that manage link is not valid.</p>', 400);
    return json({ error: 'no subscription found for that email' }, 404);
  }
  try {
    const portal = await portalUrlFor(env, row);
    if (!portal) return json({ error: 'cancel and manage is not open yet' }, 503);
    if (req.method === 'GET') return Response.redirect(portal, 302);
    return json({ url: portal });
  } catch {
    return json({ error: 'could not open the cancel page' }, 503);
  }
}

function unsubPage(site) {
  return '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>unsubscribed from THE SIGNAL delivery email</title>' +
    '<body style="background:#0C1020;color:#F6F1E4;font-family:Georgia,serif;padding:32px;max-width:40rem">' +
    '<p>you are unsubscribed from THE SIGNAL delivery email.</p>' +
    '<p>billing continues until you cancel. unsubscribing from email does not cancel the subscription.</p>' +
    '<p><a href="' + site + '/signal-delivery/#cancel" style="color:#E4C98A">cancel THE SIGNAL delivery billing</a></p>' +
    '<p><a href="' + site + '/signal-delivery/#resubscribe" style="color:#E4C98A">resubscribe to delivery email</a></p>' +
    '<p>' + MONEY_LINE + '</p>' +
    '<p>THE SIGNAL stays free on the site. <a href="' + site + '/newsroom.html" style="color:#E4C98A">read it here</a>.</p>' +
    '<p>' + mailingAddress({ MAILING_ADDRESS: 'The Rubber Duck, 605 W 9th Street, Suite #4376, Austin, TX 78701' }) + '</p>' +
    '</body>';
}

async function handleUnsubscribe(req, env) {
  const url = new URL(req.url);
  const token = url.searchParams.get('token') || '';
  const id = await readToken(env, token, 'unsub');
  if (!id) return html('<p>that unsubscribe link is not valid.</p>', 400);
  await env.DB.prepare('UPDATE subscribers SET email_optout = 1, updated_at = ? WHERE id = ?').bind(nowIso(), id).run();
  if (req.method === 'POST') return json({ ok: true });
  return html(unsubPage(env.SITE || 'https://therubberduck.net'));
}

async function handleResubscribe(req, env) {
  const parsed = await readJson(req);
  if (parsed.error) return json({ error: parsed.error }, 400);
  const email = validEmail(parsed.data.email);
  const generic = { message: 'if that email has an active delivery subscription, delivery email is on again.' };
  if (!email) return json({ error: 'enter a valid email' }, 400);
  const row = await subscriberByEmail(env, email);
  if (row && row.status === 'active') {
    await env.DB.prepare('UPDATE subscribers SET email_optout = 0, updated_at = ? WHERE id = ?').bind(nowIso(), row.id).run();
  }
  return json(generic);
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
    `SELECT id FROM sends WHERE send_date = ? AND channel = ? AND subscriber_id = ? AND item_guids = ? AND status = 'sent'`
  ).bind(sendDate, channel, subscriberId, guids).first();
  return !!row;
}

async function logSend(env, sendDate, channel, subscriberId, guids, status) {
  await env.DB.prepare(
    'INSERT OR IGNORE INTO sends (id, send_date, channel, subscriber_id, item_guids, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).bind(uuid(), sendDate, channel, subscriberId, guids, status, nowIso()).run();
}

async function collectFresh(env) {
  const items = await readFeed(env);
  const delivered = await deliveredSet(env);
  const fresh = newItems(items, delivered);
  try {
    const gttf = await readGttfTracker(env);
    if (gttf && !delivered.has(gttf.guid)) fresh.push(gttf);
  } catch { /* tracker file is optional for a send */ }
  return { items, fresh, delivered };
}

export async function buildPreview(env) {
  const { fresh } = await collectFresh(env);
  return {
    sendEnabled: sendEnabled(env),
    smsEnabled: smsEnabled(env),
    mailingAddressSet: !!mailingAddress(env),
    gmailConfigured: emailReady(env),
    newCount: fresh.length,
    skip: fresh.length === 0,
    items: fresh.map((item) => ({ title: item.title, link: item.link, guid: item.guid, pubDate: item.pubDate })),
    email: fresh.length ? digestEmail({
      items: fresh,
      unsubscribeUrl: (env.SITE || 'https://therubberduck.net') + '/api/signal-delivery/unsubscribe?token=preview',
      manageUrl: (env.SITE || 'https://therubberduck.net') + '/signal-delivery/#cancel',
      address: mailingAddress(env) || '(mailing address not set)',
      site: env.SITE || 'https://therubberduck.net'
    }) : null,
    sms: fresh.length ? digestSms(fresh) : null
  };
}

export async function runDailySend(env, { force = false, dryRun = false, test = false } = {}) {
  const stamp = new Date();
  if (!force && !inSendWindow(stamp)) {
    return { skipped: true, reason: 'outside_send_window' };
  }
  const { date } = nyParts(stamp);
  const { items, fresh } = await collectFresh(env);
  const baseline = await env.DB.prepare('SELECT value FROM meta WHERE key = ?').bind('feed_baseline').first();
  if (!baseline) {
    if (dryRun || test) {
      return { skipped: true, reason: 'baseline', counted: items.length, dryRun: true, test: !!test };
    }
    const baselineItems = items.slice();
    try {
      const gttf = await readGttfTracker(env);
      if (gttf) baselineItems.push(gttf);
    } catch { /* optional */ }
    for (const item of baselineItems) {
      await env.DB.prepare('INSERT OR IGNORE INTO delivered_items (guid, delivered_at) VALUES (?, ?)').bind(item.guid, nowIso()).run();
    }
    await env.DB.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind('feed_baseline', nowIso()).run();
    await env.DB.prepare(
      'INSERT INTO send_runs (id, send_date, item_guids, skipped, skip_reason, email_sent, sms_sent, created_at) VALUES (?, ?, ?, 1, ?, 0, 0, ?)'
    ).bind(uuid(), date, '', 'baseline', nowIso()).run();
    return { skipped: true, reason: 'baseline', counted: items.length };
  }
  if (!fresh.length) {
    if (!(dryRun || test)) {
      await env.DB.prepare(
        'INSERT INTO send_runs (id, send_date, item_guids, skipped, skip_reason, email_sent, sms_sent, created_at) VALUES (?, ?, ?, 1, ?, 0, 0, ?)'
      ).bind(uuid(), date, '', 'nothing_new', nowIso()).run();
    }
    return { skipped: true, reason: 'nothing_new', dryRun: !!(dryRun || test) };
  }
  if (!mailingAddress(env)) {
    return { skipped: true, reason: 'mailing_address_required', items: fresh.length };
  }
  const live = sendEnabled(env) && !dryRun && !test;
  const guids = itemGuids(fresh);
  const site = env.SITE || 'https://therubberduck.net';
  const address = mailingAddress(env);
  const cursorKey = 'send_cursor_' + date;
  const cursor = live ? (await metaGet(env, cursorKey) || '') : '';
  const limit = batchSize(env);
  const subs = await env.DB.prepare(
    `SELECT * FROM subscribers WHERE status = 'active' AND email_optout = 0 AND id > ? ORDER BY id LIMIT ?`
  ).bind(cursor, live ? limit : 1000).all();
  let emailSent = 0;
  let smsSent = 0;
  let lastId = cursor;
  const cap = gmailCap(env);
  for (const sub of subs.results || []) {
    lastId = sub.id;
    const unsub = site + '/api/signal-delivery/unsubscribe?token=' + encodeURIComponent(await signToken(env, sub.id, 'unsub'));
    const manageToken = await signToken(env, sub.id, 'portal');
    const manageUrl = site + '/api/signal-delivery/portal?token=' + encodeURIComponent(manageToken);
    const mail = digestEmail({ items: fresh, unsubscribeUrl: unsub, manageUrl, address, site });
    if (!(await alreadySent(env, date, 'email', sub.id, guids))) {
      if (live) {
        if ((await gmailSentToday(env, date)) >= cap) {
          await logGmailOverflow(env, date, 1);
          break;
        }
        await sendCountedEmail(env, date, {
          to: sub.email,
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          headers: {
            'List-Unsubscribe': '<' + unsub + '>',
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
          }
        });
        await logSend(env, date, 'email', sub.id, guids, 'sent');
      }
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
        await logSend(env, date, 'sms', sub.id, guids, 'sent');
      }
      smsSent++;
    }
  }
  const remainingRow = live
    ? await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM subscribers WHERE status = 'active' AND email_optout = 0 AND id > ?`
    ).bind(lastId).first()
    : { n: 0 };
  const remaining = Number(remainingRow && remainingRow.n || 0);
  if (live) {
    await metaSet(env, cursorKey, remaining ? lastId : '');
    if (!remaining) {
      for (const item of fresh) {
        await env.DB.prepare('INSERT OR IGNORE INTO delivered_items (guid, delivered_at) VALUES (?, ?)').bind(item.guid, nowIso()).run();
      }
    }
    await env.DB.prepare(
      'INSERT INTO send_runs (id, send_date, item_guids, skipped, skip_reason, email_sent, sms_sent, created_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?)'
    ).bind(uuid(), date, guids, remaining ? 'batch' : null, emailSent, smsSent, nowIso()).run();
  }
  return {
    skipped: false,
    live,
    dryRun: !live,
    test: !!test,
    emailSent,
    smsSent,
    items: fresh.length,
    remaining,
    done: remaining === 0
  };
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
          sendEnabled: sendEnabled(env),
          smsEnabled: smsEnabled(env),
          mailingAddressSet: !!mailingAddress(env),
          gmailConfigured: emailReady(env),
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
      if (path === '/api/signal-delivery/portal' && (req.method === 'GET' || req.method === 'POST')) {
        return withCors(req, env, await handlePortalClick(req, env));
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
      if (path === '/api/signal-delivery/resubscribe' && req.method === 'POST') {
        return withCors(req, env, await handleResubscribe(req, env));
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
        return json(await runDailySend(env, { force: true, dryRun: true, test: true }));
      }
      if (path === '/api/signal-delivery/cron/run' && req.method === 'POST') {
        if (!isCronCaller(req, env)) return json({ error: 'unauthorized' }, 401);
        return json(await runDailySend(env));
      }
      return json({ error: 'not_found' }, 404);
    } catch (err) {
      return json({ error: 'server_error' }, 500);
    }
  }
};
