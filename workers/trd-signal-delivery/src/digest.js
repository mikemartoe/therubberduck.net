import { escapeHtml, hmacHex, mailingAddress, MONEY_LINE } from './lib.js';

export function itemGuids(items) {
  return items.map((item) => item.guid).join('|');
}

export function oneLine(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 180);
}

export async function signToken(env, subscriberId, kind) {
  const secret = env.UNSUBSCRIBE_SECRET || env.ADMIN_TOKEN || '';
  if (!secret) throw new Error('token_secret_missing');
  const payload = kind + '.' + subscriberId;
  const sig = await hmacHex(secret, payload);
  return payload + '.' + sig;
}

export async function readToken(env, token, kind) {
  const secret = env.UNSUBSCRIBE_SECRET || env.ADMIN_TOKEN || '';
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return '';
  if (parts[0] !== kind) return '';
  const payload = parts[0] + '.' + parts[1];
  const sig = await hmacHex(secret, payload);
  if (sig !== parts[2]) return '';
  return parts[1];
}

export function digestEmail({ items, unsubscribeUrl, manageUrl, address, site }) {
  const subject = items.length === 1
    ? 'THE SIGNAL: ' + items[0].title
    : 'THE SIGNAL: ' + items.length + ' new dispatches';
  const rows = items.map((item) => {
    return '<p><a href="' + escapeHtml(item.link) + '"><strong>' + escapeHtml(item.title) + '</strong></a><br>' +
      escapeHtml(oneLine(item.description)) + '</p>';
  }).join('');
  const html = '<div style="font-family:Georgia,serif;background:#0C1020;color:#F6F1E4;padding:24px">' +
    '<p style="color:#D0AF6C;letter-spacing:.12em;text-transform:uppercase">THE SIGNAL</p>' +
    '<h1 style="color:#E4C98A">daily delivery</h1>' +
    rows +
    '<p><a href="' + escapeHtml(manageUrl) + '" style="color:#E4C98A">manage subscription</a> · ' +
    '<a href="' + escapeHtml(unsubscribeUrl) + '" style="color:#E4C98A">unsubscribe</a></p>' +
    '<p style="color:#C4C8D6;font-size:14px">' + escapeHtml(MONEY_LINE) + '<br>' +
    'to cancel billing, open the manage page and use cancel. unsubscribing from email does not cancel billing.<br>' +
    escapeHtml(address) + '<br>' +
    '<a href="' + escapeHtml(site) + '" style="color:#E4C98A">' + escapeHtml(site.replace(/^https?:\/\//, '')) + '</a></p>' +
    '</div>';
  const text = [
    'THE SIGNAL daily delivery',
    '',
    ...items.map((item) => item.title + '\n' + oneLine(item.description) + '\n' + item.link),
    '',
    'manage or cancel: ' + manageUrl,
    'unsubscribe: ' + unsubscribeUrl,
    '',
    MONEY_LINE,
    'to cancel billing, open the manage page and use cancel. unsubscribing from email does not cancel billing.',
    address
  ].join('\n');
  return { subject, html, text };
}

export function digestSms(items) {
  const first = items[0];
  const extra = items.length > 1 ? ' +' + (items.length - 1) + ' more' : '';
  const path = first.link.replace(/^https?:\/\/(www\.)?therubberduck\.net/i, 'therubberduck.net');
  return ('THE SIGNAL: ' + first.title + extra + ' ' + path + ' reply STOP to stop').slice(0, 160);
}

export function welcomeSms() {
  return 'THE SIGNAL by The Rubber Duck: you are subscribed to daily texts. Msg & data rates may apply. Reply HELP for help, STOP to cancel.';
}

export function helpSms() {
  return 'THE SIGNAL by The Rubber Duck: daily delivery texts. HELP: therubberduck.net/signal-delivery/ or @TheRubberDuck79. Msg & data rates may apply. Reply STOP to cancel.';
}

export function stopSms() {
  return 'THE SIGNAL: you are unsubscribed from texts. no more messages will be sent. reply START to resume.';
}

export function startSms() {
  return 'THE SIGNAL: texts are back on. reply STOP to cancel, HELP for help. Msg & data rates may apply.';
}

export function canSpamFooter(env) {
  return mailingAddress(env);
}
