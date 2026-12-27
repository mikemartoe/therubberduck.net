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

const env = { EXIT: kv(), EXIT_READ_TOKEN: 'test-token' };

const health = await worker.fetch(req('/api/exit/health'), env);
assert.equal(health.status, 200);
assert.equal((await health.json()).ok, true);

const saved = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { brought: 'Just Exploring', found: 'Yes', rating: '5', review: 'Solid', name: 'Pat', public_ok: 'yes', page: 'https://therubberduck.net/' }
}), env);
assert.equal(saved.status, 200);
const savedBody = await saved.json();
assert.equal(savedBody.success, true);
assert.ok(savedBody.id);

const denied = await worker.fetch(req('/api/exit/report'), env);
assert.equal(denied.status, 401);

const report = await worker.fetch(req('/api/exit/report', { token: 'test-token' }), env);
assert.equal(report.status, 200);
const reportBody = await report.json();
assert.equal(reportBody.count, 1);
assert.equal(reportBody.submissions[0].review, 'Solid');

const foreign = await worker.fetch(req('/api/exit', {
  method: 'POST',
  origin: 'https://evil.example',
  body: { review: 'nope' }
}), env);
assert.equal(foreign.status, 403);

console.log('trd-exit worker tests passed');
