import { DurableObject } from 'cloudflare:workers';

function broadcast(ctx, payload) {
  const text = JSON.stringify(payload);
  for (const ws of ctx.getWebSockets()) {
    try { ws.send(text); } catch (err) { /* ignore closed sockets */ }
  }
}

export class NegotiateRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (request.method === 'POST' && url.pathname.endsWith('/publish')) {
      const body = await request.json();
      broadcast(this.ctx, body);
      return Response.json({ ok: true });
    }
    return new Response('not found', { status: 404 });
  }

  async webSocketMessage(ws, message) {
    if (message === 'ping') ws.send('pong');
  }
}

export class MemberInbox extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (request.headers.get('Upgrade') === 'websocket') {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (request.method === 'POST' && url.pathname.endsWith('/notify')) {
      const body = await request.json();
      broadcast(this.ctx, body);
      return Response.json({ ok: true });
    }
    return new Response('not found', { status: 404 });
  }

  async webSocketMessage(ws, message) {
    if (message === 'ping') ws.send('pong');
  }
}
