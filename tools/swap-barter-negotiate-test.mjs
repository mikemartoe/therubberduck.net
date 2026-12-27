#!/usr/bin/env node
/* Negotiating Room: access control, live delivery, ciphertext, and offer/accept. */
import { webcrypto } from 'node:crypto';
import http from 'node:http';

const base = process.env.SWAP_BASE || 'http://127.0.0.1:8080';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('FAIL', msg);
  } else {
    console.log('ok', msg);
  }
}

function jar() {
  const cookies = new Map();
  return {
    store(res) {
      const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      for (const c of raw) {
        const [pair] = c.split(';');
        const i = pair.indexOf('=');
        cookies.set(pair.slice(0, i), pair.slice(i + 1));
      }
    },
    header() {
      return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    }
  };
}

async function api(session, path, opts = {}) {
  const headers = { 'content-type': 'application/json', ...(opts.headers || {}) };
  if (session) headers.cookie = session.header();
  const res = await fetch(base + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  if (session) session.store(res);
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : { text: await res.text() };
  data._status = res.status;
  data._ok = res.ok;
  return data;
}

async function join(email, handle, invite) {
  const session = jar();
  const start = await api(session, '/api/swap/auth/start', { method: 'POST', body: { email, handle, invite } });
  assert(start._ok && start.devCode, `${handle} received a local one-time code`);
  const verify = await api(session, '/api/swap/auth/verify', { method: 'POST', body: { email, handle, code: start.devCode } });
  assert(verify._ok && verify.member && verify.member.handle === handle, `${handle} signed in`);
  return session;
}

async function identity() {
  const pair = await webcrypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  return {
    publicJwk: await webcrypto.subtle.exportKey('jwk', pair.publicKey),
    privateJwk: await webcrypto.subtle.exportKey('jwk', pair.privateKey)
  };
}
function b64(buf) { return Buffer.from(buf).toString('base64'); }
async function encrypt(priv, pub, text) {
  const privateKey = await webcrypto.subtle.importKey('jwk', priv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  const publicKey = await webcrypto.subtle.importKey('jwk', pub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const key = await webcrypto.subtle.deriveKey({ name: 'ECDH', public: publicKey }, privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const cipher = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
  return { alg: 'ECDH-P256+AES-GCM', iv: b64(iv), ciphertext: b64(cipher) };
}
async function decrypt(priv, pub, envelope) {
  const privateKey = await webcrypto.subtle.importKey('jwk', priv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  const publicKey = await webcrypto.subtle.importKey('jwk', pub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const key = await webcrypto.subtle.deriveKey({ name: 'ECDH', public: publicKey }, privateKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const iv = Buffer.from(envelope.iv, 'base64');
  const plain = await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, Buffer.from(envelope.ciphertext, 'base64'));
  return new TextDecoder().decode(plain);
}

function connectWs(session, path) {
  return new Promise((resolve, reject) => {
    const url = new URL(base);
    const req = http.request({
      hostname: url.hostname,
      port: url.port,
      path,
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('base64'),
        cookie: session.header(),
        origin: base
      }
    });
    req.on('upgrade', (res, socket) => {
      const pending = [];
      let buf = Buffer.alloc(0);
      socket.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 2) {
          const opcode = buf[0] & 0x0f;
          let len = buf[1] & 0x7f;
          let off = 2;
          if (len === 126) {
            if (buf.length < 4) return;
            len = buf.readUInt16BE(2);
            off = 4;
          } else if (len === 127) {
            if (buf.length < 10) return;
            len = Number(buf.readBigUInt64BE(2));
            off = 10;
          }
          if (buf.length < off + len) return;
          const payload = buf.subarray(off, off + len);
          buf = buf.subarray(off + len);
          if (opcode === 1) pending.push(payload.toString('utf8'));
        }
      });
      resolve({
        socket,
        next(timeoutMs = 4000) {
          return new Promise((resWait, rejWait) => {
            const start = Date.now();
            const tick = () => {
              if (pending.length) return resWait(pending.shift());
              if (Date.now() - start > timeoutMs) return rejWait(new Error('websocket timeout'));
              setTimeout(tick, 25);
            };
            tick();
          });
        },
        close() { try { socket.end(); } catch (err) {} }
      });
    });
    req.on('response', (res) => {
      reject(new Error('websocket upgrade failed: ' + res.statusCode));
    });
    req.on('error', reject);
    req.setTimeout(5000, () => {
      req.destroy();
      reject(new Error('websocket upgrade timeout'));
    });
    req.end();
  });
}

const health = await api(null, '/api/swap/health');
assert(health.ok && health.escrow === false, 'health reports no escrow');

const admin = jar();
const boot = await api(admin, '/api/swap/auth/admin-bootstrap', {
  method: 'POST',
  body: { email: 'therubberduk@gmail.com', secret: 'local-bootstrap-secret', handle: 'owner' }
});
assert(boot._ok && boot.member && boot.member.admin, 'admin bootstrap signs in the owner');

const invite = await api(admin, '/api/swap/admin/invites', { method: 'POST', body: { maxUses: 8, note: 'negotiate' } });
assert(invite._ok && invite.code, 'admin created an invite');

const stamp = Date.now().toString(36);
const aliceHandle = 'nalice' + stamp;
const bobHandle = 'nbob' + stamp;
const caraHandle = 'ncara' + stamp;
const alice = await join(`nalice-${stamp}@example.com`, aliceHandle, invite.code);
const bob = await join(`nbob-${stamp}@example.com`, bobHandle, invite.code);
const cara = await join(`ncara-${stamp}@example.com`, caraHandle, invite.code);

const unpaidOpen = await api(alice, '/api/swap/negotiate/rooms', { method: 'POST', body: { listingId: 'none' } });
assert(unpaidOpen._status === 402, 'unpaid member cannot open a Negotiating Room');

await api(admin, '/api/swap/admin/members', { method: 'POST', body: { handle: aliceHandle, plan: 'complimentary' } });
await api(admin, '/api/swap/admin/members', { method: 'POST', body: { handle: bobHandle, plan: 'complimentary' } });
await api(admin, '/api/swap/admin/members', { method: 'POST', body: { handle: caraHandle, plan: 'complimentary' } });

const sale = await api(alice, '/api/swap/listings', {
  method: 'POST',
  body: {
    kind: 'sale', category: 'Tools & Hobby', title: 'Bench vise',
    summary: 'Solid bench vise for a home shop', conditionOrScope: 'Used, jaws aligned',
    estimatedValue: 45, fulfillment: 'local', tradeModes: ['sale'], ownershipPhoto: false
  }
});
assert(sale._ok && sale.listing, 'alice posted a For Sale listing');

const want = await api(alice, '/api/swap/listings', {
  method: 'POST',
  body: {
    kind: 'want', category: 'Home & Garden', title: 'Wanted: rake',
    summary: 'Need a garden rake', conditionOrScope: 'Any working rake',
    acceptsInTrade: 'Hand tools', fulfillment: 'local', tradeModes: ['barter'], ownershipPhoto: false
  }
});
assert(want._ok && want.listing.kind === 'want', 'alice posted a Wanted listing');

const have = await api(bob, '/api/swap/listings', {
  method: 'POST',
  body: {
    kind: 'have', category: 'Home & Garden', title: 'Garden rake',
    summary: 'Metal garden rake', conditionOrScope: 'Used',
    acceptsInTrade: 'Hand tools', fulfillment: 'local', tradeModes: ['barter'], ownershipPhoto: true
  }
});
assert(have._ok && have.listing.kind === 'have', 'bob posted a For Barter listing');

const opened = await api(bob, '/api/swap/negotiate/rooms', {
  method: 'POST',
  body: { listingId: sale.listing.id }
});
assert(opened._ok && opened.room && opened.created, 'bob opened a Negotiating Room from the For Sale listing');
const roomId = opened.room.id;

const aliceRooms = await api(alice, '/api/swap/negotiate/rooms?listingId=' + sale.listing.id);
assert((aliceRooms.rooms || []).some((r) => r.id === roomId), 'listing owner sees the room');

const caraRead = await api(cara, '/api/swap/negotiate/rooms/' + roomId);
assert(caraRead._status === 403, 'a third member cannot read the room');
const caraJoin = await api(cara, '/api/swap/negotiate/rooms/' + roomId);
assert(caraJoin._status === 403, 'a third member cannot join an existing room');
const caraOwn = await api(cara, '/api/swap/negotiate/rooms', {
  method: 'POST',
  body: { listingId: sale.listing.id, peer: bobHandle }
});
assert(caraOwn._status === 403, 'a third member cannot open a room between the other two parties');
const caraMsg = await api(cara, '/api/swap/negotiate/rooms/' + roomId + '/messages', {
  method: 'POST',
  body: { kind: 'chat', envelope: { iv: 'aaaa', ciphertext: 'bbbb' } }
});
assert(caraMsg._status === 403, 'a third member cannot post into the room');

let caraWsBlocked = false;
try {
  await connectWs(cara, '/api/swap/negotiate/rooms/' + roomId + '/ws');
} catch (err) {
  caraWsBlocked = /403/.test(String(err));
}
assert(caraWsBlocked, 'a third member cannot join the live room socket');

const aliceKeys = await identity();
const bobKeys = await identity();
await api(alice, '/api/swap/keys', { method: 'POST', body: { publicJwk: aliceKeys.publicJwk } });
await api(bob, '/api/swap/keys', { method: 'POST', body: { publicJwk: bobKeys.publicJwk } });

const aliceLive = await connectWs(alice, '/api/swap/negotiate/rooms/' + roomId + '/ws');
const bobInbox = await connectWs(bob, '/api/swap/negotiate/inbox/ws');
const aliceInbox = await connectWs(alice, '/api/swap/negotiate/inbox/ws');

const secret = 'Meet at the side gate, cash or a clamp ' + stamp;
const envelope = await encrypt(bobKeys.privateJwk, aliceKeys.publicJwk, JSON.stringify({ text: secret }));
assert(!JSON.stringify(envelope).includes('side gate'), 'room envelope has no plaintext');
const sent = await api(bob, '/api/swap/negotiate/rooms/' + roomId + '/messages', {
  method: 'POST',
  body: { kind: 'chat', envelope, senderPub: bobKeys.publicJwk }
});
assert(sent._ok && sent.ciphertextOnly, 'server stored room ciphertext only');
assert(!JSON.stringify(sent).includes('side gate'), 'send response has no plaintext');

const liveRaw = await aliceLive.next();
const live = JSON.parse(liveRaw);
assert(live.type === 'message' && live.message && live.message.envelope && live.message.envelope.ciphertext, 'alice received the live room message');
assert(!liveRaw.includes('side gate'), 'live payload has no plaintext');

const noticeRaw = await aliceInbox.next();
const notice = JSON.parse(noticeRaw);
assert(notice.type === 'notice' && notice.notice && notice.notice.roomId === roomId, 'alice inbox noticed the new room message');

const history = await api(alice, '/api/swap/negotiate/rooms/' + roomId);
assert(history._ok && history.ciphertextOnly, 'alice can read room history as ciphertext');
assert(!(history.messages || []).some((m) => JSON.stringify(m).includes('side gate')), 'history stores no plaintext');
const round = await decrypt(aliceKeys.privateJwk, bobKeys.publicJwk, history.messages[0].envelope);
assert(round.includes('side gate'), 'alice decrypts the room message on her device');

const plaintextReject = await api(bob, '/api/swap/negotiate/rooms/' + roomId + '/messages', {
  method: 'POST',
  body: { kind: 'chat', text: 'plaintext should fail', envelope }
});
assert(plaintextReject._status === 400, 'plaintext negotiation content is rejected');

const wantRoom = await api(bob, '/api/swap/negotiate/rooms', { method: 'POST', body: { listingId: want.listing.id } });
assert(wantRoom._ok && wantRoom.room, 'bob opened a Negotiating Room from the Wanted listing');
const haveRoom = await api(alice, '/api/swap/negotiate/rooms', { method: 'POST', body: { listingId: have.listing.id } });
assert(haveRoom._ok && haveRoom.room, 'alice opened a Negotiating Room from the For Barter listing');

const offer = await api(bob, '/api/swap/wants/' + want.listing.id + '/offer', {
  method: 'POST',
  body: { listingId: have.listing.id, note: 'I have a rake.' }
});
assert(offer._ok, 'bob recorded a want offer');
const ownerOpen = await api(alice, '/api/swap/negotiate/rooms', {
  method: 'POST',
  body: { listingId: want.listing.id, peer: bobHandle }
});
assert(ownerOpen._ok && ownerOpen.room, 'listing owner opened a room from the existing offer');

const tradeStart = await api(bob, '/api/swap/trades', { method: 'POST', body: { listingId: sale.listing.id, action: 'offer' } });
assert(tradeStart._ok && tradeStart.trade, 'bob started a trade on the sale listing');
const fromTrade = await api(alice, '/api/swap/negotiate/rooms', {
  method: 'POST',
  body: { tradeId: tradeStart.trade.id }
});
assert(fromTrade._ok && fromTrade.room && fromTrade.room.id === roomId, 'owner opened the same room from the existing trade');

const proposalPlain = JSON.stringify({
  text: 'I can pay $40 or trade a clamp.',
  terms: { give: 'a clamp', receive: 'the bench vise', price: '40' }
});
const proposalEnv = await encrypt(bobKeys.privateJwk, aliceKeys.publicJwk, proposalPlain);
const proposed = await api(bob, '/api/swap/negotiate/rooms/' + roomId + '/messages', {
  method: 'POST',
  body: { kind: 'proposal', envelope: proposalEnv, senderPub: bobKeys.publicJwk }
});
assert(proposed._ok && proposed.room.state === 'proposed', 'bob proposed terms');
assert(!JSON.stringify(proposed).includes('clamp'), 'proposal response has no plaintext terms');

const selfAccept = await api(bob, '/api/swap/negotiate/rooms/' + roomId + '/messages', {
  method: 'POST',
  body: { kind: 'accept', envelope: proposalEnv, senderPub: bobKeys.publicJwk }
});
assert(selfAccept._status === 400, 'the proposer cannot accept their own terms');

const counterPlain = JSON.stringify({
  text: 'Counter: $42, local pickup.',
  terms: { give: 'the bench vise', receive: 'cash', price: '42' }
});
const counterEnv = await encrypt(aliceKeys.privateJwk, bobKeys.publicJwk, counterPlain);
const countered = await api(alice, '/api/swap/negotiate/rooms/' + roomId + '/messages', {
  method: 'POST',
  body: { kind: 'counter', envelope: counterEnv, senderPub: aliceKeys.publicJwk }
});
assert(countered._ok && countered.room.proposalFrom === aliceHandle, 'alice countered');

const acceptEnv = await encrypt(bobKeys.privateJwk, aliceKeys.publicJwk, JSON.stringify({ text: 'Accepted the proposed terms.' }));
const accepted = await api(bob, '/api/swap/negotiate/rooms/' + roomId + '/messages', {
  method: 'POST',
  body: { kind: 'accept', envelope: acceptEnv, senderPub: bobKeys.publicJwk }
});
assert(accepted._ok && accepted.room.state === 'agreed', 'bob accepted the counter');
assert(accepted.trade && accepted.trade.state === 'locked', 'agreement carried into the trade flow as locked');

const notices = await api(alice, '/api/swap/negotiate/notices');
assert((notices.notices || []).some((n) => n.roomId === roomId), 'alice has negotiating notices');

aliceLive.close();
bobInbox.close();
aliceInbox.close();

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('negotiate tests passed');
