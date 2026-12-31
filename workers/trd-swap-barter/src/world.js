/* World History Map API. Reading is public. Submitting needs Exchange membership. */
import { WORLD_BY_SLUG, WORLD_COUNTRIES } from './world-countries.js';

const LABELS = ['sourced', 'personal', 'disputed'];
const REPORT_REASONS = ['wrong_or_misleading', 'hateful_or_abusive', 'personal_information', 'spam', 'other'];
const STATUSES = ['pending', 'approved', 'sent_back', 'rejected'];

const SAMPLE_ENTRIES = [
  {
    id: 'sample-kenya-nairobi-market',
    country_slug: 'kenya',
    title: 'Sample: Saturday market stories in Nairobi',
    story: 'Sample entry. A writer remembers weekend markets where elders traded family news along with fruit and cloth. This sample shows a Sourced label and a numbered source list.',
    original_language: 'English',
    claim_label: 'sourced',
    sources: [
      { n: 1, citation: 'Sample source: community oral history notes, Nairobi, 1998.', url: '' },
      { n: 2, citation: 'Sample source: local market association leaflet, 2004.', url: '' }
    ]
  },
  {
    id: 'sample-kenya-family-radio',
    country_slug: 'kenya',
    title: 'Sample: The evening radio in our kitchen',
    story: 'Sample entry. This is a Personal account of gathering around a kitchen radio for the evening news and music. It is the writer’s own account.',
    original_language: 'Swahili',
    claim_label: 'personal',
    sources: []
  },
  {
    id: 'sample-kenya-road-dates',
    country_slug: 'kenya',
    title: 'Sample: When the old road was paved',
    story: 'Sample entry. One account dates the paving of a village road to the late 1970s. Other accounts disagree, so this sample uses the Disputed label.',
    original_language: 'English',
    claim_label: 'disputed',
    sources: [],
    counters: ['sample-kenya-road-counter']
  },
  {
    id: 'sample-kenya-road-counter',
    country_slug: 'kenya',
    title: 'Sample: A later date for the village road',
    story: 'Sample entry. A counter-account says the same village road was paved later, after a harvest season remembered by neighbors.',
    original_language: 'English',
    claim_label: 'personal',
    sources: []
  },
  {
    id: 'sample-japan-festival-lanterns',
    country_slug: 'japan',
    title: 'Sample: Lanterns on the summer street',
    story: 'Sample entry. A Personal account of neighbors hanging paper lanterns before a summer festival, and the walk home after the drums stopped.',
    original_language: 'Japanese',
    claim_label: 'personal',
    sources: []
  },
  {
    id: 'sample-mexico-plaza-band',
    country_slug: 'mexico',
    title: 'Sample: Sunday band in the plaza',
    story: 'Sample entry. A Sourced sample about a town plaza band, with a numbered source list for the reader.',
    original_language: 'Spanish',
    claim_label: 'sourced',
    sources: [
      { n: 1, citation: 'Sample source: town cultural calendar, 1986.', url: '' }
    ]
  }
];

