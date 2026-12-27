/* Regression tests for Suggestion Box, sponsor inquiry, and Swap Shop signup.
   Mocks /api/exit. Does not post to the live store. */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = await import('/tmp/pw/node_modules/playwright/index.mjs'));
}

const ROOT = new URL('..', import.meta.url).pathname;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon'
};

function startSite() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      let path = decodeURIComponent(url.pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = normalize(join(ROOT, path));
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
      try {
        const body = await readFile(file);
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
        res.end(body);
      } catch {
        res.writeHead(404); res.end('not found');
      }
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function withPage(browser, viewport, run) {
  const context = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
  const page = await context.newPage();
  await run(page);
  await context.close();
}

function mockApi(page, handler) {
  return page.route('**/api/exit', handler);
}

const server = await startSite();
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ headless: true });

try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await withPage(browser, viewport, async (page) => {
      await mockApi(page, async (route) => {
        const body = route.request().postDataJSON();
        assert.equal(body.type, 'suggestion');
        assert.equal(body.suggestion, 'Please add a print stylesheet');
        assert.equal(body.context && body.context.path, '/suggest.html');
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
      });
      await page.goto(base + '/suggest.html', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window.trdFormContext === 'function', { timeout: 10000 });
      await page.waitForSelector('.trs-form textarea[name="suggestion"]', { timeout: 15000 });
      await page.fill('.trs-form textarea[name="suggestion"]', 'Please add a print stylesheet');
      await page.click('.trs-send');
      await page.waitForSelector('.trs-thanks:not([hidden])', { timeout: 8000 });
      assert.match(await page.locator('.trs-sr').textContent(), /Your card is in the box/);
    });

    await withPage(browser, viewport, async (page) => {
      let hits = 0;
      await mockApi(page, async (route) => {
        hits += 1;
        if (hits === 1) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
      });
      await page.goto(base + '/suggest.html', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window.trdFormContext === 'function', { timeout: 10000 });
      await page.waitForSelector('.trs-form textarea[name="suggestion"]');
      await page.fill('.trs-form textarea[name="suggestion"]', 'Keep this suggestion');
      await page.click('.trs-send');
      await page.waitForFunction(() => /did not go through/.test(document.querySelector('.trs-msg').textContent), { timeout: 5000 });
      assert.equal(await page.inputValue('.trs-form textarea[name="suggestion"]'), 'Keep this suggestion');
      assert.equal(await page.locator('.trs-send').isDisabled(), false);
      await page.click('.trs-send');
      await page.waitForSelector('.trs-thanks:not([hidden])', { timeout: 8000 });
    });

    await withPage(browser, viewport, async (page) => {
      await mockApi(page, async (route) => {
        const body = route.request().postDataJSON();
        assert.equal(body.type, 'sponsor');
        assert.equal(body.email, 'pat@example.com');
        assert.equal(body.context && body.context.path, '/sponsor.html');
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
      });
      await page.goto(base + '/sponsor.html', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window.trdFormContext === 'function', { timeout: 10000 });
      await page.fill('#sp-form input[name="name"]', 'Pat Lee');
      await page.fill('#sp-form input[name="email"]', 'pat@example.com');
      await page.fill('#sp-form textarea[name="message"]', 'Interested in a year');
      await page.click('#sp-form .ap-send');
      await page.waitForFunction(() => /Your note is in/.test(document.getElementById('sp-msg').textContent), { timeout: 5000 });
    });

    await withPage(browser, viewport, async (page) => {
      await mockApi(page, async (route) => {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false }) });
      });
      await page.goto(base + '/de/sponsor.html', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window.trdFormContext === 'function', { timeout: 10000 });
      await page.fill('#sp-form input[name="name"]', 'Pat Lee');
      await page.fill('#sp-form input[name="email"]', 'pat@example.com');
      await page.fill('#sp-form textarea[name="message"]', 'Keep this note');
      await page.click('#sp-form .ap-send');
      await page.waitForFunction(() => /did not go through/.test(document.getElementById('sp-msg').textContent), { timeout: 5000 });
      assert.equal(await page.inputValue('#sp-form textarea[name="message"]'), 'Keep this note');
      assert.equal(await page.locator('#sp-form .ap-send').isDisabled(), false);
    });

    await withPage(browser, viewport, async (page) => {
      await mockApi(page, async (route) => {
        const body = route.request().postDataJSON();
        assert.equal(body.type, 'signup');
        assert.equal(body.email, 'sam@example.com');
        assert.equal(body.context && body.context.path.indexOf('/swap-shop') === 0, true);
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
      });
      await page.goto(base + '/swap-shop/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window.trdFormContext === 'function', { timeout: 10000 });
      await page.check('#ssu-form input[name="sauce"]');
      await page.fill('#ssu-email', 'sam@example.com');
      await page.click('#ssu-form .ssu-send');
      await page.waitForFunction(() => /Thank you! Your signup/.test(document.getElementById('ssu-msg').textContent), { timeout: 5000 });
    });

    await withPage(browser, viewport, async (page) => {
      await mockApi(page, async (route) => {
        await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false }) });
      });
      await page.goto(base + '/swap-shop/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window.trdFormContext === 'function', { timeout: 10000 });
      await page.check('#ssu-form input[name="newsletter"]');
      await page.fill('#ssu-email', 'sam@example.com');
      await page.click('#ssu-form .ssu-send');
      await page.waitForFunction(() => /did not go through/.test(document.getElementById('ssu-msg').textContent), { timeout: 5000 });
      assert.equal(await page.inputValue('#ssu-email'), 'sam@example.com');
      assert.equal(await page.locator('#ssu-form .ssu-send').isDisabled(), false);
    });
  }

  await withPage(browser, { width: 1280, height: 800 }, async (page) => {
    await mockApi(page, async () => {});
    await page.goto(base + '/sponsor.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.trdFormContext === 'function', { timeout: 10000 });
    await page.fill('#sp-form input[name="name"]', 'Pat Lee');
    await page.fill('#sp-form input[name="email"]', 'pat@example.com');
    await page.fill('#sp-form textarea[name="message"]', 'Keep this note');
    await page.click('#sp-form .ap-send');
    await page.waitForFunction(() => /did not go through/.test(document.getElementById('sp-msg').textContent), { timeout: 15000 });
    assert.equal(await page.inputValue('#sp-form textarea[name="message"]'), 'Keep this note');
    assert.equal(await page.locator('#sp-form .ap-send').isDisabled(), false);
  });

  console.log('forms submit tests passed');
} finally {
  await browser.close();
  server.close();
}
