import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEpisodes, classifyRelation, isTypingStep, languageFromPath, parseFeed,
  headlineForDate, sanitizeSubmission, buildSearchIntent, etDate, roomLabel, settledStep,
} from './search-intent.js';

const T0 = Date.parse('2026-12-25T17:24:23Z');

test('typing steps merge partial queries but keep distinct drop numbers apart', () => {
  assert.equal(isTypingStep('Foundin', 'Founding'), true);
  assert.equal(isTypingStep('13', '130'), true);
  assert.equal(isTypingStep('2015', '201'), true);
  assert.equal(isTypingStep('113', '112'), false);
  assert.equal(isTypingStep('Calsnfer', 'Calandra'), false);
  const rows = [
    { ts: T0, session_id: 's', room: 'ledger', query: 'Foundin', result_count: 1 },
    { ts: T0 + 2000, session_id: 's', room: 'ledger', query: 'Founding', result_count: 1 },
    { ts: T0 + 60000, session_id: 's', room: 'ledger', query: 'Jefferson', result_count: 1 },
  ];
  const eps = buildEpisodes(rows);
  assert.equal(eps.length, 2);
  assert.equal(eps[0].query, 'Founding');
  assert.deepEqual(eps[0].steps, ['Foundin', 'Founding']);
});

test('relation flags rewording, repeats and unrelated new searches', () => {
  const prev = { query: 'Cala', result_count: 0, end_ts: T0 };
  assert.equal(classifyRelation(null, { query: 'x', start_ts: T0 }), 'first');
  assert.equal(classifyRelation(prev, { query: 'calandra', start_ts: T0 + 30000 }), 'rewording');
  assert.equal(classifyRelation({ query: '115', end_ts: T0 }, { query: '115', start_ts: T0 + 60000 }), 'repeat');
  assert.equal(classifyRelation({ query: 'Jefferson', result_count: 1, end_ts: T0 }, { query: '211', start_ts: T0 + 300000 }), 'new_search');
  assert.equal(classifyRelation({ query: '1908', result_count: 0, end_ts: T0 }, { query: 'Founding', start_ts: T0 + 60000 }), 'new_search');
  assert.equal(classifyRelation({ query: '167', result_count: 1, end_ts: T0 }, { query: '168', start_ts: T0 + 12000 }), 'new_search');
  assert.equal(classifyRelation({ query: '1425', result_count: 1, end_ts: T0 }, { query: '1426', start_ts: T0 + 2000 }), 'new_search');
});

test('language comes from locale folders and ledger is named Q Drop Ledger', () => {
  assert.equal(languageFromPath('/de/'), 'de');
  assert.equal(languageFromPath('/fr-ca/shop/'), 'fr-CA');
  assert.equal(languageFromPath('/ledger.html'), '');
  assert.equal(roomLabel('ledger'), 'Q Drop Ledger');
});

test('feed parsing decodes entities and picks the headline for a day', () => {
  const xml = '<rss><channel>' +
    '<item><title>did CBS get the Iowa lead plume story wrong?</title><link>https://therubberduck.net/newsroom/a/</link><pubDate>Thu, 24 Dec 2026 08:20:00 -0500</pubDate></item>' +
    '<item><title>&quot;about to win&quot; vs. Rubio&#x27;s Saturday</title><link>https://therubberduck.net/newsroom/b/</link><pubDate>Tue, 22 Dec 2026 08:20:00 -0500</pubDate></item>' +
    '</channel></rss>';
  const items = parseFeed(xml);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, '"about to win" vs. Rubio\'s Saturday');
  assert.equal(headlineForDate(items, '2026-12-24').title, 'did CBS get the Iowa lead plume story wrong?');
  const later = headlineForDate(items, '2026-12-26');
  assert.equal(later.same_day, false);
  assert.equal(later.published, '2026-12-24');
  assert.equal(etDate(Date.parse('2026-12-25T03:00:00Z')), '2026-12-24');
});

test('submissions drop names and emails and skip setup tests', () => {
  assert.equal(sanitizeSubmission({ id: 'ab17df61-cadc-431f-aa4b-209cda6bdb03', type: 'suggestion' }), null);
  assert.equal(sanitizeSubmission({ id: 'x', type: 'suggestion', fields: { suggestion: 'TEST from site setup, ignore' } }), null);
  const s = sanitizeSubmission({
    id: 'real', type: 'exit', at: '2026-12-27T20:00:00Z',
    fields: { brought: 'A link', found: 'yes', rating: '5', review: 'Good', name: 'Someone', email: 'a@b.c', public_ok: 'yes' },
    context: { sid: 'sess1', page_lang: 'en' },
  });
  assert.equal(s.brought, 'A link');
  assert.equal(s.sid, 'sess1');
  assert.equal('name' in s, false);
  assert.equal('email' in s, false);
  assert.equal(JSON.stringify(s).includes('Someone'), false);
});

