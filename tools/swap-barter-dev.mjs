#!/usr/bin/env node
/* Local static server that proxies /api/swap to wrangler on 8787. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT || 8080);
const api = process.env.SWAP_API || 'http://127.0.0.1:8787';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json'
};

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (url.pathname.startsWith('/api/swap')) {
    const headers = { ...req.headers, host: '127.0.0.1:8787' };
    delete headers['accept-encoding'];
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const upstream = await fetch(api + url.pathname + url.search, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body
    });
    const outHeaders = {};
    upstream.headers.forEach((v, k) => {
      if (k !== 'transfer-encoding' && k !== 'content-encoding' && k !== 'content-length') outHeaders[k] = v;
    });
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, outHeaders);
    res.end(buf);
    return;
  }
  let file = path.join(root, decodeURIComponent(url.pathname));
  if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(root)) {
    res.writeHead(403); res.end('forbidden'); return;
  }
  sendFile(res, file);
});

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (!url.pathname.startsWith('/api/swap')) {
    socket.destroy();
    return;
  }
  const proxy = http.request({
    hostname: '127.0.0.1',
    port: 8787,
    path: url.pathname + url.search,
    method: 'GET',
    headers: req.headers
  });
  proxy.on('upgrade', (pres, psocket, phead) => {
    socket.write('HTTP/1.1 101 Switching Protocols\r\n' +
      Object.entries(pres.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') +
      '\r\n\r\n');
    if (phead && phead.length) socket.write(phead);
    psocket.pipe(socket);
    socket.pipe(psocket);
  });
  proxy.on('response', (pres) => {
    const chunks = [];
    pres.on('data', (chunk) => chunks.push(chunk));
    pres.on('end', () => {
      const body = Buffer.concat(chunks);
      socket.write('HTTP/1.1 ' + pres.statusCode + ' ' + (pres.statusMessage || '') + '\r\n' +
        Object.entries(pres.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') +
        '\r\n\r\n');
      socket.end(body);
    });
  });
  proxy.on('error', () => socket.destroy());
  proxy.end();
});

server.listen(port, '127.0.0.1', () => {
  console.log(`swap beta http://127.0.0.1:${port}/swap-shop/barter/`);
});
