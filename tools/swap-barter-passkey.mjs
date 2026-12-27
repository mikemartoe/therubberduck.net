#!/usr/bin/env node
/* Browser passkey flows against the local Exchange, using a virtual authenticator. */
async function loadPuppeteer() {
  try {
    return (await import('puppeteer-core')).default;
  } catch (err) {
    return (await import('/tmp/swap-shots/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
  }
}
const puppeteer = await loadPuppeteer();

const base = process.env.SWAP_BASE || 'http://localhost:8080';
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) {
  console.error('passkey browser test is local only');
  process.exit(1);
}

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('FAIL', msg);
  } else {
    console.log('ok', msg);
  }
}

async function api(path, body, cookie) {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json();
  data._ok = res.ok;
  data._status = res.status;
  data._cookie = (res.headers.getSetCookie ? res.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ');
  return data;
}

async function addAuthenticator(page) {
  const client = await page.createCDPSession();
  await client.send('WebAuthn.enable', { enableUI: false });
  await client.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      ctap2Version: 'ctap2_1',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true
    }
  });
  return client;
}

async function me(page) {
  return page.evaluate(async () => {
    const res = await fetch('/api/swap/me', { credentials: 'include' });
    return res.json();
  });
}

const admin = await api('/api/swap/auth/admin-bootstrap', {
  email: 'therubberduk@gmail.com',
  secret: 'local-bootstrap-secret',
  handle: 'owner'
});
assert(admin._ok, 'admin bootstrap for passkey test');
const invite = await api('/api/swap/admin/invites', { maxUses: 3, note: 'passkey browser' }, admin._cookie);
assert(invite._ok && invite.code, 'invite created for passkey signup');

const allow = await api('/api/swap/admin/allowlist', { email: 'allowlisted.passkey@example.com' }, admin._cookie);
assert(allow._ok, 'allowlist entry created');
const sneaky = await api('/api/swap/auth/passkey/register/options', {
  handle: 'sneakyjoin',
  email: 'allowlisted.passkey@example.com'
});
assert(sneaky._status === 403, 'allowlisted email alone cannot start passkey signup');

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-gpu']
});

const stamp = Date.now().toString(36);
const handle = 'pk' + stamp;

try {
  const page = await browser.newPage();
  await addAuthenticator(page);
  await page.goto(base + '/swap-shop/barter/signin/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('#rx-join-form');
  await page.type('#rx-join-form input[name=handle]', handle);
  await page.type('#rx-join-form input[name=invite]', invite.code);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.click('#rx-join-form button[type=submit]')
  ]);
  let session = await me(page);
  assert(session.member && session.member.handle === handle, 'passkey signup creates the member');

  const loginOpts = await page.evaluate(async () => {
    const res = await fetch('/api/swap/auth/passkey/login/options', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    });
    return res.json();
  });
  assert(loginOpts.publicKey && !loginOpts.publicKey.allowCredentials, 'login options omit allowCredentials');

  await page.evaluate(async () => {
    await fetch('/api/swap/auth/logout', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' });
  });
  await page.goto(base + '/swap-shop/barter/signin/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('#rx-passkey-login');
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.click('#rx-passkey-login')
  ]);
  session = await me(page);
  assert(session.member && session.member.handle === handle, 'discoverable passkey login works without allowCredentials');

  const recovery = await api('/api/swap/admin/recovery', { handle }, admin._cookie);
  assert(recovery._ok && recovery.code, 'admin issued a recovery code');
  await page.evaluate(async () => {
    await fetch('/api/swap/auth/logout', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' });
  });
  await page.goto(base + '/swap-shop/barter/signin/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('#rx-recover-form');
  await page.$eval('details', (el) => { el.open = true; });
  await page.type('#rx-recover-form input[name=handle]', handle);
  await page.type('#rx-recover-form input[name=code]', recovery.code);
  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle0' }),
    page.click('#rx-recover-form button[type=submit]')
  ]);
  session = await me(page);
  assert(session.member && session.member.handle === handle, 'recovery registers a replacement passkey');

  const owner = await browser.newPage();
  await addAuthenticator(owner);
  await owner.goto(base + '/swap-shop/barter/signin/', { waitUntil: 'networkidle0' });
  await owner.waitForSelector('#rx-owner-form');
  await owner.$eval('details', (el) => { el.open = true; });
  await owner.type('#rx-owner-form input[name=email]', 'therubberduk@gmail.com');
  await owner.type('#rx-owner-form input[name=secret]', 'local-bootstrap-secret');
  await Promise.all([
    owner.waitForNavigation({ waitUntil: 'networkidle0' }),
    owner.click('#rx-owner-form button[type=submit]')
  ]);
  const ownerMe = await me(owner);
  assert(ownerMe.member && ownerMe.member.admin, 'owner setup signs in the admin');
  assert(owner.url().includes('/swap-shop/barter/admin/'), 'owner setup lands on the admin page after the passkey is saved');

  await owner.evaluate(async () => {
    await fetch('/api/swap/auth/logout', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' });
  });
  await owner.goto(base + '/swap-shop/barter/signin/', { waitUntil: 'networkidle0' });
  await Promise.all([
    owner.waitForNavigation({ waitUntil: 'networkidle0' }),
    owner.click('#rx-passkey-login')
  ]);
  const ownerAgain = await me(owner);
  assert(ownerAgain.member && ownerAgain.member.admin, 'owner can sign in later with the passkey created during setup');
} catch (err) {
  failed++;
  console.error('FAIL passkey browser flow', err);
} finally {
  await browser.close();
}

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('passkey browser test passed');
