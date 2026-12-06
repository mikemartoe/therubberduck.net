/* Private Meme Desk: passphrase-gated upload for the Meme Dump.
   Also fail-opens in front of memes.json, site-index.json and share pages
   so a new meme is live and searchable at once, then a GitHub Action
   writes it into the repo. */
import PAGE_HTML from './page.html';

const SITE = 'https://therubberduck.net';
const MEDIA = 'https://memes.therubberduck.net/';
const COOKIE = 'trd_meme_desk';
const NOINDEX = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer' };

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...NOINDEX, ...extra },
  });

function timingSafeEqualBytes(a, b) {
  const len = Math.max(a.length, b.length, 1);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

async function sessionToken(secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('meme-desk-session-v1'));
  const bytes = new Uint8Array(sig);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function safeEqualString(a, b) {
  const enc = new TextEncoder();
  const aa = enc.encode(String(a || ''));
  const bb = enc.encode(String(b || ''));
  // Hash first so length differences do not short-circuit the compare of the secret itself.
  const ha = new Uint8Array(await crypto.subtle.digest('SHA-256', aa));
  const hb = new Uint8Array(await crypto.subtle.digest('SHA-256', bb));
  return timingSafeEqualBytes(ha, hb) && aa.length === bb.length;
}

function cookieOf(request) {
  const raw = request.headers.get('Cookie') || '';
  const m = raw.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

function setSessionCookie(token) {
  return `${COOKIE}=${token}; Path=/desk; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`;
}

async function authorized(request, env, bodyPass) {
  if (!env.UPLOAD_SECRET) return false;
  const token = await sessionToken(env.UPLOAD_SECRET);
  if (await safeEqualString(cookieOf(request), token)) return true;
  const auth = request.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ') && (await safeEqualString(auth.slice(7), env.UPLOAD_SECRET))) return true;
  if (bodyPass && (await safeEqualString(bodyPass, env.UPLOAD_SECRET))) return true;
  return false;
}

async function pullAuthorized(request, env) {
  const auth = request.headers.get('Authorization') || '';
  if (!env.INTAKE_PULL_SECRET || !auth.startsWith('Bearer ')) return false;
  return safeEqualString(auth.slice(7), env.INTAKE_PULL_SECRET);
}

function slugWords(name) {
  const base = String(name || '')
    .replace(/\.[A-Za-z0-9]+$/, '')
    .replace(/%20/g, ' ');
  return base
    .split(/[\s_\-.()[\]]+/)
    .map((p) => p.toLowerCase())
    .filter(Boolean);
}

function slugify(name, taken) {
  let s = slugWords(name).join('-').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (!s) s = 'item';
  const base = s;
  let n = 2;
  while (taken.has(s)) {
    s = `${base}-${n}`;
    n++;
  }
  return s;
}

function splitKeywords(s) {
  return String(s || '')
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function ocrTokens(ocr) {
  const words = [];
  const seen = new Set();
  String(ocr || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .forEach((w) => {
      if (w.length >= 3 && !seen.has(w)) {
        seen.add(w);
        words.push(w);
      }
    });
  return words.slice(0, 24);
}

function orientationOf(w, h) {
  if (w > h * 1.05) return 'landscape';
  if (h > w * 1.05) return 'portrait';
  return 'square';
}

function ratioOf(w, h) {
  const r = w / Math.max(h, 1);
  if (r > 2.2) return 'wide';
  if (r > 1.12) return 'landscape';
  if (r >= 0.88) return 'square';
  return 'portrait';
}

function sizeBucket(w, h) {
  const long = Math.max(w, h);
  if (long >= 1400) return 'large';
  if (long >= 800) return 'medium';
  return 'small';
}

function weightBucket(n) {
  if (n >= 250000) return 'heavy';
  if (n >= 100000) return 'medium';
  return 'light';
}

function todayET() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date()
  );
}

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shareHtml(it) {
  const mid = it.id;
  const title = (it.title || mid).trim();
  const topics = (it.topics || []).slice(0, 4);
  const tFull = `${title} | The Meme Dump | The Rubber Duck™`;
  const desc =
    `A meme from The Rubber Duck's Meme Dump` +
    (topics.length ? ': ' + topics.join(', ') : '') +
    '. Open it, download it or share it at therubberduck.net.';
  const url = `${SITE}/memes/share/${mid}.html`;
  const img = `${MEDIA}memes/card2/${mid}.jpg`;
  const dest = `/memes.html#${mid}`;
  const alt = `${title}, from The Rubber Duck Meme Dump`;
  const ld = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'ImageObject',
    name: title,
    caption: alt,
    contentUrl: img,
    url,
    creator: { '@type': 'Person', name: 'The Rubber Duck' },
    encodingFormat: 'image/jpeg',
    width: 1200,
    height: 630,
    isPartOf: { '@type': 'CollectionPage', name: 'The Meme Dump', url: SITE + '/memes.html' },
  });
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(tFull)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, follow">
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="The Rubber Duck&trade;">
<meta property="og:title" content="${esc(tFull)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(img)}">
<meta property="og:image:secure_url" content="${esc(img)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@TheRubberDuck79">
<meta name="twitter:title" content="${esc(tFull)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(img)}">
<meta name="twitter:image:alt" content="${esc(alt)}">
<link rel="canonical" href="${esc(url)}">
<script type="application/ld+json">${ld}</script>
<meta http-equiv="refresh" content="0; url=${esc(dest)}">
<script>location.replace("/memes.html"+location.search+${JSON.stringify('#' + mid)});</script>
<style>body{margin:0;background:#140e09;color:#f6e3b4;font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}a{color:#e3a82b}</style>
</head><body><p>Opening the meme in <a href="${esc(dest)}">The Meme Dump</a>.</p></body></html>
`;
}

function searchRow(it) {
  const tags = [
    ...(it.topics || []).filter((t) => t !== 'text-in-image'),
    it.ocr || '',
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 800);
  return [7, it.title || it.id, '/memes/share/' + it.id + '.html', tags];
}

async function listIntake(env) {
  const items = [];
  let cursor;
  do {
    const list = await env.MEMES.list({ prefix: 'intake/items/', cursor, limit: 100 });
    for (const obj of list.objects || []) {
      if (!obj.key.endsWith('.json')) continue;
      const got = await env.MEMES.get(obj.key);
      if (!got) continue;
      try {
        const it = JSON.parse(await got.text());
        if (it && it.id) items.push(it);
      } catch (e) {
        /* skip a bad sidecar */
      }
    }
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  return items;
}

async function hasPending(env) {
  const obj = await env.MEMES.head('intake/pending-flag');
  return !!obj;
}

async function refreshPendingFlag(env) {
  const items = await listIntake(env);
  if (items.length) {
    await env.MEMES.put('intake/pending-flag', String(items.length), {
      httpMetadata: { contentType: 'text/plain', cacheControl: 'no-store' },
    });
  } else {
    await env.MEMES.delete('intake/pending-flag');
  }
  return items;
}

async function takenIds(env) {
  const taken = new Set();
  const hashes = new Map();
  const res = await fetch(SITE + '/memes/data/memes.json', { cf: { cacheTtl: 60 } });
  if (res.ok) {
    const data = await res.json();
    const arr = data.items || data;
    for (const it of arr) {
      if (it && it.id) taken.add(it.id);
      if (it && it.sha256) hashes.set(it.sha256, it);
    }
  }
  const pending = await listIntake(env);
  for (const it of pending) {
    if (it.id) taken.add(it.id);
    if (it.sha256) hashes.set(it.sha256, it);
  }
  return { taken, hashes, pending };
}

async function sha256Hex(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  let h = '';
  for (let i = 0; i < d.length; i++) h += d[i].toString(16).padStart(2, '0');
  return h;
}

async function maybeAiOcr(env, bytes) {
  if (!env.AI || !bytes || !bytes.byteLength) return '';
  try {
    const u8 = new Uint8Array(bytes);
    let bin = '';
    const step = 0x8000;
    for (let i = 0; i < u8.length; i += step) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, i + step));
    }
    const image = btoa(bin);
    const out = await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', image },
            {
              type: 'text',
              text: 'Extract every word of visible text in this meme, verbatim, in reading order. Return only the text, no commentary. If there is no text, return an empty string.',
            },
          ],
        },
      ],
    });
    const text = (out && (out.response || out.text || (out.result && out.result.response))) || '';
    return String(text).replace(/\s+/g, ' ').trim();
  } catch (e) {
    return '';
  }
}

async function githubCommit(env, files, message) {
  const token = env.GITHUB_TOKEN;
  const repo = env.GITHUB_REPO || 'mikemartoe/therubberduck.net';
  if (!token) return { ok: false, skipped: true };
  const api = 'https://api.github.com';
  const headers = {
    authorization: 'Bearer ' + token,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
    'user-agent': 'trd-meme-desk',
    'content-type': 'application/json',
  };
  const ref = await fetch(`${api}/repos/${repo}/git/ref/heads/main`, { headers });
  if (!ref.ok) return { ok: false, error: 'github ref ' + ref.status };
  const refJ = await ref.json();
  const sha = refJ.object.sha;
  const commit = await fetch(`${api}/repos/${repo}/git/commits/${sha}`, { headers });
  if (!commit.ok) return { ok: false, error: 'github commit ' + commit.status };
  const treeSha = (await commit.json()).tree.sha;
  const blobs = [];
  for (const f of files) {
    const body = typeof f.content === 'string' ? f.content : new TextDecoder().decode(f.content);
    const b = await fetch(`${api}/repos/${repo}/git/blobs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ content: btoa(unescape(encodeURIComponent(body))), encoding: 'base64' }),
    });
    if (!b.ok) return { ok: false, error: 'github blob ' + b.status };
    const bj = await b.json();
    blobs.push({ path: f.path, mode: '100644', type: 'blob', sha: bj.sha });
  }
  const tree = await fetch(`${api}/repos/${repo}/git/trees`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ base_tree: treeSha, tree: blobs }),
  });
  if (!tree.ok) return { ok: false, error: 'github tree ' + tree.status };
  const newTree = (await tree.json()).sha;
  const made = await fetch(`${api}/repos/${repo}/git/commits`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message,
      tree: newTree,
      parents: [sha],
      author: { name: 'The Rubber Duck', email: 'noreply@therubberduck.net' },
      committer: { name: 'The Rubber Duck', email: 'noreply@therubberduck.net' },
    }),
  });
  if (!made.ok) return { ok: false, error: 'github commit-create ' + made.status };
  const newSha = (await made.json()).sha;
  const patch = await fetch(`${api}/repos/${repo}/git/refs/heads/main`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ sha: newSha }),
  });
  if (!patch.ok) return { ok: false, error: 'github ref-update ' + patch.status };
  return { ok: true, sha: newSha };
}

