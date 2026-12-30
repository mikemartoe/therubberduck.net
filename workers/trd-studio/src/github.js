/* GitHub Contents / Git Data API. Commits as The Rubber Duck only. */

const AUTHOR = { name: 'The Rubber Duck', email: 'noreply@therubberduck.net' };

function headers(token) {
  return {
    Authorization: 'Bearer ' + token,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'trd-studio',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function gh(env, path, init = {}) {
  const repo = env.GITHUB_REPO || 'mikemartoe/therubberduck.net';
  const res = await fetch('https://api.github.com/repos/' + repo + path, {
    ...init,
    headers: { ...headers(env.GITHUB_TOKEN), ...(init.headers || {}) },
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
  if (!res.ok) {
    const err = new Error((data && data.message) || ('GitHub ' + res.status));
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function getFile(env, path, ref = 'main') {
  const data = await gh(env, '/contents/' + encodeURI(path) + '?ref=' + encodeURIComponent(ref));
  if (Array.isArray(data)) return { type: 'dir', entries: data };
  const buf = Uint8Array.from(atob(data.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
  const text = new TextDecoder().decode(buf);
  return { type: 'file', path, sha: data.sha, text, encoding: data.encoding };
}

export async function listHtml(env, query = '') {
  const repo = env.GITHUB_REPO || 'mikemartoe/therubberduck.net';
  const ref = await gh(env, '/git/ref/heads/main');
  const commit = await gh(env, '/git/commits/' + ref.object.sha);
  const tree = await gh(env, '/git/trees/' + commit.tree.sha + '?recursive=1');
  const q = query.trim().toLowerCase();
  const pages = [];
  for (const item of tree.tree || []) {
    if (item.type !== 'blob' || !item.path.endsWith('.html')) continue;
    if (item.path.startsWith('workers/') || item.path.startsWith('tools/')) continue;
    if (q && !item.path.toLowerCase().includes(q)) continue;
    pages.push(item.path);
    if (pages.length >= 80) break;
  }
  return pages;
}

export async function fileHistory(env, path) {
  const commits = await gh(env, '/commits?path=' + encodeURIComponent(path) + '&sha=main&per_page=8');
  return (commits || []).map((c) => ({
    sha: c.sha,
    message: c.commit && c.commit.message,
    date: c.commit && c.commit.committer && c.commit.committer.date,
  }));
}

function b64(text) {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function b64bytes(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export async function commitFiles(env, files, message) {
  const ref = await gh(env, '/git/ref/heads/main');
  const headSha = ref.object.sha;
  const head = await gh(env, '/git/commits/' + headSha);
  const treeItems = [];
  for (const file of files) {
    const blob = await gh(env, '/git/blobs', {
      method: 'POST',
      body: JSON.stringify(
        file.bytes
          ? { content: b64bytes(file.bytes), encoding: 'base64' }
          : { content: file.text, encoding: 'utf-8' }
      ),
    });
    treeItems.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const tree = await gh(env, '/git/trees', {
    method: 'POST',
    body: JSON.stringify({ base_tree: head.tree.sha, tree: treeItems }),
  });
  const commit = await gh(env, '/git/commits', {
    method: 'POST',
    body: JSON.stringify({
      message,
      tree: tree.sha,
      parents: [headSha],
      author: AUTHOR,
      committer: AUTHOR,
    }),
  });
  await gh(env, '/git/refs/heads/main', {
    method: 'PATCH',
    body: JSON.stringify({ sha: commit.sha, force: false }),
  });
  return { sha: commit.sha, url: commit.html_url };
}

export async function pagesStatus(env) {
  try {
    const pages = await gh(env, '/pages');
    return { status: pages.status, html_url: pages.html_url };
  } catch {
    return { status: 'unknown' };
  }
}

export { AUTHOR, b64 };
