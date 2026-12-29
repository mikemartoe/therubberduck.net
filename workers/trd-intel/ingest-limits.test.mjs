import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.js';

const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const HOUR = 3600000;

function setup(fullSchema = false) {
  const db = new DatabaseSync(':memory:');
  db.exec(fullSchema ? schema : schema.split('-- Low-read ingestion rate counters.')[0]);
  const log = [];
  let fail = false;
  let failInit = false;
  const prepare = (sql, args = []) => ({
    sql,
    bind: (...values) => prepare(sql, values),
    async first() {
      check(sql);
      log.push({ sql, args });
      return db.prepare(sql).get(...args) ?? null;
    },
    async all() {
      check(sql);
      log.push({ sql, args });
      return { results: db.prepare(sql).all(...args) };
    },
    async run() {
      check(sql);
      log.push({ sql, args });
      const result = db.prepare(sql).run(...args);
      return { success: true, meta: { changes: Number(result.changes) } };
    },
  });
  function check(sql) {
    if (fail) throw new Error('database unavailable');
    if (failInit && sql.startsWith('CREATE TRIGGER')) throw new Error('initialization failed');
  }
  const DB = {
    prepare,
    async batch(stmts) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const st of stmts) out.push(await st.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
  const env = { DB, IP_SALT: 'test-salt', INTEL_PASSWORD: 'test-password', SESSION_SECRET: 'test-secret' };
  // Keep automatic maintenance from obscuring ingestion queries.
  db.prepare("INSERT INTO cron_meta (key,value,updated_at) VALUES ('last_maint_ms',?,?)").run(String(Date.now()), Date.now());
  return {
    db, env, log,
    setFail(v) { fail = v; },
    setFailInit(v) { failInit = v; },
  };
}

const ipHash = (ip) => createHash('sha256').update('test-salt:' + ip).digest('hex').slice(0, 32);

function seed(db, { ts = Date.now(), ip = '192.0.2.1', sid = 'seed' } = {}) {
  db.prepare("INSERT INTO events (ts,session_id,visitor_id,ip_hash,event_type) VALUES (?,?,?,?, 'form_submit')")
    .run(ts, sid, 'visitor', ipHash(ip));
}

async function send(t, sid, ip = '198.51.100.1', count = 1) {
  const pending = [];
  const req = new Request('https://therubberduck.net/api/intel', {
    method: 'POST',
    headers: { Origin: 'https://therubberduck.net', 'Content-Type': 'application/json', 'CF-Connecting-IP': ip, 'User-Agent': 'Mozilla/5.0' },
    body: JSON.stringify({
      sid, vid: 'visitor-' + sid, landing: '/',
      events: Array.from({ length: count }, () => ({ t: 'pageview', ts: Date.now(), p: '/' })),
    }),
  });
  const res = await worker.fetch(req, t.env, { waitUntil: (p) => pending.push(p) });
  await Promise.all(pending);
  return res.status;
}
const count = (db, sid) => Number(db.prepare('SELECT COUNT(*) c FROM events WHERE session_id=?').get(sid).c);
const total = (db) => Number(db.prepare('SELECT COALESCE(SUM(event_count),0) c FROM ingest_hourly_counts').get().c);

test('initializes from recent events and counts batches and other writers', async () => {
  for (const full of [false, true]) {
    const t = setup(full);
    seed(t.db, { ts: Date.now() - 2 * HOUR });
    seed(t.db, { ts: Date.now() - 26 * HOUR });
    assert.equal(await send(t, 'first', '198.51.100.1', 3), 204);
    assert.equal(count(t.db, 'first'), 3);
    assert.equal(t.db.prepare("SELECT events_count FROM sessions WHERE session_id='first'").get().events_count, 3);
    assert.equal(total(t.db), 4);
    seed(t.db, { sid: 'exit-form' });
    assert.equal(total(t.db), 5);

    t.log.length = 0;
    assert.equal(await send(t, 'second'), 204);
    assert.equal(total(t.db), 6);
    assert.equal(t.log.some((q) => /SELECT COUNT\(\*\) AS c FROM events WHERE ts >=/.test(q.sql)), false);
    const limit = t.log.find((q) => q.sql.includes('AS ip_count'));
    const plan = t.db.prepare('EXPLAIN QUERY PLAN ' + limit.sql).all(...limit.args).map((r) => r.detail).join('\n');
    assert.match(plan, /idx_events_iphash_ts/);
    assert.match(plan, /SEARCH ingest_hourly_counts USING INTEGER PRIMARY KEY/);
  }
});

test('enforces the existing rolling per-IP hourly cap', async () => {
  const t = setup();
  assert.equal(await send(t, 'init'), 204);
  for (let i = 0; i < 200; i++) seed(t.db, { ip: '192.0.2.10', ts: Date.now() - 30 * 60000 });
  for (let i = 0; i < 200; i++) seed(t.db, { ip: '192.0.2.11', ts: Date.now() - 61 * 60000 });
  assert.equal(await send(t, 'blocked-ip', '192.0.2.10'), 204);
  assert.equal(count(t.db, 'blocked-ip'), 0);
  assert.equal(await send(t, 'allowed-ip', '192.0.2.11'), 204);
  assert.equal(count(t.db, 'allowed-ip'), 1);
});

test('enforces the global daily cap and releases it as old hours expire', async () => {
  const t = setup();
  assert.equal(await send(t, 'init'), 204);
  const hour = Math.floor(Date.now() / HOUR);
  t.db.prepare('INSERT INTO ingest_hourly_counts(hour_bucket,event_count) VALUES (?,80000) ON CONFLICT(hour_bucket) DO UPDATE SET event_count=80000').run(hour - 2);
  assert.equal(await send(t, 'blocked-global'), 204);
  assert.equal(count(t.db, 'blocked-global'), 0);
  t.db.prepare('INSERT INTO ingest_hourly_counts(hour_bucket,event_count) VALUES (?,80000)').run(hour - 26);
  t.db.prepare('UPDATE ingest_hourly_counts SET event_count=0 WHERE hour_bucket=?').run(hour - 2);
  assert.equal(await send(t, 'released'), 204);
  assert.equal(count(t.db, 'released'), 1);
});

test('database and initialization failures return 204 and initialization can retry', async () => {
  const t = setup();
  t.setFailInit(true);
  assert.equal(await send(t, 'failed-init'), 204);
  assert.equal(t.db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE name='ingest_counter_state'").get().c, 0);
  t.setFailInit(false);
  t.setFail(true);
  assert.equal(await send(t, 'unavailable'), 204);
  t.setFail(false);
  assert.equal(await send(t, 'recovered'), 204);
  assert.equal(count(t.db, 'recovered'), 1);
  assert.equal(total(t.db), 1);
});

test('dashboard loads stored events and sessions', async () => {
  const t = setup();
  await send(t, 'dashboard-session');
  const login = await worker.fetch(new Request('https://therubberduck.net/intel/login', {
    method: 'POST',
    body: new URLSearchParams({ username: 'duck', password: 'test-password' }),
    headers: { 'CF-Connecting-IP': '198.51.100.1' },
  }), t.env, { waitUntil() {} });
  assert.equal(login.status, 303);
  const cookie = login.headers.get('Set-Cookie').split(';')[0];
  const page = await worker.fetch(new Request('https://therubberduck.net/intel/', { headers: { Cookie: cookie } }), t.env, { waitUntil() {} });
  assert.equal(page.status, 200);
  const overview = await worker.fetch(new Request('https://therubberduck.net/intel/api/overview', { headers: { Cookie: cookie } }), t.env, { waitUntil() {} });
  assert.equal(overview.status, 200);
  assert.match(await overview.text(), /dashboard-session|visitor-dashboard-session/);
});