async function buildRecord({ id, title, keywords, ocr, width, height, bytes, sha, originalName }) {
  const topics = [];
  const seen = new Set();
  function add(t) {
    const v = String(t || '').trim();
    const k = v.toLowerCase();
    if (!v || seen.has(k)) return;
    seen.add(k);
    topics.push(v);
  }
  splitKeywords(keywords).forEach(add);
  slugWords(title).forEach(add);
  const textWords = ocrTokens(ocr);
  if (textWords.length) add('text-in-image');
  const w = width || 0,
    h = height || 0;
  const added = todayET();
  const orig = originalName || id + '.jpg';
  return {
    id,
    file: 'memes/web/' + id + '.jpg',
    title,
    source: orig,
    kind: 'photo',
    typeTag: 'meme',
    ext: 'jpg',
    bytes,
    width: w,
    height: h,
    ratio: ratioOf(w, h),
    orientation: orientationOf(w, h),
    animated: false,
    duration_s: null,
    palette: [],
    family: 'earth',
    brightness: 'mid',
    detail: 'busy',
    textLikely: textWords.length > 0,
    topics,
    year: null,
    sha256: sha,
    added,
    ocr: ocr || '',
    original: 'memes/staging/' + orig,
    motion: 'still',
    aspect: ratioOf(w, h),
    dimensions: w && h ? w + '×' + h : '',
    sizeBucket: sizeBucket(w, h),
    weightBucket: weightBucket(bytes),
    colourFamily: 'earth',
    hue: null,
    hueName: null,
    temperature: 'neutral',
    dominantHex: '#140e09',
    brightnessPct: 50,
    contrast: 50,
    saturation: 20,
    texturePct: 50,
    detailLevel: 'textured',
    textWords,
    textWordCount: textWords.length,
    textConfidence: textWords.length ? 70 : 0,
    textInImage: textWords.length > 0,
    filenameWords: slugWords(title),
    screenshot: false,
    screenshotSignals: [],
    yearSource: null,
    decade: null,
    entityTags: [],
    faces: { count: 0, largestPct: 0 },
    people: [],
    visualTags: ['still', ratioOf(w, h), sizeBucket(w, h), weightBucket(bytes)],
  };
}

