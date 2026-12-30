#!/usr/bin/env node
/* End-to-end verification of the Substack Free First Year claim flow and config flags. */
const base = process.env.SWAP_BASE || 'http://127.0.0.1:8080';

let failed = 0;
function assert(cond, msg) {
  if (!cond) { failed++; console.error('FAIL:', msg); }
  else console.log('ok:', msg);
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
    header() { return [...cookies.entries()].map(([k, v]) => k + '=' + v).join('; '); }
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

const health = await api(null, '/api/swap/health');
assert(health._ok && health.freeYearOpen === true, 'health exposes freeYearOpen: true');
assert(health.membershipModel === 'join' || health.membershipModel === 'trade', 'health exposes membershipModel: ' + health.membershipModel);

const cfg = await api(null, '/api/swap/auth/config');
assert(cfg._ok && cfg.freeYearOpen === true, 'auth/config exposes freeYearOpen: true');

const fyStatus0 = await api(null, '/api/swap/free-year/status');
assert(fyStatus0._ok && fyStatus0.open === true, 'free-year/status returns open: true');

// 1. Passkey registration options with Substack Free First Year claim (no invite code needed!)
const regOptBad = await api(null, '/api/swap/auth/passkey/register/options', {
  method: 'POST',
  body: { handle: 'subreader1', substackEmail: 'not-an-email', claim: 'substack-free-year' }
});
assert(regOptBad._status === 400, 'rejects invalid Substack email (400)');

const regOptOk = await api(null, '/api/swap/auth/passkey/register/options', {
  method: 'POST',
  body: { handle: 'subreader1', substackEmail: 'reader1@example.com', claim: 'substack-free-year' }
});
assert(regOptOk._ok && !!regOptOk.challengeId && regOptOk.publicKey.user.name === 'subreader1', 'passkey/register/options succeeds for Substack Free First Year without invite code');

// 2. Existing unpaid member claims Free First Year via /api/swap/membership/claim-free-year
const admin = jar();
const aStart = await api(admin, '/api/swap/auth/start', { method: 'POST', body: { email: 'therubberduk@gmail.com', handle: 'owner' } });
assert(aStart._ok && aStart.devCode, 'owner dev OTP start works');
const aVerify = await api(admin, '/api/swap/auth/verify', { method: 'POST', body: { email: 'therubberduk@gmail.com', code: aStart.devCode } });
assert(aVerify._ok && aVerify.member.admin, 'owner verified as admin');

const inv = await api(admin, '/api/swap/admin/invites', { method: 'POST', body: { maxUses: 5, note: 'fy-test' } });
assert(inv._ok && inv.code, 'admin creates invite');

const reader = jar();
const rStart = await api(reader, '/api/swap/auth/start', { method: 'POST', body: { email: 'patriot@example.com', handle: 'patriot_fy', invite: inv.code } });
const rVerify = await api(reader, '/api/swap/auth/verify', { method: 'POST', body: { email: 'patriot@example.com', code: rStart.devCode } });
assert(rVerify._ok && !rVerify.member.paid, 'new member starts unpaid');

// Unpaid member cannot post a For Sale listing
const blockedPost = await api(reader, '/api/swap/listings', {
  method: 'POST',
  body: { kind: 'sale', title: 'Test item', summary: 'desc', conditionOrScope: 'new', estimatedValue: 20 }
});
assert(blockedPost._status === 402, 'unpaid member blocked from posting For Sale (402)');

// Claim Free First Year
const claimRes = await api(reader, '/api/swap/membership/claim-free-year', {
  method: 'POST',
  body: { substackEmail: 'patriot-sub@example.com' }
});
assert(claimRes._ok && claimRes.member.paid === true && claimRes.member.paidPlan === 'free_year' && !!claimRes.expiresAt, 'existing member activates Free First Year (paid=true, plan=free_year)');

// Duplicate claim with same email rejected for passkey signup
const dupOpt = await api(null, '/api/swap/auth/passkey/register/options', {
  method: 'POST',
  body: { handle: 'subreader2', substackEmail: 'patriot-sub@example.com', claim: 'substack-free-year' }
});
assert(dupOpt._status === 409, 'duplicate Substack email rejected (409)');

// Now member CAN post a listing!
const okPost = await api(reader, '/api/swap/listings', {
  method: 'POST',
  body: { kind: 'want', title: 'Vintage Cast Iron Skillet', summary: 'Looking for a 10-inch Griswold or Wagner', conditionOrScope: 'Clean, no cracks', acceptsInTrade: 'Silver coins or hand tools', location: 'Southeast US' }
});
assert(okPost._ok && okPost.listing.kind === 'want', 'Free First Year member can post Wanted listing');

// Admin sees the claim in /api/swap/admin/free-year
const adminFy = await api(admin, '/api/swap/admin/free-year');
assert(adminFy._ok && Array.isArray(adminFy.claims) && adminFy.claims.some(c => c.handle === 'patriot_fy' && c.substack_email === 'patriot-sub@example.com'), 'admin/free-year lists Substack Free First Year claim');

// Public pages return 200
for (const p of ['/swap-shop/barter/', '/swap-shop/barter/free-year/', '/swap-shop/barter/founding/', '/swap-shop/barter/account/', '/swap-shop/barter/signin/']) {
  const r = await fetch(base + p);
  assert(r.status === 200, 'page ' + p + ' returns 200');
}

if (failed) {
  console.error('FAILED:', failed);
  process.exit(1);
}
console.log('ALL FREE-YEAR E2E TESTS PASSED!');
