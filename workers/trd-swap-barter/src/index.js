/* Swap Shop v2 adapters. NOT DEPLOYED until the owner reviews the preview.
   Day-1 trades are peer-to-peer. This Worker does not open, fund, or hold escrow.
   Secrets (Wrangler only): SHIPPO_API_KEY, EASYPOST_API_KEY, TURNSTILE_SECRET_KEY
*/
import { previewRates } from './preview-rates.js';

const ALLOWED_ORIGIN = 'https://therubberduck.net';
const hits = new Map();

function corsHeaders(request) {
  const origin = request.headers.get('Origin') || '';
  const allow = origin === ALLOWED_ORIGIN || origin.startsWith('http://127.0.0.1') || origin.startsWith('http://localhost');
  return {
    'access-control-allow-origin': allow ? origin || ALLOWED_ORIGIN : ALLOWED_ORIGIN,
    'access-control-allow-methods': 'GET,POST,OPTIONS',
    'access-control-allow-headers': 'content-type,x-swap-member,cf-turnstile-response',
    'x-robots-tag': 'noindex, noarchive',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  };
}

const json = (request, obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...corsHeaders(request),
    },
  });

function rateLimit(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const now = Date.now();
  const row = hits.get(ip) || { n: 0, t: now };
  if (now - row.t > 60_000) {
    row.n = 0;
    row.t = now;
  }
  row.n += 1;
  hits.set(ip, row);
  return row.n <= 60;
}

async function readJson(request) {
  const text = await request.text();
  if (!text) return {};
  return JSON.parse(text);
}

function memberOf(request) {
  return (request.headers.get('x-swap-member') || '').replace(/^@+/, '').trim();
}

function publicListing(listing, member) {
  const out = {
    id: listing.id,
    kind: listing.kind,
    category: listing.category,
    title: listing.title,
    handle: listing.handle,
    estimatedValue: listing.estimatedValue,
    fulfillment: listing.fulfillment,
    tradeModes: listing.tradeModes || [],
  };
  if (member) {
    out.summary = listing.summary;
    out.conditionOrScope = listing.conditionOrScope;
    out.acceptsInTrade = listing.acceptsInTrade;
  } else {
    out.gated = true;
  }
  return out;
}

const memory = { messages: [] };

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }
    if (!rateLimit(request)) return json(request, { error: 'rate limited' }, 429);

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET' && path === '/api/swap/health') {
      return json(request, {
        ok: true,
        mode: env.SWAP_BARTER_MODE || 'preview',
        shippo: !!env.SHIPPO_API_KEY,
        easypost: !!env.EASYPOST_API_KEY,
        turnstile: !!env.TURNSTILE_SECRET_KEY,
        escrow: false,
      });
    }

    if (request.method === 'POST' && path === '/api/swap/rates') {
      const body = await readJson(request);
      try {
        if (env.SHIPPO_API_KEY) {
          const parcel = body.parcel || {};
          const res = await fetch('https://api.goshippo.com/shipments/', {
            method: 'POST',
            headers: {
              Authorization: `ShippoToken ${env.SHIPPO_API_KEY}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              address_from: { zip: String(body.fromZip || ''), country: 'US' },
              address_to: { zip: String(body.toZip || ''), country: 'US' },
              parcels: [{
                length: String(parcel.lengthIn || 1),
                width: String(parcel.widthIn || 1),
                height: String(parcel.heightIn || 1),
                distance_unit: 'in',
                weight: String(parcel.weightLb || 1),
                mass_unit: 'lb',
              }],
              async: false,
            }),
          });
          if (res.ok) {
            const data = await res.json();
            return json(request, { source: 'live', provider: 'shippo', options: data.rates || [] });
          }
        }
      } catch (err) {
        console.error(JSON.stringify({ msg: 'live rates failed, using preview', err: String(err) }));
      }
      return json(request, previewRates(body));
    }

    if (request.method === 'POST' && path === '/api/swap/webhooks/tracking') {
      const body = await readJson(request);
      console.log(JSON.stringify({ msg: 'tracking webhook', event: body.event || body.tracking_status || 'unknown' }));
      return json(request, { received: true });
    }

    if (request.method === 'GET' && path === '/api/swap/listings') {
      return json(request, { error: 'listings preview uses the static seed; member session required for details' }, 401);
    }

    if (request.method === 'POST' && path === '/api/swap/messages') {
      const member = memberOf(request);
      if (!member) return json(request, { error: 'member session required' }, 401);
      const body = await readJson(request);
      const envelope = body.envelope || {};
      if (!envelope.ciphertext || !envelope.iv) return json(request, { error: 'ciphertext required' }, 400);
      if (body.plaintext || envelope.plaintext) return json(request, { error: 'plaintext rejected' }, 400);
      const stored = {
        id: crypto.randomUUID(),
        from: member,
        to: String(body.to || ''),
        envelope: { alg: envelope.alg, iv: envelope.iv, ciphertext: envelope.ciphertext },
      };
      memory.messages.push(stored);
      return json(request, { stored: true, id: stored.id, ciphertextOnly: true });
    }

    if (path.startsWith('/api/swap/escrow')) {
      return json(request, { error: 'Swap Shop does not operate escrow. Optional protection is arranged outside therubberduck.net.' }, 410);
    }

    return json(request, { error: 'not found' }, 404);
  },
};
