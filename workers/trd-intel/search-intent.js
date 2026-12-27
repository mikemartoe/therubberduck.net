// TRD Intelligence: Search Intent
// Builds per-search "intent" records server-side from events already stored in D1,
// so historical searches are covered without any client-side change.
// Pure functions only (no Worker APIs) so they can be unit tested with node.

export const OPEN_TYPES = new Set([
  'drop_open', 'drop_lightbox', 'eo_open', 'eo_pdf', 'scif_open', 'scif_download',
  'pdf_download', 'source_click', 'outbound_click', 'rumble_click', 'video_open',
  'listen_open', 'audio_play',
]);

export const SETUP_TEST_IDS = new Set([
  'ab17df61-cadc-431f-aa4b-209cda6bdb03',
  'b64cdff1-b8cb-4a30-862c-5cee1f02df78',
]);

const TYPING_GAP_MS = 20000;
const MAX_EPISODES_RETURNED = 250;

const LOCALE_PREFIX = [
  ['/en-au/', 'en-AU'], ['/fr-ca/', 'fr-CA'], ['/de/', 'de'], ['/es/', 'es'],
  ['/fr/', 'fr'], ['/ja/', 'ja'], ['/nl/', 'nl'], ['/ru/', 'ru'],
];

export function roomLabel(room) {
  const r = String(room || '');
  if (r === 'ledger') return 'Q Drop Ledger';
  if (r === 'eo-trump') return 'EO Library';
  if (r === 'eo-jfk') return 'JFK EO Library';
  if (r === 'scif') return 'SCI[F] Library';
  if (r === 'x') return 'X Archive';
  if (r === 'search') return 'Site Search';
  return r || 'Unknown';
}

export function normQuery(q) {
  return String(q == null ? '' : q).trim().toLowerCase().replace(/\s+/g, ' ');
}

export function levenshtein(a, b) {
  a = String(a); b = String(b);
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
}

// Live search boxes log a search 800 ms after typing pauses, so one typed query
// produces a chain of partial queries ("Foundin" -> "Founding"). A later logged
// search continues the same typing when it extends/shortens the previous text,
// or fixes a typo in a longer phrase.
export function isTypingStep(prevQ, nextQ) {
  const a = normQuery(prevQ);
  const b = normQuery(nextQ);
  if (!a || !b) return false;
  if (a === b) return true;
  if (b.startsWith(a) || a.startsWith(b)) return true;
  const minLen = Math.min(a.length, b.length);
  if (minLen >= 4 && levenshtein(a, b) <= 2 && !/^\d+$/.test(a) && !/^\d+$/.test(b)) return true;
  return false;
}

function tokens(q) {
  return normQuery(q).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function dropNumberKey(q) {
  const s = normQuery(q).replace(/^#+/, '').replace(/^(?:drop|no\.?|number)\s*#?\s*/, '');
  return /^\d+$/.test(s) ? String(Number(s)) : null;
}

export function classifyRelation(prevEp, ep) {
  if (!prevEp) return 'first';
  const a = normQuery(prevEp.query);
  const b = normQuery(ep.query);
  if (a === b) return 'repeat';
  const na = dropNumberKey(a);
  const nb = dropNumberKey(b);
  // Two different numbers in a row are separate lookups, not a rewording.
  if (na && nb) return na === nb ? 'repeat' : 'new_search';
  if (isTypingStep(a, b)) return 'rewording';
  const ta = new Set(tokens(a));
  const tb = tokens(b);
  if (tb.some((t) => t.length >= 3 && ta.has(t))) return 'rewording';
  const maxLen = Math.max(a.length, b.length) || 1;
  if (levenshtein(a, b) / maxLen <= 0.4) return 'rewording';
  // A zero-result search followed soon by an unrelated query is a new lookup,
  // unless the wording itself is similar (handled above).
  return 'new_search';
}

export function languageFromPath(path) {
  const p = String(path || '').toLowerCase();
  for (const [prefix, lang] of LOCALE_PREFIX) {
    if (p.startsWith(prefix) || p === prefix.slice(0, -1)) return lang;
  }
  return '';
}

const etDateFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
const etTimeFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit', hour12: true,
});
const etHourFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hour: 'numeric', hour12: false,
});

