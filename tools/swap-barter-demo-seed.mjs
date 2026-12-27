#!/usr/bin/env node
/* Local-only demo dataset for screenshots. Refuses to run unless the Worker is on localhost with AUTH_DEV_ECHO. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.env.SWAP_BASE || 'http://127.0.0.1:8080';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) {
  console.error('demo seed is local only');
  process.exit(1);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function photo(rel) {
  const buf = fs.readFileSync(path.join(root, rel));
  return { type: 'image/webp', data: buf.toString('base64') };
}

function jar() {
  const cookies = new Map();
  return {
    store(res) {
      for (const c of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
        const [pair] = c.split(';');
        const i = pair.indexOf('=');
        cookies.set(pair.slice(0, i), pair.slice(i + 1));
      }
    },
    header() { return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; '); }
  };
}

async function api(session, pathName, opts = {}) {
  const headers = { 'content-type': 'application/json' };
  if (session) headers.cookie = session.header();
  const res = await fetch(base + pathName, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (session) session.store(res);
  const data = await res.json();
  data._ok = res.ok;
  data._status = res.status;
  return data;
}

const health = await api(null, '/api/swap/health');
if (!health.ok) throw new Error('local worker not reachable');

const admin = jar();
const boot = await api(admin, '/api/swap/auth/admin-bootstrap', {
  method: 'POST', body: { email: 'therubberduk@gmail.com', secret: 'local-bootstrap-secret', handle: 'owner' }
});
if (!boot._ok) throw new Error('admin bootstrap failed');
const invite = await api(admin, '/api/swap/admin/invites', { method: 'POST', body: { maxUses: 20, note: 'local demo' } });

async function join(email, handle) {
  const session = jar();
  const start = await api(session, '/api/swap/auth/start', { method: 'POST', body: { email, handle, invite: invite.code } });
  const verify = await api(session, '/api/swap/auth/verify', { method: 'POST', body: { email, handle, code: start.devCode } });
  if (!verify._ok) throw new Error('join failed for ' + handle);
  await api(admin, '/api/swap/admin/members', { method: 'POST', body: { handle, plan: 'complimentary' } });
  return session;
}

const mara = await join('mara.demo@example.com', 'maraglen');
const jonah = await join('jonah.demo@example.com', 'jonahreed');
const priya = await join('priya.demo@example.com', 'priyashop');
const ellis = await join('ellis.demo@example.com', 'ellislane');

const listings = [
  [mara, { kind: 'want', category: 'Books & Collectibles', title: 'Looking for a 1984 Fleer Gooden rookie', summary: 'Hoping to add a clean raw copy to a small 1980s binder.', conditionOrScope: 'Light wear is fine if disclosed', acceptsInTrade: 'A Canseco lot or two vintage singles', fulfillment: 'ship', tradeModes: ['barter'], photo: photo('assets/swap-shop/img/l001-1-t.webp') }],
  [jonah, { kind: 'have', category: 'Books & Collectibles', title: '1984 Fleer Update Dwight Gooden RC', summary: 'Raw ungraded Gooden rookie, near mint as photographed.', conditionOrScope: 'Used - Like New, light edge wear disclosed', acceptsInTrade: 'Other 1980s baseball rookies', fulfillment: 'ship', tradeModes: ['barter'], ownershipPhoto: true, photo: photo('assets/swap-shop/img/l001-1.webp') }],
  [priya, { kind: 'sale', category: 'Books & Collectibles', title: 'Citizens Rule Book pocket edition', summary: 'Printed pocket booklet, new.', conditionOrScope: 'New', estimatedValue: 4, acceptsInTrade: 'Direct buy', fulfillment: 'ship', tradeModes: ['buy'], photo: photo('assets/swap-shop/img/books/citizens-rule-book-photo.webp') }],
  [ellis, { kind: 'want', category: 'Home & Garden', title: 'Need a push mower for a small yard', summary: 'A working push mower would help keep the lawn in good shape.', conditionOrScope: 'Must start and cut evenly', acceptsInTrade: 'Garden tools, plants, or a cordless drill', fulfillment: 'local', tradeModes: ['barter'] }],
  [jonah, { kind: 'have', category: 'Tools & Hobby', title: 'Cordless drill kit', summary: '18V drill with two batteries and charger.', conditionOrScope: 'Used, holds a charge, scuffs on the case', acceptsInTrade: 'Hand tools or garden tools', fulfillment: 'local', tradeModes: ['barter'], ownershipPhoto: true, bulky: true }],
  [mara, { kind: 'have', category: 'Low-Risk Tech & Gear', title: 'Wired studio headphones', summary: 'Closed-back headphones, cable included.', conditionOrScope: 'Used - Good, ear pads cleaned', acceptsInTrade: 'A USB audio interface or sports cards', fulfillment: 'ship', tradeModes: ['barter'], ownershipPhoto: true }],
  [priya, { kind: 'want', category: 'Local Services & Skills', title: 'Help hanging two shelves', summary: 'Looking for a local helper for a one-hour shelf hang.', conditionOrScope: 'Bring a level; shelves and hardware are ready', acceptsInTrade: 'A home-cooked meal, plants, or a card lot', fulfillment: 'local', tradeModes: ['barter'] }],
  [ellis, { kind: 'have', category: 'Home & Garden', title: 'Tomato seedlings', summary: 'Six starter plants, local pickup.', conditionOrScope: 'Healthy starts in cups', acceptsInTrade: 'Garden help or a small collectible', fulfillment: 'local', tradeModes: ['barter', 'giveaway'], ownershipPhoto: true }]
];

for (const [session, body] of listings) {
  const res = await api(session, '/api/swap/listings', { method: 'POST', body });
  if (!res._ok) {
    console.error('listing failed', body.title, res);
    process.exit(1);
  }
}

await api(mara, '/api/swap/chat', { method: 'POST', body: { text: 'If you have a spare tool, someone here may already be looking for it.' } });
await api(jonah, '/api/swap/chat', { method: 'POST', body: { text: 'Happy to trade cards locally this weekend.' } });
await api(priya, '/api/swap/blog', { method: 'POST', body: { title: 'Trading on your own terms', body: 'Post what you need, see who wants what you already have, and agree on the exchange yourselves.' } });

const feed = await api(mara, '/api/swap/listings');
const want = (feed.listings || []).find((l) => l.kind === 'want' && /Gooden/.test(l.title));
console.log(JSON.stringify({ ok: true, listings: (feed.listings || []).length, wantId: want && want.id }, null, 2));
