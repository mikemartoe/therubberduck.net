/* Private owner studio for therubberduck.net. Unauthenticated visitors get nothing. */

import {
  b64url,
  b64urlToBytes,
  parseAttestation,
  verifyAssertion,
  verifyClientData,
  verifyRpId,
} from './webauthn.js';
import { commitFiles, fileHistory, getFile, listHtml, pagesStatus } from './github.js';
import { applyMovieEdits, buildMovieCatalog, movieEditSummary } from './movies.js';
import { applyHtmlEdits, htmlGuard, unifiedDiff } from './patch.js';

const COOKIE = 'trd_studio';
const NOINDEX = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS passkeys (cred_id TEXT PRIMARY KEY, public_jwk TEXT NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS challenges (id TEXT PRIMARY KEY, challenge TEXT NOT NULL, purpose TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
`;

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...NOINDEX, ...extra },
  });
}

function html(body, status = 200) {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', ...NOINDEX },
  });
}

function originOf(request, env) {
  return env.WEBAUTHN_ORIGIN || new URL(request.url).origin;
}

function rpIdOf(request, env) {
  return env.RP_ID || new URL(request.url).hostname;
}

async function ensureDb(env) {
  if (!env.DB) throw new Error('D1 binding DB is missing');
  await env.DB.exec(SCHEMA);
}

function cookieOf(request) {
  const raw = request.headers.get('Cookie') || '';
  const m = raw.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return b64url(sig);
}

async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const aa = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(a || ''))));
  const bb = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(b || ''))));
  let diff = aa.length ^ bb.length;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

function cookieHeader(token, request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secure}`;
}

async function currentSession(request, env) {
  if (!env.SESSION_SECRET) return null;
  const raw = cookieOf(request);
  if (!raw || !raw.includes('.')) return null;
  const [id, mac] = raw.split('.');
  const expect = await hmac(env.SESSION_SECRET, id);
  if (!(await safeEqual(mac, expect))) return null;
  const row = await env.DB.prepare('SELECT * FROM sessions WHERE id = ?').bind(id).first();
  if (!row) return null;
  if (row.expires_at < new Date().toISOString()) return null;
  return row;
}

async function requireOwner(request, env) {
  const session = await currentSession(request, env);
  if (!session) {
    const err = new Error('Sign in required');
    err.status = 401;
    throw err;
  }
  return session;
}

function safePath(path) {
  const p = String(path || '').replace(/^\/+/, '');
  if (!p || p.includes('..') || p.startsWith('workers/') || p.startsWith('.git')) {
    throw new Error('Bad path');
  }
  return p;
}

async function readRepoFile(env, path) {
  if (env.LOCAL_ROOT) {
    throw new Error('LOCAL_ROOT is only used by the local preview server');
  }
  if (!env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is not set');
  return getFile(env, path);
}

async function loadMovieFiles(env) {
  const paths = ['videos.html', 'data/video-room-local.json', 'data/video-room-local.js'];
  const files = {};
  for (const path of paths) {
    const file = await readRepoFile(env, path);
    files[path] = file.text;
  }
  return files;
}

function injectPreview(source, path, assetBase) {
  const base = assetBase.replace(/\/$/, '') + '/';
  const bridge = `<script src="/studio/bridge.js" defer></script>`;
  let html = source;
  if (!/<base\b/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, '<head$1><base href="' + base + '">');
  }
  if (html.toLowerCase().includes('</body>')) {
    html = html.replace(/<\/body>/i, bridge + '</body>');
  } else {
    html += bridge;
  }
  return html;
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  if (path === '/api/studio/health') {
    return json({ ok: true, auth: false });
  }

  if (path === '/api/studio/session' && request.method === 'GET') {
    const session = await currentSession(request, env);
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM passkeys').first();
    return json({
      signedIn: !!session,
      hasPasskey: !!(count && count.n),
      setupOpen: !(count && count.n),
    });
  }

  if (path === '/api/studio/passkey/register/options' && request.method === 'POST') {
    const body = await request.json();
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM passkeys').first();
    const setup = String(body.setupSecret || '');
    const signed = await currentSession(request, env);
    if (count && count.n && !signed) return json({ error: 'Owner already set up' }, 403);
    if (!(count && count.n)) {
      if (!env.OWNER_SETUP_SECRET || !(await safeEqual(setup, env.OWNER_SETUP_SECRET))) {
        return json({ error: 'Setup secret required' }, 403);
      }
    }
    const challenge = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const id = crypto.randomUUID();
    const exp = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    await env.DB.prepare('INSERT INTO challenges (id, challenge, purpose, expires_at) VALUES (?, ?, ?, ?)')
      .bind(id, challenge, 'register', exp).run();
    return json({
      challengeId: id,
      publicKey: {
        challenge,
        rp: { name: 'The Rubber Duck Studio', id: rpIdOf(request, env) },
        user: { id: b64url(new TextEncoder().encode('owner')), name: 'owner', displayName: 'The Rubber Duck' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'preferred' },
        timeout: 60000,
        attestation: 'none',
      },
    });
  }

  if (path === '/api/studio/passkey/register' && request.method === 'POST') {
    const body = await request.json();
    const ch = await env.DB.prepare('SELECT * FROM challenges WHERE id = ?').bind(body.challengeId).first();
    if (!ch || ch.purpose !== 'register') return json({ error: 'Challenge expired' }, 400);
    const clientDataJSON = b64urlToBytes(body.clientDataJSON);
    const attestationObject = b64urlToBytes(body.attestationObject);
    await verifyClientData(clientDataJSON, 'webauthn.create', ch.challenge, originOf(request, env));
    const parsed = parseAttestation(attestationObject);
    await verifyRpId(parsed.authData, rpIdOf(request, env));
    await env.DB.prepare('INSERT INTO passkeys (cred_id, public_jwk, sign_count, created_at) VALUES (?, ?, ?, ?)')
      .bind(parsed.credId, JSON.stringify(parsed.publicJwk), parsed.signCount, new Date().toISOString()).run();
    await env.DB.prepare('DELETE FROM challenges WHERE id = ?').bind(ch.id).run();
    const sid = crypto.randomUUID();
    const exp = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    await env.DB.prepare('INSERT INTO sessions (id, created_at, expires_at) VALUES (?, ?, ?)')
      .bind(sid, new Date().toISOString(), exp).run();
    const token = sid + '.' + (await hmac(env.SESSION_SECRET, sid));
    return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader(token, request) });
  }

  if (path === '/api/studio/passkey/login/options' && request.method === 'POST') {
    const challenge = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const id = crypto.randomUUID();
    const exp = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    await env.DB.prepare('INSERT INTO challenges (id, challenge, purpose, expires_at) VALUES (?, ?, ?, ?)')
      .bind(id, challenge, 'login', exp).run();
    return json({
      challengeId: id,
      publicKey: {
        challenge,
        rpId: rpIdOf(request, env),
        timeout: 60000,
        userVerification: 'preferred',
      },
    });
  }

  if (path === '/api/studio/passkey/login' && request.method === 'POST') {
    const body = await request.json();
    const ch = await env.DB.prepare('SELECT * FROM challenges WHERE id = ?').bind(body.challengeId).first();
    if (!ch || ch.purpose !== 'login') return json({ error: 'Challenge expired' }, 400);
    const credId = body.id;
    const passkey = await env.DB.prepare('SELECT * FROM passkeys WHERE cred_id = ?').bind(credId).first();
    if (!passkey) return json({ error: 'Unknown passkey' }, 401);
    const clientDataJSON = b64urlToBytes(body.clientDataJSON);
    const authenticatorData = b64urlToBytes(body.authenticatorData);
    const signature = b64urlToBytes(body.signature);
    await verifyClientData(clientDataJSON, 'webauthn.get', ch.challenge, originOf(request, env));
    await verifyRpId(authenticatorData, rpIdOf(request, env));
    await verifyAssertion({
      publicJwk: JSON.parse(passkey.public_jwk),
      authenticatorData,
      clientDataJSON,
      signature,
    });
    await env.DB.prepare('DELETE FROM challenges WHERE id = ?').bind(ch.id).run();
    const sid = crypto.randomUUID();
    const exp = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
    await env.DB.prepare('INSERT INTO sessions (id, created_at, expires_at) VALUES (?, ?, ?)')
      .bind(sid, new Date().toISOString(), exp).run();
    const token = sid + '.' + (await hmac(env.SESSION_SECRET, sid));
    return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader(token, request) });
  }

  if (path === '/api/studio/logout' && request.method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': COOKIE + '=; Path=/; Max-Age=0' });
  }

  await requireOwner(request, env);

  if (path === '/api/studio/pages' && request.method === 'GET') {
    const q = url.searchParams.get('q') || '';
    const pages = await listHtml(env, q);
    return json({ pages });
  }

  if (path === '/api/studio/file' && request.method === 'GET') {
    const filePath = safePath(url.searchParams.get('path'));
    const file = await readRepoFile(env, filePath);
    return json({ path: filePath, text: file.text, sha: file.sha });
  }

  if (path === '/api/studio/preview' && request.method === 'GET') {
    const filePath = safePath(url.searchParams.get('path') || 'index.html');
    const file = await readRepoFile(env, filePath);
    const assetBase = env.PREVIEW_ASSET_BASE || 'https://therubberduck.net';
    return html(injectPreview(file.text, filePath, assetBase));
  }

  if (path === '/api/studio/movies' && request.method === 'GET') {
    const files = await loadMovieFiles(env);
    return json({ movies: buildMovieCatalog(files) });
  }

  if (path === '/api/studio/history' && request.method === 'GET') {
    const filePath = safePath(url.searchParams.get('path'));
    return json({ commits: await fileHistory(env, filePath) });
  }

  if (path === '/api/studio/draft' && request.method === 'POST') {
    const body = await request.json();
    const result = await buildDraft(env, body);
    return json(result);
  }

  if (path === '/api/studio/publish' && request.method === 'POST') {
    const body = await request.json();
    const draft = await buildDraft(env, body);
    if (!draft.ok) return json(draft, 400);
    if (!draft.files.length) return json({ error: 'Nothing to publish' }, 400);
    const commit = await commitFiles(
      env,
      draft.files,
      body.message || 'Studio edit: ' + (body.path || 'site')
    );
    return json({ ok: true, commit, pages: await pagesStatus(env) });
  }

  if (path === '/api/studio/undo' && request.method === 'POST') {
    const body = await request.json();
    const filePath = safePath(body.path);
    const history = await fileHistory(env, filePath);
    if (history.length < 2) return json({ error: 'No previous version' }, 400);
    const prev = await getFile(env, filePath, history[1].sha);
    const commit = await commitFiles(
      env,
      [{ path: filePath, text: prev.text }],
      'Studio undo: restore ' + filePath
    );
    return json({ ok: true, commit, restoredFrom: history[1].sha });
  }

  if (path === '/api/studio/live' && request.method === 'GET') {
    const filePath = safePath(url.searchParams.get('path') || 'index.html');
    const needle = url.searchParams.get('q') || '';
    const liveUrl = 'https://therubberduck.net/' + filePath.replace(/index\.html$/, '');
    const res = await fetch(liveUrl, { headers: { 'Cache-Control': 'no-cache' } });
    const text = await res.text();
    return json({ live: needle ? text.includes(needle) : res.ok, status: res.status });
  }

  if (path === '/api/studio/boss' && request.method === 'POST') {
    const body = await request.json();
    const payload = {
      source: 'trd-studio',
      question: String(body.question || ''),
      pageUrl: String(body.pageUrl || ''),
      path: String(body.path || ''),
      selectedText: String(body.selectedText || ''),
      selectedHtml: String(body.selectedHtml || ''),
    };
    if (!env.BOSS_BOT_WEBHOOK_URL) {
      return json({ ok: false, error: 'Boss Bot webhook is not configured', payload }, 503);
    }
    const headers = { 'content-type': 'application/json' };
    if (env.BOSS_BOT_WEBHOOK_SECRET) headers.authorization = 'Bearer ' + env.BOSS_BOT_WEBHOOK_SECRET;
    const res = await fetch(env.BOSS_BOT_WEBHOOK_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) return json({ ok: false, error: 'Boss Bot did not accept the message' }, 502);
    return json({ ok: true });
  }

  if (path === '/api/studio/upload' && request.method === 'POST') {
    const body = await request.json();
    const name = String(body.name || 'image').replace(/[^a-zA-Z0-9._-]/g, '');
    const dest = safePath(body.path || ('images/studio/' + Date.now() + '-' + name));
    if (!/\.(png|jpe?g|webp|gif|svg)$/i.test(dest)) return json({ error: 'Images only' }, 400);
    const bytes = Uint8Array.from(atob(body.base64), (c) => c.charCodeAt(0));
    if (bytes.length > 4_000_000) return json({ error: 'Image is too large' }, 400);
    return json({ ok: true, path: dest, staged: true, bytes: bytes.length, base64: body.base64 });
  }

  return json({ error: 'Not found' }, 404);
}