test('intent record joins before, after, context and exit feedback', () => {
  const sid = 'sessA';
  const searches = [
    { id: 1, ts: T0, session_id: sid, event_type: 'search', path: '/ledger.html', room: 'ledger', query: '1908', result_count: 0 },
    { id: 4, ts: T0 + 90000, session_id: sid, event_type: 'search', path: '/ledger.html', room: 'ledger', query: '1909', result_count: 1 },
  ];
  const sessionEvents = [
    { id: 0, ts: T0 - 5000, session_id: sid, event_type: 'pageview', path: '/ledger.html' },
    ...searches,
    { id: 5, ts: T0 + 100000, session_id: sid, event_type: 'drop_open', path: '/ledger.html', room: 'ledger', target: 'drop-1909' },
    { id: 6, ts: T0 + 160000, session_id: sid, event_type: 'page_leave', path: '/ledger.html', meta_json: '{"sec":70,"scroll":80}' },
    { id: 7, ts: T0 + 170000, session_id: sid, event_type: 'form_submit', path: '/', target: 'exit', meta_json: '{"submission_id":"real"}' },
  ];
  const sessions = [{ session_id: sid, started_at: T0 - 5000, last_seen_at: T0 + 170000, landing_path: '/', referrer: 'https://www.google.com/', referrer_host: 'www.google.com', utm_source: 'x', country: 'US', device_type: 'mobile', is_returning: 0 }];
  const submissions = [
    { id: 'real', type: 'exit', at: '2026-12-25T17:28:00Z', fields: { brought: 'Search', found: 'yes', rating: '4', review: 'Found it', name: 'Hidden Name' }, context: { sid } },
    { id: 'b64cdff1-b8cb-4a30-862c-5cee1f02df78', type: 'suggestion', fields: { name: 'Test' } },
  ];
  const feedItems = parseFeed('<item><title>Headline of the day</title><pubDate>Thu, 24 Dec 2026 08:20:00 -0500</pubDate></item>');
  const out = buildSearchIntent({ searches, sessionEvents, sessions, submissions, feedItems, sinceMs: T0 - 86400000, range: '7d' });
  assert.equal(out.summary.searches, 2);
  const [second, first] = out.episodes; // newest first
  assert.equal(first.query, '1908');
  assert.equal(first.zero_results, true);
  assert.equal(first.relation, 'first');
  assert.equal(first.after.searched_again, true);
  assert.equal(first.after.next_query, '1909');
  assert.equal(first.abandoned, undefined);
  assert.equal(first.before.landing_path, '/');
  assert.equal(first.before.referrer, 'https://www.google.com/');
  assert.equal(first.before.utm_source, 'x');
  assert.equal(second.relation, 'new_search');
  assert.deepEqual(second.before.earlier_searches, ['1908']);
  assert.equal(second.after.next_opened.label, 'Q Drop 1909');
  assert.equal(second.after.opened_before_next_search, true);
  assert.equal(second.context.country, 'US');
  assert.equal(second.context.device, 'mobile');
  assert.equal(second.context.language, 'en');
  assert.equal(second.signal_headline.title, 'Headline of the day');
  assert.equal(second.exit_feedback.length, 1);
  assert.equal(second.exit_feedback[0].review, 'Found it');
  assert.ok(second.after.forms.includes('form: exit'));
  assert.equal(out.zero_results.length, 1);
  assert.equal(out.zero_results[0].query, '1908');
  assert.equal(out.exit_feedback.length, 1);
  assert.equal(out.exit_feedback[0].matched_visit, true);
  const json = JSON.stringify(out);
  assert.equal(json.includes('Hidden Name'), false);
  assert.equal(out.voice_search.available, false);
});

test('a search with nothing opened is not labeled abandoned', () => {
  const sid = 'sessB';
  const searches = [{ id: 1, ts: T0, session_id: sid, event_type: 'search', path: '/ledger.html', room: 'ledger', query: 'zzz', result_count: 0 }];
  const out = buildSearchIntent({ searches, sessionEvents: searches, sessions: [{ session_id: sid, visitor_id: 'v1', last_seen_at: T0 + 1000 }], submissions: [], feedItems: [], sinceMs: 0, range: '24h' });
  assert.equal(out.episodes[0].abandoned, undefined);
  assert.equal(out.summary.abandoned, undefined);
  assert.equal(out.episodes[0].outcome, 'no_results');
  assert.equal(out.summary.zero_results, 1);
});

test('backspacing keeps the completed query and clearing is not a new search', () => {
  const rows = [
    { ts: T0, session_id: 's', room: 'ledger', query: '1952', result_count: 0 },
    { ts: T0 + 4000, session_id: 's', room: 'ledger', query: '19', result_count: 1 },
    { ts: T0 + 40000, session_id: 's', room: 'ledger', query: '2030', result_count: 0 },
    { ts: T0 + 70000, session_id: 's', room: 'ledger', query: '20', result_count: 1 },
    { ts: T0 + 72000, session_id: 's', room: 'ledger', query: '2011', result_count: 0 },
  ];
  const eps = buildEpisodes(rows);
  assert.deepEqual(eps.map((e) => e.query), ['1952', '2030', '2011']);
  assert.equal(eps[0].result_count, 0);
});

test('older nonzero result counts are unknown, zero stays reliable', () => {
  const sid = 'sessC';
  const searches = [
    { id: 1, ts: T0, session_id: sid, event_type: 'search', path: '/ledger.html', room: 'ledger', query: '2233', result_count: 1 },
    { id: 2, ts: T0 + 60000, session_id: sid, event_type: 'search', path: '/ledger.html', room: 'ledger', query: '1952', result_count: 0 },
    { id: 3, ts: T0 + 120000, session_id: sid, event_type: 'search', path: '/ledger.html', room: 'ledger', query: 'wood', result_count: 12, meta_json: '{"rcv":2}' },
  ];
  const out = buildSearchIntent({ searches, sessionEvents: searches, sessions: [{ session_id: sid, visitor_id: 'v1', last_seen_at: T0 + 130000 }], submissions: [], feedItems: [], sinceMs: 0, range: '7d' });
  const byQ = Object.fromEntries(out.episodes.map((e) => [e.query, e]));
  assert.equal(byQ['2233'].result_count, null);
  assert.equal(byQ['2233'].result_count_known, false);
  assert.equal(byQ['1952'].result_count, 0);
  assert.equal(byQ['1952'].year_read, true);
  assert.equal(byQ['wood'].result_count, 12);
  assert.equal(out.summary.results_unknown, 1);
  assert.equal(out.summary.found_results, 1);
  assert.equal(out.summary.zero_results_year_read, 1);
});
