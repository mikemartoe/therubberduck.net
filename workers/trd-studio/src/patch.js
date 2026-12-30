/* Surgical source edits. The original file is preserved except the edited spans. */

const VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr',
]);

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function decodeHtml(text) {
  return String(text)
    .replace(/&nbsp;/g, '\u00a0')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

export function encodeLike(originalEncoded, newText) {
  const decoded = decodeHtml(originalEncoded);
  if (decoded === originalEncoded) return escapeHtml(newText).replace(/&quot;/g, '"');
  let out = String(newText);
  if (originalEncoded.includes('&amp;') || originalEncoded.includes('&')) out = out.replace(/&/g, '&amp;');
  if (originalEncoded.includes('&lt;')) out = out.replace(/</g, '&lt;');
  if (originalEncoded.includes('&gt;')) out = out.replace(/>/g, '&gt;');
  if (originalEncoded.includes('&quot;')) out = out.replace(/"/g, '&quot;');
  if (originalEncoded.includes('&#39;')) out = out.replace(/'/g, '&#39;');
  else if (originalEncoded.includes('&apos;')) out = out.replace(/'/g, '&apos;');
  return out;
}

function findAll(hay, needle) {
  const hits = [];
  if (!needle) return hits;
  let from = 0;
  while (from <= hay.length) {
    const i = hay.indexOf(needle, from);
    if (i === -1) break;
    hits.push(i);
    from = i + Math.max(needle.length, 1);
  }
  return hits;
}

export function replaceUnique(source, original, next, hintBefore = '', hintAfter = '') {
  if (original === next) return { source, changed: false };
  const candidates = [original];
  const escaped = escapeHtml(original);
  if (escaped !== original) candidates.push(escaped);
  const decoded = decodeHtml(original);
  if (decoded !== original) candidates.push(decoded);

  for (const needle of candidates) {
    const hits = findAll(source, needle);
    if (hits.length === 1) {
      const i = hits[0];
      const written = needle === original ? next : encodeLike(needle, next);
      return {
        source: source.slice(0, i) + written + source.slice(i + needle.length),
        changed: true,
      };
    }
    if (hits.length > 1 && (hintBefore || hintAfter)) {
      const narrowed = hits.filter((i) => {
        const before = source.slice(Math.max(0, i - hintBefore.length), i);
        const after = source.slice(i + needle.length, i + needle.length + hintAfter.length);
        return (!hintBefore || before.endsWith(hintBefore) || before.includes(hintBefore))
          && (!hintAfter || after.startsWith(hintAfter) || after.includes(hintAfter));
      });
      if (narrowed.length === 1) {
        const i = narrowed[0];
        const written = needle === original ? next : encodeLike(needle, next);
        return {
          source: source.slice(0, i) + written + source.slice(i + needle.length),
          changed: true,
        };
      }
    }
  }
  throw new Error('Could not find a unique place in the file for: ' + original.slice(0, 80));
}

export function replaceAttr(source, tagHint, attr, oldValue, newValue) {
  if (oldValue === newValue) return { source, changed: false };
  const patterns = [
    attr + '="' + oldValue + '"',
    attr + "='" + oldValue + "'",
    attr + '="' + escapeHtml(oldValue) + '"',
  ];
  for (const pat of patterns) {
    const hits = findAll(source, pat);
    const use = tagHint
      ? hits.filter((i) => source.slice(Math.max(0, i - 180), i).includes(tagHint))
      : hits;
    if (use.length === 1 || (use.length > 1 && hits.length === 1)) {
      const i = use[0];
      const quote = pat.includes("='") ? "'" : '"';
      const written = attr + '=' + quote + newValue + quote;
      return { source: source.slice(0, i) + written + source.slice(i + pat.length), changed: true };
    }
    if (hits.length === 1) {
      const i = hits[0];
      const quote = pat.includes("='") ? "'" : '"';
      const written = attr + '=' + quote + newValue + quote;
      return { source: source.slice(0, i) + written + source.slice(i + pat.length), changed: true };
    }
  }
  throw new Error('Could not find ' + attr + '="' + oldValue + '" to update');
}

function skipWs(s, i) {
  while (i < s.length && /\s/.test(s[i])) i++;
  return i;
}

function readJsonString(s, i) {
  if (s[i] !== '"') throw new Error('expected string');
  let j = i + 1;
  let out = '';
  while (j < s.length) {
    const c = s[j];
    if (c === '\\') {
      out += s[j] + s[j + 1];
      j += 2;
      continue;
    }
    if (c === '"') return { raw: s.slice(i, j + 1), value: JSON.parse(s.slice(i, j + 1)), end: j + 1 };
    out += c;
    j++;
  }
  throw new Error('unterminated string');
}

function findJsonObjectById(source, id) {
  const needles = ['"id":"' + id + '"', '"id": "' + id + '"', '"id" : "' + id + '"'];
  let at = -1;
  for (const n of needles) {
    at = source.indexOf(n);
    if (at !== -1) break;
  }
  if (at === -1) return null;
  let start = at;
  while (start > 0 && source[start] !== '{') start--;
  if (source[start] !== '{') return null;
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
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return { start, end: i + 1, text: source.slice(start, i + 1) };
    }
  }
  return null;
}

export function patchJsonFieldById(source, id, field, newValue) {
  const obj = findJsonObjectById(source, id);
  if (!obj) throw new Error('No catalog entry for ' + id);
  const key = '"' + field + '"';
  let i = obj.text.indexOf(key);
  if (i === -1) throw new Error('Field ' + field + ' missing on ' + id);
  i = skipWs(obj.text, i + key.length);
  if (obj.text[i] !== ':') throw new Error('Bad field ' + field);
  i = skipWs(obj.text, i + 1);
  const str = readJsonString(obj.text, i);
  if (str.value === newValue) return { source, changed: false };
  const encoded = JSON.stringify(newValue);
  const nextObj = obj.text.slice(0, i) + encoded + obj.text.slice(str.end);
  return {
    source: source.slice(0, obj.start) + nextObj + source.slice(obj.end),
    changed: true,
  };
}

function readJsString(s, i) {
  const q = s[i];
  if (q !== '"' && q !== "'") throw new Error('expected js string');
  let j = i + 1;
  let value = '';
  while (j < s.length) {
    const c = s[j];
    if (c === '\\') {
      const n = s[j + 1];
      const map = { n: '\n', r: '\r', t: '\t', '\\': '\\', '"': '"', "'": "'" };
      value += map[n] !== undefined ? map[n] : n;
      j += 2;
      continue;
    }
    if (c === q) return { value, end: j + 1, quote: q };
    value += c;
    j++;
  }
  throw new Error('unterminated js string');
}

function encodeJsString(value, quote) {
  let out = '';
  for (const ch of String(value)) {
    if (ch === '\\') out += '\\\\';
    else if (ch === quote) out += '\\' + quote;
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else out += ch;
  }
  return quote + out + quote;
}

export function patchJsObjectField(source, id, field, newValue) {
  const idNeedles = ["id: '" + id + "'", 'id: "' + id + '"', '"id":"' + id + '"', '"id": "' + id + '"'];
  let at = -1;
  for (const n of idNeedles) {
    at = source.indexOf(n);
    if (at !== -1) break;
  }
  if (at === -1) throw new Error('No script entry for ' + id);
  const windowStart = Math.max(0, at - 40);
  const slice = source.slice(windowStart, Math.min(source.length, at + 12000));
  const fieldNeedles = [field + ':', field + ' :', '"' + field + '":', '"' + field + '": '];
  let f = -1;
  let used = '';
  for (const n of fieldNeedles) {
    const idx = slice.indexOf(n);
    if (idx !== -1 && (f === -1 || idx < f)) {
      f = idx;
      used = n;
    }
  }
  if (f === -1) throw new Error('Field ' + field + ' missing on ' + id);
  let i = skipWs(slice, f + used.length);
  const str = readJsString(slice, i);
  if (str.value === newValue) return { source, changed: false };
  const abs = windowStart + i;
  const encoded = encodeJsString(newValue, str.quote);
  return {
    source: source.slice(0, abs) + encoded + source.slice(windowStart + str.end),
    changed: true,
  };
}

export function htmlGuard(html, original) {
  const errors = [];
  const text = String(html || '');
  if (!text.trim()) errors.push('The page would be empty.');
  if (original && text.length < Math.min(80, original.length * 0.2)) {
    errors.push('The page lost most of its content.');
  }
  const lower = text.toLowerCase();
  if (original && /<html[\s>]/i.test(original) && !/<html[\s>]/i.test(text)) {
    errors.push('The page is missing its html tag.');
  }
  if (original && /<body[\s>]/i.test(original) && !/<body[\s>]/i.test(text)) {
    errors.push('The page is missing its body tag.');
  }
  const stripped = text
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const re = /<\/?([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>/g;
  const stack = [];
  let m;
  while ((m = re.exec(stripped))) {
    const raw = m[0];
    const name = m[1].toLowerCase();
    if (VOID.has(name) || raw.endsWith('/>') || raw.startsWith('<!')) continue;
    if (raw.startsWith('</')) {
      const last = stack.pop();
      if (last !== name) {
        errors.push('Unbalanced markup near </' + name + '>.');
        break;
      }
    } else {
      stack.push(name);
    }
  }
  if (stack.length) errors.push('Unclosed <' + stack[stack.length - 1] + '> tag.');
  const visible = decodeHtml(stripped.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  if (original && visible.length < 8) errors.push('The page has almost no visible text.');
  return { ok: errors.length === 0, errors };
}

export function jsonGuard(text) {
  try {
    JSON.parse(text);
    return { ok: true, errors: [] };
  } catch (err) {
    return { ok: false, errors: ['JSON is not valid: ' + err.message] };
  }
}

export function jsCatalogGuard(text) {
  const marker = ' = ';
  const i = text.indexOf(marker);
  if (i === -1) return { ok: false, errors: ['Catalog script is missing its assignment.'] };
  try {
    JSON.parse(text.slice(i + marker.length).trim().replace(/;?\s*$/, ''));
    return { ok: true, errors: [] };
  } catch (err) {
    return { ok: false, errors: ['Catalog script is not valid: ' + err.message] };
  }
}

export function applyHtmlEdits(source, edits) {
  let next = source;
  for (const edit of edits || []) {
    if (edit.kind === 'text') {
      next = replaceUnique(next, edit.original, edit.next, edit.before || '', edit.after || '').source;
    } else if (edit.kind === 'attr') {
      next = replaceAttr(next, edit.hint || '', edit.attr, edit.original, edit.next).source;
    } else {
      throw new Error('Unknown edit kind');
    }
  }
  return next;
}

export function unifiedDiff(before, after, path) {
  if (before === after) return '';
  const a = before.split('\n');
  const b = after.split('\n');
  const lines = ['--- a/' + path, '+++ b/' + path];
  const max = Math.max(a.length, b.length);
  let shown = 0;
  for (let i = 0; i < max && shown < 400; i++) {
    if (a[i] === b[i]) continue;
    const from = Math.max(0, i - 2);
    const to = Math.min(max, i + 3);
    lines.push('@@ line ' + (i + 1) + ' @@');
    for (let j = from; j < to; j++) {
      if (a[j] !== undefined && a[j] !== b[j]) lines.push('-' + a[j]);
      if (b[j] !== undefined && a[j] !== b[j]) lines.push('+' + b[j]);
      else if (a[j] !== undefined && a[j] === b[j]) lines.push(' ' + a[j]);
    }
    shown += 1;
    i = to - 1;
  }
  return lines.join('\n');
}