export const WORLD_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS world_entries (id TEXT PRIMARY KEY, country_slug TEXT NOT NULL, title TEXT NOT NULL, story TEXT NOT NULL, original_language TEXT NOT NULL, claim_label TEXT NOT NULL, show_handle INTEGER NOT NULL DEFAULT 0, handle TEXT, member_id TEXT, status TEXT NOT NULL, is_sample INTEGER NOT NULL DEFAULT 0, admin_note TEXT, created_at TEXT NOT NULL, moderated_at TEXT);
CREATE TABLE IF NOT EXISTS world_sources (id TEXT PRIMARY KEY, entry_id TEXT NOT NULL, n INTEGER NOT NULL, citation TEXT NOT NULL, url TEXT);
CREATE TABLE IF NOT EXISTS world_counters (entry_id TEXT NOT NULL, counter_id TEXT NOT NULL, PRIMARY KEY (entry_id, counter_id));
CREATE TABLE IF NOT EXISTS world_reports (id TEXT PRIMARY KEY, entry_id TEXT NOT NULL, reason TEXT NOT NULL, detail TEXT, reporter_handle TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS world_suspensions (handle TEXT PRIMARY KEY, reason TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_world_entries_country ON world_entries(country_slug, status, created_at);
CREATE INDEX IF NOT EXISTS idx_world_entries_status ON world_entries(status, created_at);
CREATE INDEX IF NOT EXISTS idx_world_sources_entry ON world_sources(entry_id, n);
CREATE INDEX IF NOT EXISTS idx_world_reports_status ON world_reports(status, created_at);
`;

function publicEntry(row, sources, counters) {
  const show = !!row.show_handle && row.handle;
  return {
    id: row.id,
    country: row.country_slug,
    countryName: (WORLD_BY_SLUG.get(row.country_slug) || {}).name || row.country_slug,
    title: row.title,
    story: row.story,
    originalLanguage: row.original_language,
    label: row.claim_label,
    sample: !!row.is_sample,
    author: show ? row.handle : 'Anonymous contributor',
    showHandle: !!row.show_handle,
    status: row.status,
    adminNote: row.status === 'sent_back' ? row.admin_note || '' : undefined,
    createdAt: row.created_at,
    sources: sources || [],
    counters: counters || []
  };
}

async function sourcesFor(env, entryId) {
  const rows = await env.DB.prepare('SELECT n, citation, url FROM world_sources WHERE entry_id = ? ORDER BY n ASC').bind(entryId).all();
  return (rows.results || []).map((r) => ({ n: r.n, citation: r.citation, url: r.url || '' }));
}

async function countersFor(env, entryId) {
  const rows = await env.DB.prepare(
    `SELECT e.id, e.title, e.country_slug, e.claim_label, e.is_sample
     FROM world_counters c JOIN world_entries e ON e.id = c.counter_id
     WHERE c.entry_id = ? AND e.status = 'approved'`
  ).bind(entryId).all();
  return (rows.results || []).map((r) => ({
    id: r.id,
    title: r.title,
    country: r.country_slug,
    label: r.claim_label,
    sample: !!r.is_sample
  }));
}

async function hydrate(env, row, { includeNote = false } = {}) {
  const entry = publicEntry(row, await sourcesFor(env, row.id), await countersFor(env, row.id));
  if (includeNote) entry.adminNote = row.admin_note || '';
  if (includeNote) entry.handle = row.handle || '';
  return entry;
}

export async function seedWorldSamples(env) {
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM world_entries WHERE is_sample = 1').first();
  if (count && count.n > 0) return;
  const now = new Date().toISOString();
  for (const sample of SAMPLE_ENTRIES) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO world_entries
       (id, country_slug, title, story, original_language, claim_label, show_handle, handle, member_id, status, is_sample, admin_note, created_at, moderated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, NULL, 'approved', 1, NULL, ?, ?)`
    ).bind(sample.id, sample.country_slug, sample.title, sample.story, sample.original_language, sample.claim_label, now, now).run();
    for (const source of sample.sources || []) {
      await env.DB.prepare(
        'INSERT OR IGNORE INTO world_sources (id, entry_id, n, citation, url) VALUES (?, ?, ?, ?, ?)'
      ).bind(`${sample.id}-s${source.n}`, sample.id, source.n, source.citation, source.url || '').run();
    }
  }
  for (const sample of SAMPLE_ENTRIES) {
    for (const counterId of sample.counters || []) {
      await env.DB.prepare('INSERT OR IGNORE INTO world_counters (entry_id, counter_id) VALUES (?, ?)').bind(sample.id, counterId).run();
    }
  }
}

