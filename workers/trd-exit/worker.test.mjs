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

function req(path, { method = 'GET', origin = 'https://therubberduck.net', body, token, ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' } = {}) {
  const headers = { Origin: origin, 'User-Agent': ua };
  if (body != null) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  const request = new Request('https://therubberduck.net' + path, {
    method,
    headers,
    body: body != null ? JSON.stringify(body) : undefined
  });
  request.cf = { country: 'US', timezone: 'America/Chicago' };
  return request;
}

function ctx() {
  const pending = [];
  return {
    pending,
    waitUntil(p) { pending.push(Promise.resolve(p)); }
  };
}

const sent = [];
const intelEvents = [];
function intelDb({ fail = false } = {}) {
  return {
    prepare(sql) {
      const stmt = {
        sql,
        args: [],
        bind(...args) { stmt.args = args; return stmt; },
        async first() {
          if (fail) throw new Error('d1 down');
          if (sql.includes('FROM sessions')) {
            if (stmt.args[0] === 'sid-1' && stmt.args[1] === 'vid-1') {
              return {
                session_id: 'sid-1', visitor_id: 'vid-1', ip_hash: 'abc123',
                started_at: Date.now() - 45000,
                landing_path: '/ledger.html', referrer: 'https://example.com/from',
                referrer_host: 'example.com', utm_source: 'x', utm_medium: 'social', utm_campaign: 'drop'
              };
            }
            return null;
          }
          if (sql.includes("event_type = 'search'") && sql.includes('ORDER BY')) {
            return { query: 'epstein', room: 'ledger', result_count: 3, ts: 1700000000000 };
          }
          if (sql.includes('COUNT(*)')) return { c: 2 };
          return null;
        },
        async run() {
          if (fail) throw new Error('d1 down');
          intelEvents.push({ sql, args: stmt.args });
          return { success: true };
        }
      };
      return stmt;
    }
  };
}
const env = {
  EXIT: kv(),
  INTEL: intelDb(),
  EXIT_READ_TOKEN: 'test-token',
  NOTIFY_EMAIL: 'notify@example.com',
  EMAIL: {
    async send(message) { sent.push(message); return { messageId: 'm1' }; }
  }
};

const health = await worker.fetch(req('/api/exit/health'), env, ctx());
assert.equal(health.status, 200);
assert.equal(health.headers.get('X-Robots-Tag'), 'noindex, nofollow');
assert.equal((await health.json()).ok, true);

const c1 = ctx();
const saved = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: {
    type: 'exit', brought: 'Just Exploring', found: 'Yes', rating: '5', review: 'Solid', name: 'Pat', public_ok: 'yes', page: 'https://therubberduck.net/',
    id: 'client-id', at: 'client-at', fields: { review: 'overwrite' }, context: { sid: 'sid-1', vid: 'vid-1', path: '/', page_lang: 'en', browser_lang: 'en-US', opened_by: 'exit-intent', visit_seconds: 42 }
  }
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
assert.equal(sent[0].text.includes('sid-1'), false);
assert.equal(sent[0].text.includes('America/Chicago'), false);

const storedExit = [...env.EXIT.store.entries()].find(([k]) => k.startsWith('sub:exit:'));
const storedExitRow = JSON.parse(storedExit[1]);
assert.equal(storedExitRow.id, savedBody.id);
assert.equal(storedExitRow.submission_id, savedBody.id);
assert.equal(storedExitRow.submitted_at, storedExitRow.at);
assert.notEqual(storedExitRow.id, 'client-id');
assert.equal(storedExitRow.fields.review, 'Solid');
assert.equal(storedExitRow.context.sid, 'sid-1');
assert.equal(storedExitRow.context.country, 'US');
assert.equal(storedExitRow.context.timezone, 'America/Chicago');
assert.equal(storedExitRow.context.device, 'desktop');
assert.equal(storedExitRow.context.opened_by, 'exit-intent');
assert.equal(storedExitRow.context.landing_path, '/ledger.html');
assert.equal(storedExitRow.context.first_referrer, 'https://example.com/from');
assert.equal(storedExitRow.context.utm_source, 'x');
assert.equal(storedExitRow.context.search_count, 2);
assert.equal(storedExitRow.context.last_search.query, 'epstein');
assert.equal(intelEvents.length, 1);
assert.equal(intelEvents[0].args[4], 'form_submit');
assert.equal(intelEvents[0].args[7], 'exit');
assert.equal(intelEvents[0].args[3], 'abc123');
assert.equal(JSON.parse(intelEvents[0].args[10]).submission_id, savedBody.id);
assert.equal(String(intelEvents[0].args[10]).includes('Solid'), false);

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

const noContext = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'suggestion', suggestion: 'No context here' }
}), env, ctx());
assert.equal(noContext.status, 200);

const honey = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'suggestion', suggestion: 'bot', _honey: 'spam' }
}), env, ctx());
assert.equal(honey.status, 200);

const denied = await worker.fetch(req('/api/exit/report'), env, ctx());
assert.equal(denied.status, 401);

const report = await worker.fetch(req('/api/exit/report', { token: 'test-token' }), env, ctx());
const reportBody = await report.json();
assert.equal(reportBody.count, 5);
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

const d1Fail = {
  EXIT: kv(),
  INTEL: intelDb({ fail: true }),
  EXIT_READ_TOKEN: 'test-token'
};
const c7 = ctx();
const savedDespiteD1 = await worker.fetch(req('/api/exit', {
  method: 'POST',
  body: { type: 'suggestion', suggestion: 'Still save', context: { sid: 'sid-1', vid: 'vid-1' } }
}), d1Fail, c7);
assert.equal(savedDespiteD1.status, 200);
await Promise.all(c7.pending);

console.log('trd-exit worker tests passed');
