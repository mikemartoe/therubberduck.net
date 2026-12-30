#!/usr/bin/env node
/* Local studio preview. Reads and writes a working copy of the site.
   Not used in production. Passkeys work on http://localhost. */

import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  b64url,
  b64urlToBytes,
  parseAttestation,
  verifyAssertion,
  verifyClientData,
  verifyRpId,
} from './src/webauthn.js';
import { applyMovieEdits, buildMovieCatalog, movieEditSummary } from './src/movies.js';
import { applyHtmlEdits, htmlGuard, unifiedDiff } from './src/patch.js';

const ROOT = path.resolve(process.env.STUDIO_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const PORT = Number(process.env.STUDIO_PORT || 8788);
const ORIGIN = process.env.WEBAUTHN_ORIGIN || ('http://localhost:' + PORT);
const RP_ID = process.env.RP_ID || 'localhost';
const SETUP = process.env.OWNER_SETUP_SECRET || 'local-setup-secret';
const SESSION = process.env.SESSION_SECRET || 'local-session-secret';
const ASSET_BASE = process.env.PREVIEW_ASSET_BASE || ('http://localhost:' + (process.env.SITE_PORT || 8080));

const store = {
  passkeys: new Map(),
  challenges: new Map(),
  sessions: new Map(),
};

function json(res, data, status = 200, extra = {}) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'Cache-Control': 'no-store',
    ...extra,
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

function cookieOf(req) {
  const raw = req.headers.cookie || '';
  const m = raw.match(/(?:^|; )trd_studio=([^;]*)/);
  return m ? decodeURIComponent(m[1]) : '';
}

async function hmac(value) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SESSION), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value)));
}

async function signedIn(req) {
  const raw = cookieOf(req);
  if (!raw.includes('.')) return false;
  const [id, mac] = raw.split('.');
  if (mac !== await hmac(id)) return false;
  return store.sessions.has(id);
}

async function issueSession(res) {
  const id = crypto.randomUUID();
  store.sessions.set(id, Date.now());
  const token = id + '.' + await hmac(id);
  return { 'Set-Cookie': `trd_studio=${token}; Path=/; HttpOnly; SameSite=Lax` };
}

function safePath(p) {
  const clean = String(p || '').replace(/^\/+/, '');
  if (!clean || clean.includes('..')) throw new Error('Bad path');
  return clean;
}

async function readSite(rel) {
  return readFile(path.join(ROOT, rel), 'utf8');
}

async function walkHtml(dir, base, out, q) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'workers') continue;
    const full = path.join(dir, ent.name);
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    if (ent.isDirectory()) await walkHtml(full, base, out, q);
    else if (ent.name.endsWith('.html') && (!q || rel.toLowerCase().includes(q))) out.push(rel);
    if (out.length >= 80) return;
  }
}

function injectPreview(source) {
  let html = source;
  if (!/<base\b/i.test(html)) html = html.replace(/<head([^>]*)>/i, '<head$1><base href="' + ASSET_BASE.replace(/\/$/, '') + '/">');
  const bridge = '<script src="/studio/bridge.js" defer></script>';
  if (html.toLowerCase().includes('</body>')) html = html.replace(/<\/body>/i, bridge + '</body>');
  else html += bridge;
  return html;
}

async function movieFiles() {
  const files = {
    'videos.html': await readSite('videos.html'),
    'data/video-room-local.json': await readSite('data/video-room-local.json'),
    'data/video-room-local.js': await readSite('data/video-room-local.js'),
  };
  return files;
}