export function etDate(ms) {
  return etDateFmt.format(new Date(ms));
}
export function etTime(ms) {
  return etTimeFmt.format(new Date(ms)) + ' ET';
}
export function etHour(ms) {
  const h = Number(etHourFmt.format(new Date(ms)));
  return h === 24 ? 0 : h;
}

export function decodeEntities(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCp(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCp(parseInt(d, 10)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}
function safeCp(n) {
  try { return Number.isFinite(n) ? String.fromCodePoint(n) : ''; } catch { return ''; }
}

export function parseFeed(xml) {
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(String(xml || ''))) && items.length < 200) {
    const block = m[1];
    const t = /<title>([\s\S]*?)<\/title>/.exec(block);
    const d = /<pubDate>([\s\S]*?)<\/pubDate>/.exec(block);
    const l = /<link>([\s\S]*?)<\/link>/.exec(block);
    const ts = d ? Date.parse(d[1].trim()) : NaN;
    if (!t || !Number.isFinite(ts)) continue;
    items.push({
      title: decodeEntities(t[1]).slice(0, 240),
      link: l ? decodeEntities(l[1]).slice(0, 300) : '',
      ts,
      date: etDate(ts),
    });
  }
  items.sort((a, b) => a.ts - b.ts);
  return items;
}

// Headline of THE SIGNAL for an ET day: the newest item published that day, or if
// nothing was published that day, the newest item published before it.
export function headlineForDate(items, date) {
  let sameDay = null;
  let before = null;
  for (const it of items) {
    if (it.date === date) sameDay = it;
    else if (it.date < date) before = it;
  }
  const pick = sameDay || before;
  if (!pick) return null;
  return { title: pick.title, link: pick.link, published: pick.date, same_day: !!sameDay };
}

function parseMeta(s) {
  if (!s) return null;
  try { const m = JSON.parse(s); return m && typeof m === 'object' ? m : null; } catch { return null; }
}

function groupBySession(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.session_id)) map.set(r.session_id, []);
    map.get(r.session_id).push(r);
  }
  for (const list of map.values()) list.sort((a, b) => a.ts - b.ts || (a.id || 0) - (b.id || 0));
  return map;
}

function countVersion(row) {
  const m = parseMeta(row && row.meta_json);
  return m && Number(m.rcv) >= 2 ? 2 : 1;
}

// The query the visitor settled on inside one typing chain.
// If the last logged step is a strict prefix of an earlier step, the visitor was
// backspacing or clearing, so keep the most recent longer step that ends with that prefix.
export function settledStep(steps) {
  if (!steps.length) return null;
  const last = steps[steps.length - 1];
  const lastN = normQuery(last.query);
  let pick = last;
  for (let i = 0; i < steps.length - 1; i++) {
    const s = normQuery(steps[i].query);
    if (s.length > lastN.length && s.startsWith(lastN)) pick = steps[i];
  }
  return pick;
}

function isClearingFragment(prevQuery, query) {
  const a = normQuery(prevQuery);
  const b = normQuery(query);
  return !!a && !!b && b.length < a.length && a.startsWith(b);
}

