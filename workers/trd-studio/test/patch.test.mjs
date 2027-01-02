import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyHtmlEdits, htmlGuard, patchJsonFieldById, replaceUnique } from '../src/patch.js';
import { applyMovieEdits, buildMovieCatalog } from '../src/movies.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('text replace keeps the rest of the file byte-for-byte', () => {
  const src = '<html><body><h1>Hello</h1><script>const x = 1;</script></body></html>';
  const next = applyHtmlEdits(src, [{ kind: 'text', original: 'Hello', next: 'Howdy' }]);
  assert.equal(next, '<html><body><h1>Howdy</h1><script>const x = 1;</script></body></html>');
});

test('html guard rejects an emptied page', () => {
  const original = '<html><body><p>Plenty of words on this page for visitors.</p></body></html>';
  const guard = htmlGuard('<html><body></body></html>', original);
  assert.equal(guard.ok, false);
});

test('movie catalog reads rumble, local, and double-feature titles', async () => {
  const files = {
    'videos.html': await readFile(path.join(ROOT, 'videos.html'), 'utf8'),
    'data/video-room-local.json': await readFile(path.join(ROOT, 'data/video-room-local.json'), 'utf8'),
    'data/video-room-local.js': await readFile(path.join(ROOT, 'data/video-room-local.js'), 'utf8'),
  };
  const movies = buildMovieCatalog(files);
  assert.ok(movies.length > 50);
  assert.ok(movies.find((m) => m.id === 'v416nbw'));
  assert.ok(movies.find((m) => m.source === 'local'));
  assert.ok(movies.find((m) => m.id === 'l0142c95181' && /Ring of Power/.test(m.t)));
});

test('editing a rumble title patches videos.html only at that field', async () => {
  const files = {
    'videos.html': await readFile(path.join(ROOT, 'videos.html'), 'utf8'),
    'data/video-room-local.json': await readFile(path.join(ROOT, 'data/video-room-local.json'), 'utf8'),
    'data/video-room-local.js': await readFile(path.join(ROOT, 'data/video-room-local.js'), 'utf8'),
  };
  const before = files['videos.html'];
  const applied = applyMovieEdits(files, [{ id: 'v416nbw', t: 'The News-Benders, BBC 1968', desc: 'Updated newsroom note.' }]);
  const after = applied.files['videos.html'];
  assert.match(after, /"id":"v416nbw","t":"The News-Benders, BBC 1968"/);
  assert.match(after, /"desc":"Updated newsroom note."/);
  assert.equal(after.includes('const ALL = '), true);
  assert.equal(after.includes('<script src="/data/video-room-local.js'), true);
  assert.notEqual(after, before);
  assert.equal(applied.files['data/video-room-local.json'], files['data/video-room-local.json']);
});

test('editing a local title updates json and js together', async () => {
  const files = {
    'videos.html': await readFile(path.join(ROOT, 'videos.html'), 'utf8'),
    'data/video-room-local.json': await readFile(path.join(ROOT, 'data/video-room-local.json'), 'utf8'),
    'data/video-room-local.js': await readFile(path.join(ROOT, 'data/video-room-local.js'), 'utf8'),
  };
  const applied = applyMovieEdits(files, [{ id: 'l7891ffefc8', t: 'Celebrities Original Names', desc: 'A shorter note.' }]);
  assert.match(applied.files['data/video-room-local.json'], /"t": "Celebrities Original Names"/);
  assert.match(applied.files['data/video-room-local.js'], /"t": "Celebrities Original Names"/);
  JSON.parse(applied.files['data/video-room-local.json']);
});

test('editing a double-feature card patches the series title in videos.html', async () => {
  const files = {
    'videos.html': await readFile(path.join(ROOT, 'videos.html'), 'utf8'),
    'data/video-room-local.json': await readFile(path.join(ROOT, 'data/video-room-local.json'), 'utf8'),
    'data/video-room-local.js': await readFile(path.join(ROOT, 'data/video-room-local.js'), 'utf8'),
  };
  const applied = applyMovieEdits(files, [{ id: 'l0142c95181', t: 'Ring of Power Restored', desc: 'Four restored parts.' }]);
  assert.match(applied.files['videos.html'], /t: 'Ring of Power Restored'/);
  assert.match(applied.files['videos.html'], /desc: "Four restored parts\."/);
});

test('unique replace fails closed when the text is missing', () => {
  assert.throws(() => replaceUnique('abc', 'zzz', 'yyy'));
});

test('json field patch leaves neighboring keys alone', () => {
  const src = '[{"id":"a","t":"One","desc":"Alpha"},{"id":"b","t":"Two","desc":"Beta"}]';
  const next = patchJsonFieldById(src, 'b', 't', 'Deux').source;
  assert.equal(next, '[{"id":"a","t":"One","desc":"Alpha"},{"id":"b","t":"Deux","desc":"Beta"}]');
});