async function handleUpload(request, env, ctx) {
  const form = await request.formData();
  if (!(await authorized(request, env, form.get('passphrase')))) return json({ error: 'Unauthorized' }, 401);
  const title = String(form.get('title') || '').trim();
  if (!title) return json({ error: 'Add a title.' }, 400);
  const image = form.get('image');
  const card = form.get('card');
  if (!image || typeof image.arrayBuffer !== 'function') return json({ error: 'Choose a picture first.' }, 400);
  const imgBuf = await image.arrayBuffer();
  if (imgBuf.byteLength < 32) return json({ error: 'That picture looks empty.' }, 400);
  if (imgBuf.byteLength > 2_000_000) return json({ error: 'The picture is too large after shrinking. Try a smaller one.' }, 400);
  let cardBuf = null;
  if (card && typeof card.arrayBuffer === 'function') {
    cardBuf = await card.arrayBuffer();
    if (cardBuf.byteLength > 2_000_000) cardBuf = null;
  }
  let ocr = String(form.get('ocr') || '').replace(/\s+/g, ' ').trim();
  if (!ocr) ocr = await maybeAiOcr(env, imgBuf);
  const width = parseInt(form.get('width'), 10) || 0;
  const height = parseInt(form.get('height'), 10) || 0;
  const sha = await sha256Hex(imgBuf);
  const { taken, hashes } = await takenIds(env);
  if (hashes.has(sha)) {
    const existing = hashes.get(sha);
    const liveUrl = SITE + '/memes.html#' + existing.id;
    const shareUrl = SITE + '/memes/share/' + existing.id + '.html';
    return json({ ok: true, duplicate: true, id: existing.id, liveUrl, shareUrl });
  }
  const id = slugify(title, taken);
  const item = await buildRecord({
    id,
    title,
    keywords: String(form.get('keywords') || ''),
    ocr,
    width,
    height,
    bytes: imgBuf.byteLength,
    sha,
    originalName: image.name || title,
  });
  const imgMeta = { httpMetadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' } };
  await env.MEMES.put('memes/web/' + id + '.jpg', imgBuf, imgMeta);
  if (cardBuf) await env.MEMES.put('memes/card2/' + id + '.jpg', cardBuf, imgMeta);
  const html = shareHtml(item);
  await env.MEMES.put('intake/share/' + id + '.html', html, {
    httpMetadata: { contentType: 'text/html; charset=utf-8', cacheControl: 'public, max-age=60' },
  });
  await env.MEMES.put('intake/items/' + id + '.json', JSON.stringify(item), {
    httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'no-store' },
  });
  await env.MEMES.put('intake/pending-flag', '1', {
    httpMetadata: { contentType: 'text/plain', cacheControl: 'no-store' },
  });
  const liveUrl = SITE + '/memes.html#' + id;
  const shareUrl = SITE + '/memes/share/' + id + '.html';
  if (env.GITHUB_TOKEN) {
    ctx.waitUntil(
      (async () => {
        try {
          const memesRes = await fetch(SITE + '/memes/data/memes.json', { cf: { cacheTtl: 0 } });
          const idxRes = await fetch(SITE + '/assets/search/site-index.json', { cf: { cacheTtl: 0 } });
          if (!memesRes.ok || !idxRes.ok) return;
          const memes = await memesRes.json();
          if ((memes.items || []).some((x) => x && x.id === id)) return;
          memes.items = (memes.items || []).concat([item]);
          memes.count = memes.items.length;
          memes.generated = todayET();
          const index = await idxRes.json();
          const href = '/memes/share/' + id + '.html';
          if (!(index.rows || []).some((r) => r && r[2] === href)) {
            index.rows = (index.rows || []).concat([searchRow(item)]);
            index.built = todayET();
          }
          await githubCommit(
            env,
            [
              { path: 'memes/data/memes.json', content: JSON.stringify(memes, null, 2) + '\n' },
              { path: 'memes/share/' + id + '.html', content: html },
              { path: 'assets/search/site-index.json', content: JSON.stringify(index, null, 0) },
            ],
            'Meme Dump: add ' + id
          );
        } catch (e) {
          console.log(JSON.stringify({ event: 'github-commit-failed', id }));
        }
      })()
    );
  }
  return json({ ok: true, id, liveUrl, shareUrl, ocr: item.ocr || '' });
}

