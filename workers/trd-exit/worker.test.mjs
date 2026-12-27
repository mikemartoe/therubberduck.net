import assert from 'node:assert/strict';
import worker from './worker.js';

function kv() {
  const store = new Map();
  return {
    store,
    async get(key) { return store.has(key) ? store.get(key) : null; },
    async put(key, value) { store.set(key, String(value)); },
    async list({ prefix }) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) };
    }
  };
}

function req(path, { method = 'GET', origin = 'https://therubberduck.net', body, token } = {}) {
  const headers = { Origin: origin };
  if (body != null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  return new Request('https://therubberduck.net' + path, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined
  });
}

function ctx() {
  const pending = [];
  return {
    pending,
    waitUntil(p) { pending.push(Promise.resolve(p)); }
  };
}

const sent = [];
const env = {
  EXIT: kv(),
  EXIT_READ_TOKEN: 'test-token',
  NOTIFY_EMAIL: 'notify@example.com',
  EMAIL: {
    async send(message) { sent.push(message); return { messageId: 'm1' }; }
  }
};

const health = await worker.fetch(req('/api/exit/health'), env, ctx());
assert.equal(health.status, 200);
assert.equal((await health.json()).ok, true);

const c1 = ctx();
const saved = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'exit', brought: 'Just Exploring', found: 'Yes', rating: '5', review: 'Solid', name: 'Pat', public_ok: 'yes', page: 'https://therubberduck.net/' }
}), env, c1);
assert.equal(saved.status, 200);
const savedBody = await saved.json();
assert.equal(savedBody.success, true);
assert.equal(savedBody.type, 'exit');
await Promise.all(c1.pending);
assert.equal(sent.length, 1);
assert.equal(sent[0].from.email, 'forms@therubberduck.net');
assert.equal(sent[0].to, 'notify@example.com');
assert.equal(sent[0].replyTo, undefined);

const c2 = ctx();
const suggestion = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'suggestion', suggestion: 'Add a darker theme', name: 'Lee', email: 'lee@example.com', page: 'https://therubberduck.net/suggest.html' }
}), env, c2);
assert.equal(suggestion.status, 200);
await Promise.all(c2.pending);
assert.equal(sent[1].replyTo, 'lee@example.com');

const c3 = ctx();
const sponsor = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'sponsor', name: 'Ann', email: 'ann@example.com', business: 'Shop', website: 'https://example.com', level: 'year', message: 'Hello', page: 'https://therubberduck.net/sponsor.html' }
}), env, c3);
assert.equal((await sponsor.json()).type, 'sponsor');
await Promise.all(c3.pending);

const c4 = ctx();
const signup = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'signup', email: 'sam@example.com', signups: 'THE SIGNAL', page: 'https://therubberduck.net/swap-shop/' }
}), env, c4);
assert.equal((await signup.json()).type, 'signup');
await Promise.all(c4.pending);

const honey = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'suggestion', suggestion: 'bot', _honey: 'spam' }
}), env, ctx());
assert.equal(honey.status, 200);

const denied = await worker.fetch(req('/api/exit/report'), env, ctx());
assert.equal(denied.status, 401);

const report = await worker.fetch(req('/api/exit/report', { token: 'test-token' }), env, ctx());
const reportBody = await report.json();
assert.equal(reportBody.count, 4);
assert.equal(reportBody.submissions.some((row) => row.fields && row.fields.suggestion === 'Add a darker theme'), true);

const filtered = await worker.fetch(req('/api/exit/report?type=sponsor', { token: 'test-token' }), env, ctx());
const filteredBody = await filtered.json();
assert.equal(filteredBody.count, 1);
assert.equal(filteredBody.submissions[0].type, 'sponsor');
assert.equal(filteredBody.submissions[0].fields.business, 'Shop');

const badType = await worker.fetch(req('/api/exit/report?type=other', { token: 'test-token' }), env, ctx());
assert.equal(badType.status, 400);

const foreign = await worker.fetch(req('/api/exit', {
  method: 'POST',
  origin: 'https://evil.example',
  body: { review: 'nope' }
}), env, ctx());
assert.equal(foreign.status, 403);

const noMail = {
  EXIT: kv(),
  EXIT_READ_TOKEN: 'test-token'
};
const c5 = ctx();
const stillSaved = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'signup', email: 'pat@example.com', signups: 'Evening Prayer' }
}), noMail, c5);
assert.equal(stillSaved.status, 200);
await Promise.all(c5.pending);

const failing = {
  EXIT: kv(),
  EXIT_READ_TOKEN: 'test-token',
  NOTIFY_EMAIL: 'notify@example.com',
  EMAIL: { async send() { throw new Error('smtp down'); } }
};
const c6 = ctx();
const savedDespiteMail = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'sponsor', name: 'Ann', email: 'ann@example.com', business: 'Shop' }
}), failing, c6);
assert.equal(savedDespiteMail.status, 200);
await Promise.all(c6.pending);

console.log('trd-exit worker tests passed');
