#!/usr/bin/env node
/* Two member accounts plus admin against the local shared backend. */
const base = process.env.SWAP_BASE || 'http://127.0.0.1:8080';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('FAIL', msg);
  } else {
    console.log('ok', msg);
  }
}

function jar() {
  const cookies = new Map();
  return {
    store(res) {
      const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      for (const c of raw) {
        const [pair] = c.split(';');
        const i = pair.indexOf('=');
        cookies.set(pair.slice(0, i), pair.slice(i + 1));
      }
    },
    header() {
      return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    }
  };
}

async function api(session, path, opts = {}) {
  const headers = { 'content-type': 'application/json', ...(opts.headers || {}) };
  if (session) headers.cookie = session.header();
  const res = await fetch(base + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (session) session.store(res);
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : { text: await res.text() };
  data._status = res.status;
  data._ok = res.ok;
  return data;
}

async function join(email, handle, invite) {
  const session = jar();
  const start = await api(session, '/api/swap/auth/start', { method: 'POST', body: { email, handle, invite } });
  assert(start._ok && start.devCode, `${handle} received a local one-time code`);
  const verify = await api(session, '/api/swap/auth/verify', { method: 'POST', body: { email, handle, code: start.devCode } });
  assert(verify._ok && verify.member && verify.member.handle === handle, `${handle} signed in`);
  return session;
}

const health = await api(null, '/api/swap/health');
assert(health.ok && health.escrow === false, 'health reports no escrow');

const config = await api(null, '/api/swap/auth/config');
assert(config.passkey === true, 'passkey sign-in is available');

const stolen = await api(null, '/api/swap/auth/passkey/register/options', {
  method: 'POST',
  body: { email: 'therubberduk@gmail.com', handle: 'notowner', invite: 'nope' }
});
assert(stolen._status === 403, 'invited user cannot claim the owner email via passkey signup');

const recoverFlag = await api(null, '/api/swap/auth/passkey/register/options', {
  method: 'POST',
  body: { handle: 'recoverflag', invite: 'nope', recovery: true }
});
assert(recoverFlag._status === 403, 'client cannot set the recover purpose');

const admin = jar();
const boot = await api(admin, '/api/swap/auth/admin-bootstrap', {
  method: 'POST',
  body: { email: 'therubberduk@gmail.com', secret: 'local-bootstrap-secret', handle: 'owner' }
});
assert(boot._ok && boot.member && boot.member.admin, 'admin bootstrap signs in the owner');

const invite = await api(admin, '/api/swap/admin/invites', { method: 'POST', body: { maxUses: 5, note: 'e2e' } });
assert(invite._ok && invite.code, 'admin created an invite');

const stamp = Date.now().toString(36);
const aliceHandle = 'alice' + stamp;
const bobHandle = 'bob' + stamp;
const alice = await join(`alice-${stamp}@example.com`, aliceHandle, invite.code);
const bob = await join(`bob-${stamp}@example.com`, bobHandle, invite.code);

const unpaid = await api(alice, '/api/swap/listings', {
  method: 'POST',
  body: { kind: 'want', category: 'Home & Garden', title: 'Wanted: push mower', summary: 'Need a working push mower', conditionOrScope: 'Must start', acceptsInTrade: 'Garden tools', ownershipPhoto: false }
});
assert(unpaid._status === 402, 'unpaid member cannot grant themselves listing rights');

await api(admin, '/api/swap/admin/members', { method: 'POST', body: { handle: aliceHandle, plan: 'complimentary' } });
await api(admin, '/api/swap/admin/members', { method: 'POST', body: { handle: bobHandle, plan: 'complimentary' } });

const want = await api(alice, '/api/swap/listings', {
  method: 'POST',
  body: {
    kind: 'want', category: 'Home & Garden', title: 'Wanted: push mower',
    summary: 'Looking for a working push mower for a small yard',
    conditionOrScope: 'Must start and cut evenly', estimatedValue: 80,
    acceptsInTrade: 'Garden tools', fulfillment: 'local', tradeModes: ['barter'], ownershipPhoto: false
  }
});
assert(want._ok && want.listing && want.listing.kind === 'want', 'alice posted a first-class Wanted listing');

const feedBob = await api(bob, '/api/swap/listings');
assert((feedBob.listings || []).some((l) => l.id === want.listing.id && l.kind === 'want'), 'bob sees alice wanted listing in the shared feed');

const have = await api(bob, '/api/swap/have', { method: 'POST', body: { text: 'push mower' } });
assert(have._ok && have.results && have.results[0].peopleWanting >= 1, 'what-do-I-have matches live wants');

const supply = await api(bob, '/api/swap/listings', {
  method: 'POST',
  body: {
    kind: 'have', category: 'Home & Garden', title: 'Push mower, starts easily',
    summary: 'Working push mower, local pickup', conditionOrScope: 'Used, starts',
    estimatedValue: 70, acceptsInTrade: 'Garden tools', fulfillment: 'local',
    tradeModes: ['barter'], ownershipPhoto: true, linkedWantId: want.listing.id
  }
});
assert(supply._ok && supply.listing.linkedWantId === want.listing.id, 'bob created a supply listing linked to the want');
assert((supply.matchingWants || []).some((w) => w.id === want.listing.id), 'backend surfaced the matching want to the supplier');

const offer = await api(bob, '/api/swap/wants/' + want.listing.id + '/offer', { method: 'POST', body: { listingId: supply.listing.id, note: 'I have this mower.' } });
assert(offer._ok, 'bob said I have this on the wanted listing');

const demand = await api(null, '/api/swap/demand');
assert(demand.liveWants >= 1 && demand.honest === true, 'live demand count is computed from real wants');

const chat = await api(alice, '/api/swap/chat', { method: 'POST', body: { text: 'Closed beta chat from Alice.' } });
assert(chat._ok, 'alice posted community chat');
const chatBob = await api(bob, '/api/swap/chat');
assert((chatBob.messages || []).some((m) => m.text === 'Closed beta chat from Alice.'), 'bob sees alice chat');

const blog = await api(alice, '/api/swap/blog', { method: 'POST', body: { title: 'Keeping useful things in use', body: 'If you have a spare tool, someone nearby may already be looking for it.' } });
assert(blog._ok, 'alice published a blog post');
const blogBob = await api(bob, '/api/swap/blog');
assert((blogBob.posts || []).some((p) => p.title === 'Keeping useful things in use'), 'bob sees alice blog post');

const { webcrypto } = await import('node:crypto');
async function identity() {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  return {
    publicJwk: await webcrypto.subtle.exportKey('jwk', pair.publicKey),
    privateJwk: await webcrypto.subtle.exportKey('jwk', pair.privateKey)
  };
}
function b64(buf) { return Buffer.from(buf).toString('base64'); }
async function encrypt(priv, pub, text) {
  const privateKey = await webcrypto.subtle.importKey('jwk', priv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  const publicKey = await webcrypto.subtle.importKey('jwk', pub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const key = await webcrypto.subtle.deriveKey({ name: 'ECDH', public: publicKey }, privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const cipher = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { alg: 'ECDH-P256+AES-GCM', iv: b64(iv), ciphertext: b64(cipher) };
}

const aliceKeys = await identity();
const bobKeys = await identity();
await api(alice, '/api/swap/keys', { method: 'POST', body: { publicJwk: aliceKeys.publicJwk } });
await api(bob, '/api/swap/keys', { method: 'POST', body: { publicJwk: bobKeys.publicJwk } });
const envelope = await encrypt(aliceKeys.privateJwk, bobKeys.publicJwk, 'Meet at the library desk');
assert(!JSON.stringify(envelope).includes('library'), 'message envelope has no plaintext');
const stored = await api(alice, '/api/swap/messages', { method: 'POST', body: { to: bobHandle, envelope, senderPub: aliceKeys.publicJwk } });
assert(stored._ok && stored.ciphertextOnly, 'server stored ciphertext only');
const inbox = await api(bob, '/api/swap/messages?with=' + aliceHandle);
assert((inbox.messages || []).some((m) => m.envelope && m.envelope.ciphertext && !JSON.stringify(m).includes('library')), 'bob inbox is ciphertext only');

for (const action of ['offer', 'accept', 'ship', 'deliver', 'confirm']) {
  const step = await api(alice, '/api/swap/trades', { method: 'POST', body: { listingId: supply.listing.id, action } });
  if (!step._ok) console.error(step);
  assert(step._ok, `trade action ${action}`);
}
const dealsAlice = await api(alice, '/api/swap/deals');
const deal = (dealsAlice.deals || []).find((d) => d.listingId === supply.listing.id);
assert(deal && deal.state === 'awaiting_reviews', 'completed trade waits for mandatory reviews');

const reviewText = 'The mower matched the notes ' + stamp;
const revA = await api(alice, '/api/swap/reviews', { method: 'POST', body: { dealId: deal.id, role: 'barter', stars: 5, text: reviewText } });
const revB = await api(bob, '/api/swap/reviews', { method: 'POST', body: { dealId: deal.id, role: 'barter', stars: 5, text: 'Pickup was clear and friendly ' + stamp } });
assert(revA._ok && revA.status === 'pending' && revB._ok, 'reviews stay pending for admin moderation');
const publicBefore = await api(null, '/api/swap/reviews');
assert(!(publicBefore.reviews || []).some((r) => r.text === reviewText), 'pending review is not public');

const sneak = await api(bob, '/api/swap/admin/reviews?status=pending');
assert(sneak._status === 403, 'non-admin is rejected from admin endpoints');

const queue = await api(admin, '/api/swap/admin/reviews?status=pending');
assert(queue._ok && (queue.reviews || []).length >= 2, 'admin sees pending reviews');
for (const row of queue.reviews) {
  const mod = await api(admin, '/api/swap/admin/reviews', { method: 'POST', body: { id: row.id, action: 'approve', note: 'Looks consistent.' } });
  assert(mod._ok, 'admin approved a review');
}
const publicAfter = await api(null, '/api/swap/reviews');
assert((publicAfter.reviews || []).some((r) => r.text === reviewText), 'approved review becomes public');

const demandAfter = await api(null, '/api/swap/demand');
assert(demandAfter.needsFulfilled >= 1, 'needs fulfilled counts real completed trades');

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('e2e passed');