async function buildDraft(env, body) {
  const files = [];
  const diffs = [];
  const errors = [];
  if (body.movies && body.movies.length) {
    const current = await loadMovieFiles(env);
    for (const edit of body.movies) {
      if (edit.id) {
        const watch = 'watch/' + edit.id + '/index.html';
        try {
          const file = await readRepoFile(env, watch);
          current[watch] = file.text;
        } catch { /* no watch page */ }
      }
    }
    try {
      const applied = applyMovieEdits(current, body.movies);
      const summary = movieEditSummary(current, body.movies);
      if (summary) diffs.push(summary);
      for (const path of applied.changed) {
        files.push({ path, text: applied.files[path] });
        if (path !== 'videos.html' && path !== 'data/video-room-local.js') {
          diffs.push(unifiedDiff(current[path] || '', applied.files[path], path));
        } else {
          diffs.push('Updated ' + path);
        }
      }
    } catch (err) {
      errors.push(err.message);
    }
  }
  if (body.path && body.edits && body.edits.length) {
    const filePath = safePath(body.path);
    const file = await readRepoFile(env, filePath);
    try {
      const next = applyHtmlEdits(file.text, body.edits);
      const guard = htmlGuard(next, file.text);
      if (!guard.ok) errors.push(...guard.errors);
      else if (next !== file.text) {
        files.push({ path: filePath, text: next });
        diffs.push(unifiedDiff(file.text, next, filePath));
      }
    } catch (err) {
      errors.push(err.message);
    }
  }
  if (body.uploads && body.uploads.length) {
    for (const up of body.uploads) {
      files.push({ path: safePath(up.path), bytes: Uint8Array.from(atob(up.base64), (c) => c.charCodeAt(0)) });
      diffs.push('new image ' + up.path);
    }
  }
  return { ok: errors.length === 0, errors, files: files.map((f) => ({ path: f.path, text: f.text, bytes: f.bytes })), diffs };
}

