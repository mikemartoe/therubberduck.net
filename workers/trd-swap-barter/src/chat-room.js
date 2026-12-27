import { DurableObject } from 'cloudflare:workers';

export class CommunityRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS chat (
          id TEXT PRIMARY KEY,
          handle TEXT NOT NULL,
          text TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `);
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (request.method === 'GET' && url.pathname.endsWith('/history')) {
      return Response.json({ messages: this.history() });
    }
    if (request.method === 'POST' && url.pathname.endsWith('/publish')) {
      const body = await request.json();
      const row = this.publish(body.handle, body.text);
      return Response.json({ message: row });
    }
    return new Response('not found', { status: 404 });
  }

  history() {
    return this.ctx.storage.sql.exec(
      'SELECT id, handle, text, created_at AS at FROM chat ORDER BY created_at ASC LIMIT 200'
    ).toArray();
  }

  publish(handle, text) {
    const row = {
      id: crypto.randomUUID(),
      handle: String(handle || '').replace(/^@+/, '').slice(0, 32),
      text: String(text || '').trim().slice(0, 280),
      at: new Date().toISOString()
    };
    if (!row.handle || !row.text) throw new Error('invalid chat message');
    this.ctx.storage.sql.exec(
      'INSERT INTO chat (id, handle, text, created_at) VALUES (?, ?, ?, ?)',
      row.id, row.handle, row.text, row.at
    );
    const payload = JSON.stringify({ type: 'chat', message: row });
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(payload); } catch (err) { /* ignore closed sockets */ }
    }
    return row;
  }

  async webSocketMessage(ws, message) {
    if (message === 'ping') {
      ws.send('pong');
    }
  }
}
