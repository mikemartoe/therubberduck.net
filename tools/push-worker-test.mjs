/* Offline test: every network request is mocked. Run: node tools/push-worker-test.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = readFileSync(fileURLToPath(new URL('../workers/trd-push.js', import.meta.url)), 'utf8');
const worker = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const enc = x => Buffer.from(x).toString('base64url');

const signing = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const recipient = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const vapid = await crypto.subtle.exportKey('jwk', signing.privateKey);
const publicKey = enc(await crypto.subtle.exportKey('raw', signing.publicKey));
const p256dh = enc(await crypto.subtle.exportKey('raw', recipient.publicKey));

const data = new Map();
const requests = [];
const behavior = new Map();
const add = (id, host, status, reason) => {
  const endpoint = 'https://' + host + '/private-endpoint-' + id;
  const auth = enc(Buffer.alloc(16, 7));
  data.set('sub:' + id, JSON.stringify({ subscription: { endpoint, keys: { p256dh, auth } }, topics: ['drops', 'deltas'] }));
  behavior.set(endpoint, { status, reason });
};
add('g1', 'fcm.googleapis.com', 201);
add('g2', 'fcm.googleapis.com', 201);
for (let i = 0; i < 6; i++) add('a' + i, 'web.push.apple.com', 201);

globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith('https://therubberduck.net/data/')) return Response.json({});
  const b = behavior.get(url);
  if (!b) throw new Error('Unexpected network request blocked by offline test');
  const topic = init.headers.Topic;
  requests.push({ host: new URL(url).host, topic, bytes: init.body.length });
  if (b.status === 'throw') throw new Error('Network error for ' + url);
  if (new URL(url).host === 'web.push.apple.com' && topic.length % 4 === 1) {
    return Response.json({ reason: 'BadWebPushTopic' }, { status: 400 });
  }
  return b.status === 201 ? new Response(null, { status: 201 }) :
    Response.json({ reason: b.reason, detail: url }, { status: b.status });
};

const env = {
  ADMIN_TOKEN: 'offline-admin',
  VAPID_PRIVATE_JWK: JSON.stringify(vapid),
  VAPID_PUBLIC_KEY: publicKey,
  VAPID_SUBJECT: 'https://therubberduck.net/',
  SITE: 'https://therubberduck.net',
  SEND_ENABLED: 'true',
  SUBS: {
    async get(k, type) { if (!data.has(k)) return null; return type === 'json' ? JSON.parse(data.get(k)) : data.get(k); },
    async put(k, v) { data.set(k, v); },
    async delete(k) { data.delete(k); },
    async list({ prefix }) { return { keys: [...data.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; }
  }
};
const message = { title: 'Offline', body: 'Mocked announcement', url: '/', tag: 'breaking-khamenei' };
async function announce(send, msg = message) {
  const r = await worker.default.fetch(new Request('https://therubberduck.net/api/push/admin/announce', {
    method: 'POST', headers: { authorization: 'Bearer offline-admin', 'content-type': 'application/json' },
    body: JSON.stringify({ ...msg, send })
  }), env, {});
  assert.equal(r.status, 200);
  return r.json();
}

for (let n = 1; n <= 40; n++) {
  const tag = 'a'.repeat(n);
  const topic = await worker.pushTopic(tag);
  assert.match(topic, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(Buffer.from(topic, 'base64url').length, 24);
  assert.equal(topic, await worker.pushTopic(tag));
}
assert.notEqual(await worker.pushTopic('a'.repeat(33)), await worker.pushTopic('a'.repeat(32) + 'b'));

let result = await announce(true);
assert.deepEqual([result.matched, result.sent, result.failed, result.gone], [8, 8, 0, 0]);
assert.equal(requests.length, 8);
assert.equal(result.diagnostics.byProvider['web.push.apple.com'].sent, 6);
assert.equal(result.diagnostics.byProvider['fcm.googleapis.com'].sent, 2);

const saved = data.get('log:announce:last');
const before = requests.length;
result = await announce(false);
assert.equal(result.live, false);
assert.equal(requests.length, before);
assert.equal(data.get('log:announce:last'), saved);

const cases = [
  [400, 'BadWebPushTopic', 'bad-request'],
  [404, undefined, 'expired'],
  [410, 'Unregistered', 'expired'],
  [403, 'BadJwtToken', 'authentication'],
  [413, 'PayloadTooLarge', 'payload-too-large'],
  [503, 'ServiceUnavailable', 'temporary']
];
cases.forEach(([status, reason], i) => behavior.set('https://web.push.apple.com/private-endpoint-a' + i, { status, reason }));
behavior.set('https://fcm.googleapis.com/private-endpoint-g1', { status: 'throw' });
result = await announce(true);
assert.deepEqual([result.matched, result.sent, result.failed, result.gone], [8, 1, 5, 2]);
cases.forEach(([status, reason, category], i) => {
  const f = result.diagnostics.failures.find(x => x.subscription === 'sub:a' + i);
  assert.equal(f.status, status);
  assert.equal(f.category, category);
  if (reason) assert.equal(f.reason, reason);
  assert.equal(data.has('sub:a' + i), !(status === 404 || status === 410));
});
assert.equal(result.diagnostics.failures.find(x => x.subscription === 'sub:g1').category, 'exception');
assert.equal(JSON.stringify(result).includes('private-endpoint'), false);
assert.equal(data.get('log:announce:last').includes('private-endpoint'), false);

const pending = [];
await worker.default.scheduled({ cron: '0 13 * * *' }, env, { waitUntil(p) { pending.push(p); } });
await Promise.all(pending);
const digest = JSON.parse(data.get('log:deltas:last'));
assert.deepEqual([digest.matched, digest.sent, digest.failed, digest.gone], [6, 1, 5, 0]);
assert.equal(new Set(requests.map(r => r.topic)).size, 2);

console.log('Offline push worker tests passed.');