async function serveUi(request, env, url) {
  const session = await currentSession(request, env);
  let assetPath = url.pathname.replace(/^\/studio\/?/, '') || 'index.html';
  if (assetPath.endsWith('/')) assetPath += 'index.html';
  if (!session && assetPath !== 'index.html' && assetPath !== 'studio.css' && assetPath !== 'login.js' && assetPath !== 'studio.js') {
    return new Response('Sign in required', { status: 401, headers: NOINDEX });
  }
  if (!env.ASSETS) return new Response('Studio assets missing', { status: 500, headers: NOINDEX });
  const assetUrl = new URL('/' + assetPath, 'https://studio.local');
  const res = await env.ASSETS.fetch(new Request(assetUrl, request));
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(NOINDEX)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/studio')) {
        if (!env.SESSION_SECRET) return json({ error: 'Studio is not configured' }, 503);
        await ensureDb(env);
        return await handleApi(request, env, url);
      }
      if (url.pathname === '/studio' || url.pathname.startsWith('/studio/')) {
        if (env.DB) await ensureDb(env);
        return await serveUi(request, env, url);
      }
      return new Response('Not found', { status: 404, headers: NOINDEX });
    } catch (err) {
      const status = err.status || 500;
      if (url.pathname.startsWith('/api/')) return json({ error: err.message || 'Error' }, status);
      return new Response(err.message || 'Error', { status, headers: NOINDEX });
    }
  },
};
