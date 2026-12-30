/* Private Theater catalog: titles and descriptions live in JSON/JS, not card HTML. */

import {
  jsCatalogGuard,
  jsonGuard,
  patchJsObjectField,
  patchJsonFieldById,
} from './patch.js';

const ROOM = 'videos.html';
const LOCAL_JSON = 'data/video-room-local.json';
const LOCAL_JS = 'data/video-room-local.js';

function extractAssignedArray(source, marker) {
  const at = source.indexOf(marker);
  if (at === -1) return [];
  const start = source.indexOf('[', at);
  if (start === -1) return [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return JSON.parse(source.slice(start, i + 1));
    }
  }
  return [];
}

function extractDoubleFeatures(source) {
  const at = source.indexOf('const DOUBLE_FEATURES = ');
  if (at === -1) return [];
  const start = source.indexOf('[', at);
  const end = source.indexOf('];', start);
  if (start === -1 || end === -1) return [];
  const block = source.slice(start, end + 1);
  const items = [];
  const re = /\{\s*id:\s*'([^']+)'\s*,\s*t:\s*'((?:\\'|[^'])*)'/g;
  let m;
  while ((m = re.exec(block))) {
    const id = m[1];
    const title = m[2].replace(/\\'/g, "'");
    const descMatch = block.slice(m.index).match(/desc:\s*"((?:\\.|[^"\\])*)"/);
    const desc = descMatch ? JSON.parse('"' + descMatch[1] + '"') : '';
    items.push({ id, t: title, desc, source: 'double' });
  }
  return items;
}

export function buildMovieCatalog(files) {
  const room = files[ROOM] || '';
  const rumble = extractAssignedArray(room, 'const ALL = ');
  const doubles = extractDoubleFeatures(room);
  let local = [];
  if (files[LOCAL_JSON]) local = JSON.parse(files[LOCAL_JSON]);
  else if (files[LOCAL_JS]) {
    local = JSON.parse(files[LOCAL_JS].split(' = ').slice(1).join(' = ').trim().replace(/;?\s*$/, ''));
  }
  const byId = new Map();
  for (const v of rumble) {
    byId.set(v.id, {
      id: v.id,
      t: v.t || '',
      desc: v.desc || '',
      th: v.th || '',
      live: !!v.live,
      rp: !!v.rp,
      source: 'rumble',
      file: ROOM,
    });
  }
  for (const v of local) {
    byId.set(v.id, {
      id: v.id,
      t: v.t || '',
      desc: v.desc || '',
      th: v.th || '',
      live: !!v.live,
      rp: !!v.rp,
      source: 'local',
      file: LOCAL_JSON,
    });
  }
  for (const v of doubles) {
    const prev = byId.get(v.id) || {};
    byId.set(v.id, {
      ...prev,
      id: v.id,
      t: v.t || prev.t || '',
      desc: v.desc || prev.desc || '',
      source: 'double',
      file: ROOM,
    });
  }
  return [...byId.values()];
}