// Collapse logged search rows of one visit into typed-search episodes.
// Partial typing is merged, backspacing keeps the completed query, and a later
// fragment left while clearing the box is not counted as a new search.
export function buildEpisodes(searchRows) {
  const chains = [];
  let cur = null;
  for (const r of searchRows) {
    const q = String(r.query || '').trim();
    if (!q) continue;
    const step = {
      query: q,
      result_count: r.result_count == null ? null : Number(r.result_count),
      count_version: countVersion(r),
      ts: r.ts,
    };
    if (cur && cur.room === (r.room || '') && r.ts - cur.end_ts <= TYPING_GAP_MS && isTypingStep(cur.steps[cur.steps.length - 1].query, q)) {
      cur.steps.push(step);
      cur.end_ts = r.ts;
      continue;
    }
    cur = {
      session_id: r.session_id,
      room: r.room || '',
      path: r.path || '',
      start_ts: r.ts,
      end_ts: r.ts,
      steps: [step],
    };
    chains.push(cur);
  }

  const eps = [];
  for (const chain of chains) {
    const settled = settledStep(chain.steps);
    const ep = {
      session_id: chain.session_id,
      room: chain.room,
      path: chain.path,
      query: settled.query,
      result_count: settled.result_count,
      count_version: settled.count_version,
      start_ts: chain.start_ts,
      end_ts: chain.end_ts,
      steps: chain.steps.map((s) => s.query),
      cleared_after: settled !== chain.steps[chain.steps.length - 1],
    };
    const prev = eps.length ? eps[eps.length - 1] : null;
    if (prev && prev.room === ep.room && isClearingFragment(prev.query, ep.query)) {
      // Logged while the previous query was being cleared or shortened toward the next one.
      prev.cleared_after = true;
      continue;
    }
    eps.push(ep);
  }
  return eps;
}

// Bare 19xx/20xx on the Q Drop Ledger is read as a calendar year, not a drop number.
export function ledgerYearQuery(room, query) {
  return room === 'ledger' && /^(19|20)\d{2}$/.test(normQuery(query));
}

// Historical capture stored the first number in the count line ("Showing 1-20 of 300"),
// so only a recorded 0 is reliable unless the client marked the row as count version 2.
export function reliableResultCount(room, count, version) {
  if (count == null || !Number.isFinite(Number(count))) return null;
  const n = Number(count);
  if (n === 0) return 0;
  if (Number(version) >= 2) return n;
  return null;
}

function openLabel(e) {
  const t = String(e.target || '');
  switch (e.event_type) {
    case 'drop_open': case 'drop_lightbox': return 'Q Drop ' + (t.replace(/^drop-/i, '') || '');
    case 'eo_open': return t || 'Executive order';
    case 'eo_pdf': return 'EO PDF ' + t;
    case 'scif_open': return 'SCI[F] file ' + t;
    case 'scif_download': return 'SCI[F] download ' + t;
    case 'pdf_download': return 'PDF ' + t;
    case 'source_click': return 'Source ' + t;
    case 'outbound_click': return 'Outbound ' + t;
    case 'rumble_click': return 'Rumble ' + t;
    case 'video_open': return 'Video Room';
    case 'listen_open': return 'Listening Room';
    case 'audio_play': return 'Audio ' + t;
    default: return e.event_type + (t ? ' ' + t : '');
  }
}

function isFormLike(type) {
  return type === 'form_submit' || /signup|sign_up|subscribe|newsletter|share|save|bookmark/i.test(type);
}

// Strip every identifying field from a form submission. Only exit-interview
// answers are kept; names, emails and free contact fields are never returned.
export function sanitizeSubmission(row) {
  if (!row || typeof row !== 'object') return null;
  const id = String(row.submission_id || row.id || '');
  if (SETUP_TEST_IDS.has(id)) return null;
  const f = row.fields && typeof row.fields === 'object' ? row.fields : row;
  const probe = [f.suggestion, f.message, f.page, f.review].map((v) => String(v || '')).join(' ');
  if (/setup test|site setup/i.test(probe)) return null;
  const c = row.context && typeof row.context === 'object' ? row.context : {};
  const at = Date.parse(row.submitted_at || row.at || '') || 0;
  const type = String(row.type || 'exit').slice(0, 20);
  const out = {
    submission_id: id,
    type,
    at,
    sid: String(c.sid || '').slice(0, 64),
    page_lang: String(c.page_lang || '').slice(0, 32),
    browser_lang: String(c.browser_lang || '').slice(0, 32),
    path: String(c.path || '').slice(0, 256),
  };
  if (type === 'exit') {
    out.brought = String(f.brought || '').slice(0, 400);
    out.found = String(f.found || '').slice(0, 400);
    out.rating = String(f.rating || '').slice(0, 40);
    out.review = String(f.review || '').slice(0, 2000);
  }
  return out;
}

