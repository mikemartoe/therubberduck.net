import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(dir, 'src/page.html'), 'utf8');
const js = fs.readFileSync(path.join(dir, 'src/index.js'), 'utf8');
if (!js.includes("import PAGE_HTML from './page.html';")) {
  throw new Error('expected page import');
}
const out = js.replace("import PAGE_HTML from './page.html';", 'const PAGE_HTML = ' + JSON.stringify(html) + ';');
const dest = path.join(dir, 'dist/worker.js');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, out);
console.log('wrote', dest, out.length, 'bytes');