async function handlePending(request, env) {
  if (!(await pullAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
  const items = await listIntake(env);
  return json({ ok: true, items });
}

async function handleAck(request, env) {
  if (!(await pullAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
  const body = await request.json().catch(() => ({}));
  const ids = Array.isArray(body.ids) ? body.ids : [];
  for (const id of ids) {
    const safe = String(id).replace(/[^a-z0-9-]/g, '');
    if (!safe) continue;
    await env.MEMES.delete('intake/items/' + safe + '.json');
    await env.MEMES.delete('intake/share/' + safe + '.html');
  }
  await refreshPendingFlag(env);
  return json({ ok: true, removed: ids.length });
}

async function handleDelete(request, env) {
  if (!(await pullAuthorized(request, env))) return json({ error: 'Unauthorized' }, 401);
  const body = await request.json().catch(() => ({}));
  const id = String(body.id || '').replace(/[^a-z0-9-]/g, '');
  if (!id) return json({ error: 'missing id' }, 400);
  await env.MEMES.delete('intake/items/' + id + '.json');
  await env.MEMES.delete('intake/share/' + id + '.html');
  await env.MEMES.delete('memes/web/' + id + '.jpg');
  await env.MEMES.delete('memes/card2/' + id + '.jpg');
  await refreshPendingFlag(env);
  return json({ ok: true, id });
}

async function mergeMemes(request, env) {
  try {
    if (!(await hasPending(env))) return fetch(request);
  } catch (e) {
    return fetch(request);
  }
  const origin = await fetch(request);
  if (!origin.ok) return origin;
  let pending;
  try {
    pending = await listIntake(env);
  } catch (e) {
    return origin;
  }
  if (!pending.length) return origin;
  const data = await origin.json();
  const base = data.items || data;
  const seen = new Set();
  const merged = [];
  for (const it of pending.concat(base)) {
    if (it && it.id && !seen.has(it.id)) {
      seen.add(it.id);
      merged.push(it);
    }
  }
  const out = Array.isArray(data) ? merged : Object.assign({}, data, { items: merged, count: merged.length });
  return new Response(JSON.stringify(out), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': origin.headers.get('access-control-allow-origin') || '*',
    },
  });
}

async function mergeIndex(request, env) {
  try {
    if (!(await hasPending(env))) return fetch(request);
  } catch (e) {
    return fetch(request);
  }
  const origin = await fetch(request);
  if (!origin.ok) return origin;
  let pending;
  try {
    pending = await listIntake(env);
  } catch (e) {
    return origin;
  }
  if (!pending.length) return origin;
  const data = await origin.json();
  const rows = data.rows ? data.rows.slice() : [];
  const have = new Set(rows.map((r) => r && r[2]));
  for (const it of pending) {
    const row = searchRow(it);
    if (!have.has(row[2])) rows.push(row);
  }
  const out = Object.assign({}, data, { rows });
  return new Response(JSON.stringify(out), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'access-control-allow-origin': origin.headers.get('access-control-allow-origin') || '*',
    },
  });
}

