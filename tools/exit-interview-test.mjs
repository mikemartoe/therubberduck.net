/* Regression test for the Visitor Debriefing popup submit path.
   Serves the repo, mocks /api/exit, and checks success, failure, timeout, retry, and close.
   Does not post to the live store. */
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

async function withPage(browser, base, viewport, run) {
  const context = await browser.newContext({ viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
  const page = await context.newPage();
  await run(page, context);
  await context.close();
}

async function openDebrief(page, base) {
  await page.goto(base + '/?debrief=1', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#trd-exit:not([hidden])', { timeout: 15000 });
}

const server = await startSite();
const { port } = server.address();
const base = 'http://127.0.0.1:' + port;
const browser = await chromium.launch({ headless: true });

try {
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await withPage(browser, base, viewport, async (page) => {
      let hits = 0;
      await page.route('**/api/exit', async (route) => {
        hits += 1;
        const body = route.request().postDataJSON();
        assert.equal(body.review, 'Keep this answer');
        assert.equal(body.context && body.context.path, '/');
        assert.equal(body.context.opened_by, 'debrief-query');
        assert.equal(typeof body.context.page_lang, 'string');
        assert.equal(typeof body.context.browser_lang, 'string');
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, id: 'test' })
        });
      });
      await openDebrief(page, base);
      await page.waitForFunction(() => typeof window.trdFormContext === 'function', { timeout: 10000 });
      await page.fill('#trd-exit textarea[name="review"]', 'Keep this answer');
      await page.click('#trd-exit .xe-send');
      await page.waitForSelector('#trd-exit.is-done', { timeout: 5000 });
      assert.equal(await page.locator('#trd-exit .xe-done h2').textContent(), 'Debriefing Logged');
      assert.equal(hits, 1);
      await page.click('#trd-exit .xe-close');
      assert.equal(await page.locator('#trd-exit').evaluate((el) => el.hidden), true);
    });

    await withPage(browser, base, viewport, async (page) => {
      let hits = 0;
      await page.route('**/api/exit', async (route) => {
        hits += 1;
        if (hits === 1) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false }) });
          return;
        }
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true }) });
      });
      await openDebrief(page, base);
      await page.fill('#trd-exit textarea[name="review"]', 'Keep this answer');
      await page.click('#trd-exit .xe-send');
      await page.waitForFunction(() => {
        const msg = document.querySelector('#trd-exit .xe-msg');
        return msg && /did not go through/.test(msg.textContent);
      }, { timeout: 5000 });
      assert.equal(await page.inputValue('#trd-exit textarea[name="review"]'), 'Keep this answer');
      assert.equal(await page.locator('#trd-exit .xe-send').isDisabled(), false);
      await page.click('#trd-exit .xe-send');
      await page.waitForSelector('#trd-exit.is-done', { timeout: 5000 });
      await page.click('#trd-exit .xe-x');
      assert.equal(await page.locator('#trd-exit').evaluate((el) => el.hidden), true);
    });

    await withPage(browser, base, viewport, async (page) => {
      await page.route('**/api/exit', async () => { /* never fulfill: hang until the popup times out */ });
      await openDebrief(page, base);
      await page.fill('#trd-exit textarea[name="review"]', 'Keep this answer');
      await page.click('#trd-exit .xe-send');
      await page.waitForFunction(() => {
        const send = document.querySelector('#trd-exit .xe-send');
        return send && send.disabled && /Sending/.test(send.textContent);
      }, { timeout: 3000 });
      await page.waitForFunction(() => {
        const msg = document.querySelector('#trd-exit .xe-msg');
        const send = document.querySelector('#trd-exit .xe-send');
        return msg && /did not go through/.test(msg.textContent) && send && !send.disabled;
      }, { timeout: 15000 });
      assert.equal(await page.inputValue('#trd-exit textarea[name="review"]'), 'Keep this answer');
      await page.click('#trd-exit .xe-skip');
      assert.equal(await page.locator('#trd-exit').evaluate((el) => el.hidden), true);
    });
  }
  console.log('exit interview tests passed');
} finally {
  await browser.close();
  server.close();
}