function parseSources(body, clip) {
  const raw = Array.isArray(body.sources) ? body.sources : [];
  const out = [];
  for (const item of raw.slice(0, 12)) {
    const citation = clip(typeof item === 'string' ? item : item && item.citation, 400);
    const url = clip(item && item.url, 300);
    if (!citation) continue;
    if (url && !/^https?:\/\//i.test(url)) continue;
    out.push({ citation, url });
  }
  return out;
}

export async function handleWorld(request, env, url, path, h) {
  const { json, clip, rateLimit, requireMember, requireAdmin, memberFromRequest, containsPii, randomToken } = h;

  if (request.method === 'GET' && path === '/api/swap/world/countries') {
    return json(request, env, { countries: WORLD_COUNTRIES });
  }

  if (request.method === 'GET' && path === '/api/swap/world/entries') {
    const country = clip(url.searchParams.get('country'), 80);
    const label = clip(url.searchParams.get('label'), 24);
    if (country && !WORLD_BY_SLUG.has(country)) return json(request, env, { error: 'unknown country' }, 404);
    let sql = "SELECT * FROM world_entries WHERE status = 'approved'";
    const binds = [];
    if (country) { sql += ' AND country_slug = ?'; binds.push(country); }
    if (label && LABELS.includes(label)) { sql += ' AND claim_label = ?'; binds.push(label); }
    sql += ' ORDER BY is_sample DESC, created_at DESC LIMIT 100';
    const stmt = env.DB.prepare(sql);
    const rows = binds.length ? await stmt.bind(...binds).all() : await stmt.all();
    const entries = [];
    for (const row of rows.results || []) entries.push(await hydrate(env, row));
    return json(request, env, { entries });
  }

  const entryMatch = path.match(/^\/api\/swap\/world\/entries\/([a-z0-9-]+)$/);
  if (request.method === 'GET' && entryMatch) {
    const row = await env.DB.prepare('SELECT * FROM world_entries WHERE id = ?').bind(entryMatch[1]).first();
    if (!row) return json(request, env, { error: 'not found' }, 404);
    const member = await memberFromRequest(env, request);
    const owner = member && row.member_id && member.id === row.member_id;
    const admin = member && member.is_admin;
    if (row.status !== 'approved' && !owner && !admin) return json(request, env, { error: 'not found' }, 404);
    return json(request, env, { entry: await hydrate(env, row, { includeNote: !!(owner || admin) }) });
  }

  if (request.method === 'POST' && path === '/api/swap/world/entries') {
    if (!(await rateLimit(env, request, 'worldsub', 5, 60 * 60 * 1000))) return json(request, env, { error: 'rate limited' }, 429);
    const got = await requireMember(env, request);
    if (got.error) return got.error;
    const suspended = await env.DB.prepare('SELECT handle FROM world_suspensions WHERE handle = ?').bind(got.member.handle).first();
    if (suspended) return json(request, env, { error: 'this handle is suspended from World submissions' }, 403);
    const body = await h.readJson(request);
    const country = clip(body.country, 80);
    const title = clip(body.title, 140);
    const story = clip(body.story, 8000);
    const originalLanguage = clip(body.originalLanguage || body.original_language, 40);
    const label = clip(body.label, 24);
    const rules = !!body.rulesAccepted;
    if (!WORLD_BY_SLUG.has(country)) return json(request, env, { error: 'choose a country from the list' }, 400);
    if (!title || title.length < 4) return json(request, env, { error: 'title required' }, 400);
    if (!story || story.length < 20) return json(request, env, { error: 'story required' }, 400);
    if (!originalLanguage) return json(request, env, { error: 'original language required' }, 400);
    if (!LABELS.includes(label)) return json(request, env, { error: 'claim label required' }, 400);
    if (!rules) return json(request, env, { error: 'community rules must be accepted' }, 400);
    if (containsPii(title) || containsPii(story)) return json(request, env, { error: 'remove personal contact details' }, 400);
    const sources = parseSources(body, clip);
    if (label === 'sourced' && sources.length < 1) return json(request, env, { error: 'sourced entries need at least one source' }, 400);
    const id = `wh-${randomToken(8).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO world_entries
       (id, country_slug, title, story, original_language, claim_label, show_handle, handle, member_id, status, is_sample, admin_note, created_at, moderated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, ?, NULL)`
    ).bind(id, country, title, story, originalLanguage, label, body.showHandle ? 1 : 0, got.member.handle, got.member.id, now).run();
    let n = 1;
    for (const source of sources) {
      await env.DB.prepare('INSERT INTO world_sources (id, entry_id, n, citation, url) VALUES (?, ?, ?, ?, ?)').bind(`${id}-s${n}`, id, n, source.citation, source.url).run();
      n += 1;
    }
    const counters = Array.isArray(body.counterIds) ? body.counterIds : [];
    for (const counterId of counters.slice(0, 8)) {
      const cid = clip(counterId, 80);
      const other = await env.DB.prepare("SELECT id FROM world_entries WHERE id = ? AND status = 'approved'").bind(cid).first();
      if (other) await env.DB.prepare('INSERT OR IGNORE INTO world_counters (entry_id, counter_id) VALUES (?, ?)').bind(id, other.id).run();
    }
    return json(request, env, { ok: true, id, status: 'pending' });
  }

  if (request.method === 'GET' && path === '/api/swap/world/mine') {
    const got = await requireMember(env, request);
    if (got.error) return got.error;
    const rows = await env.DB.prepare('SELECT * FROM world_entries WHERE member_id = ? ORDER BY created_at DESC').bind(got.member.id).all();
    const entries = [];
    for (const row of rows.results || []) entries.push(await hydrate(env, row, { includeNote: true }));
    return json(request, env, { entries });
  }

  if (request.method === 'POST' && path === '/api/swap/world/reports') {
    if (!(await rateLimit(env, request, 'worldrep', 10, 60 * 60 * 1000))) return json(request, env, { error: 'rate limited' }, 429);
    const body = await h.readJson(request);
    const entryId = clip(body.entryId, 80);
    const reason = clip(body.reason, 40);
    const detail = clip(body.detail, 400);
    if (!REPORT_REASONS.includes(reason)) return json(request, env, { error: 'choose a report reason' }, 400);
    const entry = await env.DB.prepare("SELECT id FROM world_entries WHERE id = ? AND status = 'approved'").bind(entryId).first();
    if (!entry) return json(request, env, { error: 'not found' }, 404);
    const member = await memberFromRequest(env, request);
    const id = `wr-${randomToken(8).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16)}`;
    await env.DB.prepare(
      'INSERT INTO world_reports (id, entry_id, reason, detail, reporter_handle, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, entryId, reason, detail, member ? member.handle : null, 'pending', new Date().toISOString()).run();
    return json(request, env, { ok: true });
  }

  if (path.startsWith('/api/swap/world/admin/')) {
    const got = await requireAdmin(env, request);
    if (got.error) return got.error;

    if (request.method === 'GET' && path === '/api/swap/world/admin/queue') {
      const status = clip(url.searchParams.get('status') || 'pending', 24);
      const rows = status === 'all'
        ? await env.DB.prepare('SELECT * FROM world_entries WHERE is_sample = 0 ORDER BY created_at DESC').all()
        : await env.DB.prepare('SELECT * FROM world_entries WHERE is_sample = 0 AND status = ? ORDER BY created_at DESC').bind(STATUSES.includes(status) ? status : 'pending').all();
      const entries = [];
      for (const row of rows.results || []) entries.push(await hydrate(env, row, { includeNote: true }));
      return json(request, env, { entries });
    }

    if (request.method === 'POST' && path === '/api/swap/world/admin/moderate') {
      const body = await h.readJson(request);
      const id = clip(body.id, 80);
      const action = clip(body.action, 24);
      const note = clip(body.note, 400);
      const row = await env.DB.prepare('SELECT * FROM world_entries WHERE id = ?').bind(id).first();
      if (!row) return json(request, env, { error: 'not found' }, 404);
      const next = action === 'approve' ? 'approved' : action === 'send_back' ? 'sent_back' : action === 'reject' ? 'rejected' : '';
      if (!next) return json(request, env, { error: 'unknown action' }, 400);
      if ((next === 'sent_back' || next === 'rejected') && !note) return json(request, env, { error: 'moderation note required' }, 400);
      await env.DB.prepare('UPDATE world_entries SET status = ?, admin_note = ?, moderated_at = ? WHERE id = ?').bind(next, note, new Date().toISOString(), id).run();
      if (next === 'approved' && row.claim_label === 'disputed') {
        const others = await env.DB.prepare("SELECT id FROM world_entries WHERE country_slug = ? AND status = 'approved' AND id != ? LIMIT 5").bind(row.country_slug, id).all();
        for (const other of others.results || []) {
          await env.DB.prepare('INSERT OR IGNORE INTO world_counters (entry_id, counter_id) VALUES (?, ?)').bind(id, other.id).run();
        }
      }
      return json(request, env, { ok: true, status: next });
    }

    if (request.method === 'GET' && path === '/api/swap/world/admin/reports') {
      const rows = await env.DB.prepare('SELECT * FROM world_reports ORDER BY created_at DESC').all();
      return json(request, env, { reports: rows.results || [] });
    }

    if (request.method === 'POST' && path === '/api/swap/world/admin/reports') {
      const body = await h.readJson(request);
      const id = clip(body.id, 80);
      const action = clip(body.action, 24);
      const next = action === 'resolve' ? 'resolved' : action === 'dismiss' ? 'dismissed' : '';
      if (!next) return json(request, env, { error: 'unknown action' }, 400);
      await env.DB.prepare('UPDATE world_reports SET status = ? WHERE id = ?').bind(next, id).run();
      return json(request, env, { ok: true, status: next });
    }

    if (request.method === 'POST' && path === '/api/swap/world/admin/suspend') {
      const body = await h.readJson(request);
      const handle = clip(body.handle, 24).replace(/^@+/, '').toLowerCase();
      const reason = clip(body.reason, 200);
      if (!handle) return json(request, env, { error: 'handle required' }, 400);
      await env.DB.prepare('INSERT OR REPLACE INTO world_suspensions (handle, reason, created_at) VALUES (?, ?, ?)').bind(handle, reason, new Date().toISOString()).run();
      return json(request, env, { ok: true, handle });
    }

    return json(request, env, { error: 'not found' }, 404);
  }

  return null;
}
