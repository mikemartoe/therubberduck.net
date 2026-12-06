#!/usr/bin/env node
/* Site-update announce push for The Rubber Duck web app.
   The owner's standing rule: send a push after every finished site update.
   Usage:
     node tools/push-announce.mjs --title "Q PROOFS" --body "One short line." --url /q-proofs/ --tag q-proofs          (dry run: counts who would get it)
     node tools/push-announce.mjs --title ... --body ... --url ... --tag ... --send                                    (sends to every subscriber)
   Needs the Worker route POST /api/push/admin/announce (workers/trd-push.js) to be deployed.
   The admin token comes from env TRD_PUSH_ADMIN_TOKEN, or from /workspace/.secrets/trd-push-vapid.json (field adminToken). It is never printed.
   Limits (enforced by the Worker): title 60, body 140 characters; url is a path on the site; tag is lowercase-hyphen. */
import { readFileSync } from 'fs';
const a = process.argv.slice(2); const get = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : undefined; };
const send = a.includes('--send');
const msg = { title: get('title'), body: get('body'), url: get('url') || '/', tag: get('tag') || 'site-update' };
if (!msg.title || !msg.body) { console.error('--title and --body are required'); process.exit(2); }
let token = process.env.TRD_PUSH_ADMIN_TOKEN;
if (!token) { try { token = JSON.parse(readFileSync('/workspace/.secrets/trd-push-vapid.json', 'utf8')).adminToken; } catch (e) {} }
if (!token) { console.error('no admin token found'); process.exit(2); }
const base = process.env.TRD_PUSH_BASE || 'https://therubberduck.net';
const r = await fetch(base + '/api/push/admin/announce', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ ...msg, send }) });
const out = await r.json().catch(() => ({}));
console.log(JSON.stringify({ http: r.status, send, ...out }));
process.exit(r.ok ? 0 : 1);