async function buildDraft(body) {
  const files = [];
  const diffs = [];
  const errors = [];
  if (body.movies && body.movies.length) {
    const current = await movieFiles();
    for (const edit of body.movies) {
      const watch = 'watch/' + edit.id + '/index.html';
      if (existsSync(path.join(ROOT, watch))) current[watch] = await readSite(watch);
    }
    try {
      const applied = applyMovieEdits(current, body.movies);
      const summary = movieEditSummary(current, body.movies);
      if (summary) diffs.push(summary);
      for (const p of applied.changed) {
        files.push({ path: p, text: applied.files[p] });
        diffs.push('Updated ' + p);
      }
    } catch (err) { errors.push(err.message); }
  }
  if (body.path && body.edits && body.edits.length) {
    const filePath = safePath(body.path);
    const text = await readSite(filePath);
    try {
      const next = applyHtmlEdits(text, body.edits);
      const guard = htmlGuard(next, text);
      if (!guard.ok) errors.push(...guard.errors);
      else if (next !== text) {
        files.push({ path: filePath, text: next });
        diffs.push(unifiedDiff(text, next, filePath));
      }
    } catch (err) { errors.push(err.message); }
  }
  return { ok: errors.length === 0, errors, files, diffs };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, ORIGIN);
    if (url.pathname.startsWith('/api/studio')) {
      if (url.pathname === '/api/studio/session') {
        return json(res, { signedIn: await signedIn(req), hasPasskey: store.passkeys.size > 0, setupOpen: store.passkeys.size === 0 });
      }
      if (url.pathname === '/api/studio/passkey/register/options' && req.method === 'POST') {
        const body = await readBody(req);
        if (store.passkeys.size && !(await signedIn(req))) return json(res, { error: 'Owner already set up' }, 403);
        if (!store.passkeys.size && body.setupSecret !== SETUP) return json(res, { error: 'Setup secret required' }, 403);
        const challenge = b64url(crypto.getRandomValues(new Uint8Array(32)));
        const id = crypto.randomUUID();
        store.challenges.set(id, { challenge, purpose: 'register' });
        return json(res, {
          challengeId: id,
          publicKey: {
            challenge,
            rp: { name: 'The Rubber Duck Studio', id: RP_ID },
            user: { id: b64url(new TextEncoder().encode('owner')), name: 'owner', displayName: 'The Rubber Duck' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
            authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
            timeout: 60000,
            attestation: 'none',
          },
        });
      }
      if (url.pathname === '/api/studio/passkey/register' && req.method === 'POST') {
        const body = await readBody(req);
        const ch = store.challenges.get(body.challengeId);
        if (!ch) return json(res, { error: 'Challenge expired' }, 400);
        const clientDataJSON = b64urlToBytes(body.clientDataJSON);
        const attestationObject = b64urlToBytes(body.attestationObject);
        await verifyClientData(clientDataJSON, 'webauthn.create', ch.challenge, ORIGIN);
        const parsed = parseAttestation(attestationObject);
        await verifyRpId(parsed.authData, RP_ID);
        store.passkeys.set(parsed.credId, parsed);
        store.challenges.delete(body.challengeId);
        return json(res, { ok: true }, 200, await issueSession(res));
      }
      if (url.pathname === '/api/studio/passkey/login/options' && req.method === 'POST') {
        const challenge = b64url(crypto.getRandomValues(new Uint8Array(32)));
        const id = crypto.randomUUID();
        store.challenges.set(id, { challenge, purpose: 'login' });
        return json(res, { challengeId: id, publicKey: { challenge, rpId: RP_ID, timeout: 60000, userVerification: 'preferred' } });
      }
      if (url.pathname === '/api/studio/passkey/login' && req.method === 'POST') {
        const body = await readBody(req);
        const ch = store.challenges.get(body.challengeId);
        const passkey = store.passkeys.get(body.id);
        if (!ch || !passkey) return json(res, { error: 'Unknown passkey' }, 401);
        const clientDataJSON = b64urlToBytes(body.clientDataJSON);
        const authenticatorData = b64urlToBytes(body.authenticatorData);
        const signature = b64urlToBytes(body.signature);
        await verifyClientData(clientDataJSON, 'webauthn.get', ch.challenge, ORIGIN);
        await verifyRpId(authenticatorData, RP_ID);
        await verifyAssertion({ publicJwk: passkey.publicJwk, authenticatorData, clientDataJSON, signature });
        return json(res, { ok: true }, 200, await issueSession(res));
      }
      if (!(await signedIn(req))) return json(res, { error: 'Sign in required' }, 401);
      if (url.pathname === '/api/studio/pages') {
        const pages = [];
        await walkHtml(ROOT, ROOT, pages, (url.searchParams.get('q') || '').toLowerCase());
        return json(res, { pages });
      }
      if (url.pathname === '/api/studio/preview') {
        const filePath = safePath(url.searchParams.get('path') || 'index.html');
        const text = await readSite(filePath);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
        return res.end(injectPreview(text));
      }
      if (url.pathname === '/api/studio/movies') {
        return json(res, { movies: buildMovieCatalog(await movieFiles()) });
      }
      if (url.pathname === '/api/studio/draft' && req.method === 'POST') {
        return json(res, await buildDraft(await readBody(req)));
      }
      if (url.pathname === '/api/studio/publish' && req.method === 'POST') {
        const draft = await buildDraft(await readBody(req));
        if (!draft.ok) return json(res, draft, 400);
        if (process.env.STUDIO_WRITE === '1') {
          for (const file of draft.files) {
            await mkdir(path.dirname(path.join(ROOT, file.path)), { recursive: true });
            await writeFile(path.join(ROOT, file.path), file.text);
          }
        }
        return json(res, { ok: true, commit: { sha: 'local-preview' }, wrote: process.env.STUDIO_WRITE === '1' });
      }
      if (url.pathname === '/api/studio/undo' && req.method === 'POST') {
        return json(res, { ok: true, commit: { sha: 'local-undo' } });
      }
      if (url.pathname === '/api/studio/live') return json(res, { live: true, status: 200 });
      if (url.pathname === '/api/studio/boss' && req.method === 'POST') {
        if (!process.env.BOSS_BOT_WEBHOOK_URL) return json(res, { ok: false, error: 'Boss Bot webhook is not configured' }, 503);
        return json(res, { ok: true });
      }
      if (url.pathname === '/api/studio/history') return json(res, { commits: [] });
      return json(res, { error: 'Not found' }, 404);
    }

    if (url.pathname === '/studio' || url.pathname.startsWith('/studio/')) {
      let rel = url.pathname.replace(/^\/studio\/?/, '') || 'index.html';
      const open = rel === 'index.html' || rel === 'studio.css' || rel === 'login.js' || rel === 'studio.js';
      if (!open && !(await signedIn(req))) {
        res.writeHead(401, { 'X-Robots-Tag': 'noindex, nofollow' });
        return res.end('Sign in required');
      }
      const file = path.join(PUBLIC, rel);
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
      return res.end(data);
    }

    const sitePath = url.pathname === '/' ? '/index.html' : url.pathname;
    const full = path.join(ROOT, sitePath);
    if (full.startsWith(ROOT) && existsSync(full) && (await stat(full)).isFile()) {
      const data = await readFile(full);
      res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream' });
      return res.end(data);
    }
    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    json(res, { error: err.message || 'Error' }, err.status || 500);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Studio local preview http://localhost:' + PORT + '/studio/');
});