async function mergeShare(request, env, pathname) {
  const origin = await fetch(request);
  if (origin.status !== 404) return origin;
  const m = pathname.match(/^\/memes\/share\/([^/]+)\.html$/);
  if (!m) return origin;
  const id = decodeURIComponent(m[1]).replace(/[^a-z0-9-]/gi, '');
  if (!id) return origin;
  const got = await env.MEMES.get('intake/share/' + id + '.html');
  if (!got) return origin;
  return new Response(got.body, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, follow',
    },
  });
}

function deskPage() {
  return new Response(PAGE_HTML, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy':
        "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' 'unsafe-eval' https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src 'self' blob: data: https://therubberduck.net; connect-src 'self' blob: data: https://cdn.jsdelivr.net https://*.jsdelivr.net; worker-src blob: data: https://cdn.jsdelivr.net; child-src blob: data: https://cdn.jsdelivr.net; font-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      ...NOINDEX,
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    ctx.passThroughOnException();
    const url = new URL(request.url);
    const p = url.pathname;

    if (p === '/memes/data/memes.json' || p.startsWith('/memes/data/memes.json')) {
      try {
        return await mergeMemes(request, env);
      } catch (e) {
        return fetch(request);
      }
    }
    if (p === '/assets/search/site-index.json' || p.startsWith('/assets/search/site-index.json')) {
      try {
        return await mergeIndex(request, env);
      } catch (e) {
        return fetch(request);
      }
    }
    if (request.method === 'OPTIONS' && p.startsWith('/desk/')) {
      return new Response(null, { headers: { allow: 'GET, POST, OPTIONS', ...NOINDEX } });
    }

    if (p === '/desk' || p === '/desk/') {
      return new Response(null, { status: 302, headers: { location: '/desk/m', ...NOINDEX } });
    }
    if (p === '/desk/m' || p === '/desk/m/' || p === '/desk/m/index.html') {
      return deskPage();
    }
    if (p === '/desk/m/api/session' && request.method === 'GET') {
      return json({ ok: await authorized(request, env) });
    }
    if (p === '/desk/m/api/login' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      if (!(await authorized(request, env, body.passphrase))) return json({ ok: false, error: 'Wrong passphrase.' }, 401);
      const token = await sessionToken(env.UPLOAD_SECRET);
      return json({ ok: true }, 200, { 'set-cookie': setSessionCookie(token) });
    }
    if (p === '/desk/m/api/upload' && request.method === 'POST') {
      return handleUpload(request, env, ctx);
    }
    if (p === '/desk/m/api/pending' && request.method === 'GET') {
      return handlePending(request, env);
    }
    if (p === '/desk/m/api/ack' && request.method === 'POST') {
      return handleAck(request, env);
    }
    if (p === '/desk/m/api/delete' && request.method === 'POST') {
      return handleDelete(request, env);
    }
    if (p.startsWith('/desk/')) return json({ error: 'Not found' }, 404);
    return fetch(request);
  },
};