export function buildSearchIntent({ searches, sessionEvents, sessions, submissions, feedItems, sinceMs, range }) {
  const sessMap = new Map((sessions || []).map((s) => [s.session_id, s]));
  const evBySession = groupBySession(sessionEvents || []);
  const searchBySession = groupBySession((searches || []).filter((r) => r.event_type === 'search'));

  const subsBySid = new Map();
  const cleanSubs = [];
  for (const raw of submissions || []) {
    const s = sanitizeSubmission(raw);
    if (!s) continue;
    cleanSubs.push(s);
    if (s.sid) {
      if (!subsBySid.has(s.sid)) subsBySid.set(s.sid, []);
      subsBySid.get(s.sid).push(s);
    }
  }

  const records = [];
  for (const [sid, rows] of searchBySession) {
    const eps = buildEpisodes(rows);
    const evs = evBySession.get(sid) || [];
    const sess = sessMap.get(sid) || {};
    const subs = subsBySid.get(sid) || [];
    const lastTs = Math.max(Number(sess.last_seen_at) || 0, evs.length ? evs[evs.length - 1].ts : 0);
    const sessionLang = (() => {
      for (const e of evs) { const l = languageFromPath(e.path); if (l) return l; }
      return languageFromPath(sess.landing_path);
    })();
    const subLang = (subs.find((s) => s.page_lang || s.browser_lang) || {});
    const formsInVisit = evs.filter((e) => isFormLike(e.event_type)).map((e) => ({
      type: e.event_type === 'form_submit' ? ('form: ' + (e.target || 'form')) : e.event_type,
      ts: e.ts,
    }));
    for (const s of subs) {
      if (!formsInVisit.some((f) => f.type === 'form: ' + s.type)) formsInVisit.push({ type: 'form: ' + s.type, ts: s.at });
    }

    eps.forEach((ep, i) => {
      if (ep.start_ts < sinceMs) return; // earlier searches only serve as context
      const prev = i > 0 ? eps[i - 1] : null;
      const next = i + 1 < eps.length ? eps[i + 1] : null;
      const nextStart = next ? next.start_ts : Infinity;
      const relation = classifyRelation(prev, ep);

      let opened = null;
      let openedBeforeNext = false;
      for (const e of evs) {
        if (e.ts < ep.start_ts) continue;
        if (!OPEN_TYPES.has(e.event_type)) continue;
        opened = { type: e.event_type, label: openLabel(e).slice(0, 220), seconds_after: Math.max(0, Math.round((e.ts - ep.end_ts) / 1000)) };
        openedBeforeNext = e.ts < nextStart;
        break;
      }
      const reliable = reliableResultCount(ep.room, ep.result_count, ep.count_version);
      const yearRead = ledgerYearQuery(ep.room, ep.query);

      const elapsedAfter = Math.max(0, Math.round((lastTs - ep.end_ts) / 1000));

      const formsAfter = formsInVisit.filter((f) => !f.ts || f.ts >= ep.start_ts).map((f) => f.type);
      const exit = subs.filter((s) => s.type === 'exit').map((s) => ({
        brought: s.brought, found: s.found, rating: s.rating, review: s.review,
      }));

      const lang = languageFromPath(ep.path) || sessionLang || subLang.page_lang || subLang.browser_lang || 'en';
      const langSource = (languageFromPath(ep.path) || sessionLang) ? 'page path' : (subLang.page_lang || subLang.browser_lang) ? 'form context' : 'default (English page)';
      const date = etDate(ep.start_ts);

      records.push({
        session_id: sid,
        ts: ep.start_ts,
        time_et: etTime(ep.start_ts),
        date_et: date,
        hour_et: etHour(ep.start_ts),
        query: ep.query,
        room: ep.room,
        room_label: roomLabel(ep.room),
        result_count: reliable,
        result_count_recorded: ep.result_count,
        result_count_known: reliable != null,
        zero_results: reliable === 0,
        year_read: yearRead,
        cleared_after: !!ep.cleared_after,
        typing_steps: ep.steps.length,
        typed_variants: ep.steps.length > 1 ? ep.steps.slice(0, 12) : [],
        relation,
        rewording: relation === 'rewording',
        previous_query: prev ? prev.query : '',
        before: {
          landing_path: sess.landing_path || '',
          referrer: sess.referrer_host ? (sess.referrer || sess.referrer_host) : (sess.referrer || ''),
          utm_source: sess.utm_source || '',
          utm_medium: sess.utm_medium || '',
          utm_campaign: sess.utm_campaign || '',
          earlier_searches: eps.slice(Math.max(0, i - 8), i).map((p) => p.query),
          earlier_search_count: i,
        },
        after: {
          next_opened: opened,
          opened_before_next_search: openedBeforeNext,
          active_seconds_after: null,
          elapsed_seconds_after: elapsedAfter,
          searched_again: !!next,
          next_query: next ? next.query : '',
          forms: formsAfter,
        },
        opened_item: openedBeforeNext,
        outcome: openedBeforeNext ? 'opened_item' : (reliable === 0 ? 'no_results' : (reliable != null && reliable > 0 ? 'found_results' : 'results_unknown')),
        context: {
          language: lang,
          language_source: langSource,
          country: sess.country || '',
          device: sess.device_type || '',
          returning: !!sess.is_returning,
        },
        signal_headline: headlineForDate(feedItems || [], date),
        exit_feedback: exit,
      });
    });
  }

  records.sort((a, b) => b.ts - a.ts);

  const zeroMap = new Map();
  const reworded = [];
  const openedList = [];
  const hourCounts = new Array(24).fill(0);
  const queryMap = new Map();
  for (const r of records) {
    hourCounts[r.hour_et]++;
    const key = normQuery(r.query) + '|' + r.room;
    const q = queryMap.get(key) || { query: r.query, room_label: r.room_label, count: 0, zero: 0, found: 0, unknown: 0, opened: 0, reworded: 0, year_read: !!r.year_read };
    q.count++;
    if (r.zero_results) q.zero++;
    else if (r.result_count_known) q.found++;
    else q.unknown++;
    if (r.opened_item) q.opened++;
    if (r.rewording) q.reworded++;
    queryMap.set(key, q);
    if (r.zero_results) {
      const z = zeroMap.get(key) || { query: r.query, room_label: r.room_label, count: 0, sessions: new Set(), last_ts: 0, followed_by: new Set(), year_read: !!r.year_read };
      z.count++;
      z.sessions.add(r.session_id);
      z.last_ts = Math.max(z.last_ts, r.ts);
      if (r.after.next_query) z.followed_by.add(r.after.next_query);
      zeroMap.set(key, z);
    }
    if (r.rewording) reworded.push(r);
    if (r.opened_item) openedList.push(r);
  }

  const zeroRanked = [...zeroMap.values()]
    .map((z) => ({ query: z.query, room_label: z.room_label, count: z.count, visits: z.sessions.size, last_ts: z.last_ts, followed_by: [...z.followed_by].slice(0, 5), year_read: !!z.year_read, note: z.year_read ? 'The Q Drop Ledger reads a bare 19xx or 20xx as a year, not as that drop number.' : '' }))
    .sort((a, b) => b.count - a.count || b.last_ts - a.last_ts)
    .slice(0, 50);

  const visits = new Set(records.map((r) => r.session_id)).size;
  const openedCount = records.filter((r) => r.opened_item).length;
  const visitorCounts = new Map();
  for (const r of records) {
    const sess = sessMap.get(r.session_id) || {};
    const vid = sess.visitor_id || r.session_id;
    visitorCounts.set(vid, (visitorCounts.get(vid) || 0) + 1);
  }
  const topVisitor = [...visitorCounts.values()].sort((a, b) => b - a)[0] || 0;
  const summary = {
    searches: records.length,
    logged_search_events: (searches || []).filter((r) => r.event_type === 'search' && r.ts >= sinceMs).length,
    visits,
    visitors: visitorCounts.size,
    top_visitor_searches: topVisitor,
    top_visitor_share: records.length ? Math.round((topVisitor / records.length) * 1000) / 10 : 0,
    zero_results: records.filter((r) => r.zero_results).length,
    zero_results_year_read: records.filter((r) => r.zero_results && r.year_read).length,
    found_results: records.filter((r) => r.result_count_known && r.result_count > 0).length,
    results_unknown: records.filter((r) => !r.result_count_known).length,
    reworded: reworded.length,
    opened_result: openedCount,
    with_exit_feedback: records.filter((r) => r.exit_feedback.length).length,
    with_forms: records.filter((r) => r.after.forms.length).length,
  };

  const exitRows = cleanSubs.filter((s) => s.type === 'exit' && (!s.at || s.at >= sinceMs)).map((s) => {
    const visitSearches = s.sid ? (searchBySession.get(s.sid) || []) : [];
    const sess = s.sid ? sessMap.get(s.sid) : null;
    return {
      submitted_et: s.at ? (etDate(s.at) + ' ' + etTime(s.at)) : '',
      brought: s.brought, found: s.found, rating: s.rating, review: s.review,
      matched_visit: !!sess || visitSearches.length > 0,
      visit_searches: buildEpisodes(visitSearches).map((e) => e.query).slice(-10),
      landing_path: sess ? (sess.landing_path || '') : '',
      session_id: s.sid && (sess || visitSearches.length) ? s.sid : '',
    };
  });

  const otherForms = cleanSubs.filter((s) => s.type !== 'exit' && (!s.at || s.at >= sinceMs)).length;

  return {
    range: range || '24h',
    summary,
    voice_search: { available: false, note: 'The site has no voice search, so every search here was typed.' },
    tracking_notes: [
      'Searches are rebuilt from events already stored, so past visits are included.',
      'Live search boxes log partial typing; partial steps within 20 seconds are merged into one typed search.',
      'Backspacing keeps the completed query the visitor settled on. A fragment logged while clearing the box is not a new search.',
      'Older result counts are reliable only when they are 0. Other older counts are shown as unknown, because the page count line starts with the first row number.',
      'On the Q Drop Ledger, a bare 19xx or 20xx is searched as a calendar year. Years outside 2017-2022 show no drops even when a drop with that number exists.',
      'The Q Drop Ledger shows full drop text inline, so reading results needs no click. Inline reading is not tracked.',
      'Language comes from the page path (locale folders); form submissions add page and browser language when present.',
      'Time afterward is the time from the search to the last recorded activity in that visit.',
      'Saves and shares are not recorded as events yet, so they are not shown. Form submissions are shown when linked to the visit.',
    ],
    zero_results: zeroRanked,
    top_queries: [...queryMap.values()].sort((a, b) => b.count - a.count).slice(0, 30),
    hours_et: hourCounts.map((count, hour) => ({ hour, count })),
    reworded: reworded.slice(0, 60).map(compact),
    opened: openedList.slice(0, 60).map(compact),
    exit_feedback: exitRows,
    other_form_submissions: otherForms,
    episodes: records.slice(0, MAX_EPISODES_RETURNED),
    episodes_truncated: records.length > MAX_EPISODES_RETURNED,
  };
}

function compact(r) {
  return {
    session_id: r.session_id, ts: r.ts, time_et: r.time_et, query: r.query, room_label: r.room_label,
    result_count: r.result_count, previous_query: r.previous_query, next_query: r.after.next_query,
    relation: r.relation, zero_results: r.zero_results, year_read: r.year_read, outcome: r.outcome,
  };
}