function patchWatchHtml(html, movie) {
  let next = html;
  const title = movie.t;
  const desc = movie.desc || title;
  next = next.replace(/<title>[^<]*<\/title>/, '<title>' + escapeXml(title) + ' | The Rubber Duck™</title>');
  next = next.replace(/<h1>[^<]*<\/h1>/, '<h1>' + escapeXml(title) + '</h1>');
  next = next.replace(
    /(<meta name="description" content=")[^"]*(")/,
    '$1' + escapeAttr(desc.slice(0, 300)) + '$2'
  );
  next = next.replace(
    /(<div class="text">)[\s\S]*?(<\/div>)/,
    '$1' + escapeXml(desc).replace(/\n/g, '<br>') + '$2'
  );
  return next;
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(s) {
  return escapeXml(s).replace(/"/g, '&quot;');
}

export function movieEditSummary(files, edits) {
  const catalog = buildMovieCatalog(files);
  const lines = [];
  for (const edit of edits || []) {
    const movie = catalog.find((m) => m.id === edit.id);
    if (!movie) continue;
    if (edit.t != null && edit.t !== movie.t) lines.push(movie.id + ' title: ' + movie.t + ' → ' + edit.t);
    if (edit.desc != null && edit.desc !== movie.desc) {
      lines.push(movie.id + ' description: ' + movie.desc.slice(0, 80) + ' → ' + String(edit.desc).slice(0, 80));
    }
    if (edit.th != null && edit.th !== movie.th) lines.push(movie.id + ' poster: ' + movie.th + ' → ' + edit.th);
  }
  return lines.join('\n');
}

export function applyMovieEdits(files, edits) {
  const next = { ...files };
  const changed = new Set();
  for (const edit of edits || []) {
    const id = edit.id;
    const catalog = buildMovieCatalog(next);
    const movie = catalog.find((m) => m.id === id);
    if (!movie) throw new Error('Unknown movie ' + id);
    if (edit.t != null && edit.t !== movie.t) {
      if (!String(edit.t).trim()) throw new Error('A movie title cannot be empty.');
      if (movie.source === 'local') {
        next[LOCAL_JSON] = patchJsonFieldById(next[LOCAL_JSON], id, 't', edit.t).source;
        next[LOCAL_JS] = patchJsonFieldById(next[LOCAL_JS], id, 't', edit.t).source;
        changed.add(LOCAL_JSON);
        changed.add(LOCAL_JS);
      } else if (movie.source === 'double') {
        next[ROOM] = patchJsObjectField(next[ROOM], id, 't', edit.t).source;
        changed.add(ROOM);
      } else {
        next[ROOM] = patchJsonFieldById(next[ROOM], id, 't', edit.t).source;
        changed.add(ROOM);
      }
    }
    if (edit.desc != null && edit.desc !== movie.desc) {
      if (movie.source === 'local') {
        next[LOCAL_JSON] = patchJsonFieldById(next[LOCAL_JSON], id, 'desc', edit.desc).source;
        next[LOCAL_JS] = patchJsonFieldById(next[LOCAL_JS], id, 'desc', edit.desc).source;
        changed.add(LOCAL_JSON);
        changed.add(LOCAL_JS);
      } else if (movie.source === 'double') {
        next[ROOM] = patchJsObjectField(next[ROOM], id, 'desc', edit.desc).source;
        changed.add(ROOM);
      } else {
        next[ROOM] = patchJsonFieldById(next[ROOM], id, 'desc', edit.desc).source;
        changed.add(ROOM);
      }
    }
    if (edit.th != null && edit.th !== movie.th) {
      if (movie.source === 'local') {
        next[LOCAL_JSON] = patchJsonFieldById(next[LOCAL_JSON], id, 'th', edit.th).source;
        next[LOCAL_JS] = patchJsonFieldById(next[LOCAL_JS], id, 'th', edit.th).source;
        changed.add(LOCAL_JSON);
        changed.add(LOCAL_JS);
      } else if (movie.source !== 'double') {
        next[ROOM] = patchJsonFieldById(next[ROOM], id, 'th', edit.th).source;
        changed.add(ROOM);
      }
    }
    const watch = 'watch/' + id + '/index.html';
    if (next[watch] && (edit.t != null || edit.desc != null)) {
      const updated = { ...movie, t: edit.t != null ? edit.t : movie.t, desc: edit.desc != null ? edit.desc : movie.desc };
      const patched = patchWatchHtml(next[watch], updated);
      if (patched !== next[watch]) {
        next[watch] = patched;
        changed.add(watch);
      }
    }
  }
  if (next[LOCAL_JSON]) {
    const g = jsonGuard(next[LOCAL_JSON]);
    if (!g.ok) throw new Error(g.errors[0]);
  }
  if (next[LOCAL_JS]) {
    const g = jsCatalogGuard(next[LOCAL_JS]);
    if (!g.ok) throw new Error(g.errors[0]);
  }
  return { files: next, changed: [...changed] };
}
