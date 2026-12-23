/* Swap Shop Barter adapters. NOT DEPLOYED until the owner reviews the preview.
   Secrets (Wrangler only, never committed):
     SHIPPO_API_KEY, EASYPOST_API_KEY,
     ESCROW_COM_EMAIL, ESCROW_COM_API_KEY,
     PAYKEEPER_API_KEY, SHIPPO_WEBHOOK_SECRET
*/
import { previewRates } from './preview-rates.js';

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
  });

async function readJson(request) {
  const text = await request.text();
  if (!text) return {};
  return JSON.parse(text);
}

async function shippoRates(env, body) {
  const parcel = body.parcel || {};
  const payload = {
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
  };
  const res = await fetch('https://api.goshippo.com/shipments/', {
    method: 'POST',
    headers: {
      Authorization: `ShippoToken ${env.SHIPPO_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('shippo ' + res.status);
  const data = await res.json();
  const rates = Array.isArray(data.rates) ? data.rates : [];
  return {
    source: 'live',
    provider: 'shippo',
    fromZip: body.fromZip,
    toZip: body.toZip,
    quotedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    options: rates.map((r) => ({
      id: r.object_id,
      carrier: r.provider,
      service: r.servicelevel && r.servicelevel.name,
      days: Number(r.estimated_days) || null,
      eta: r.duration_terms || '',
      price: Number(r.amount),
      tracked: true,
      preview: false,
    })),
  };
}

async function easypostRates(env, body) {
  const parcel = body.parcel || {};
  const res = await fetch('https://api.easypost.com/v2/shipments', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + btoa(env.EASYPOST_API_KEY + ':'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      shipment: {
        from_address: { zip: String(body.fromZip || ''), country: 'US' },
        to_address: { zip: String(body.toZip || ''), country: 'US' },
        parcel: {
          length: Number(parcel.lengthIn) || 1,
          width: Number(parcel.widthIn) || 1,
          height: Number(parcel.heightIn) || 1,
          weight: (Number(parcel.weightLb) || 1) * 16,
        },
      },
    }),
  });
  if (!res.ok) throw new Error('easypost ' + res.status);
  const data = await res.json();
  const rates = Array.isArray(data.rates) ? data.rates : [];
  return {
    source: 'live',
    provider: 'easypost',
    fromZip: body.fromZip,
    toZip: body.toZip,
    quotedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
    options: rates.map((r) => ({
      id: r.id,
      carrier: r.carrier,
      service: r.service,
      days: r.delivery_days,
      eta: r.delivery_days ? r.delivery_days + ' days' : '',
      price: Number(r.rate),
      tracked: true,
      preview: false,
    })),
  };
}

function escrowComFeePerLeg(agreedValue, payMethod) {
  const v = Number(agreedValue) || 0;
  let fee = Math.max(50, v * 0.026);
  if (payMethod === 'card' || payMethod === 'paypal') fee += v * 0.0305;
  return Math.round(fee * 100) / 100;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    if (request.method === 'GET' && path === '/api/swap/health') {
      return json({
        ok: true,
        mode: env.SWAP_BARTER_MODE || 'preview',
        shippo: !!env.SHIPPO_API_KEY,
        easypost: !!env.EASYPOST_API_KEY,
        escrowCom: !!(env.ESCROW_COM_EMAIL && env.ESCROW_COM_API_KEY),
        paykeeper: !!env.PAYKEEPER_API_KEY,
      });
    }

    if (request.method === 'POST' && path === '/api/swap/rates') {
      const body = await readJson(request);
      try {
        if (env.SHIPPO_API_KEY) return json(await shippoRates(env, body));
        if (env.EASYPOST_API_KEY) return json(await easypostRates(env, body));
      } catch (err) {
        console.error(JSON.stringify({ msg: 'live rates failed, using preview', err: String(err) }));
      }
      return json(previewRates(body));
    }

    if (request.method === 'POST' && path === '/api/swap/labels') {
      const body = await readJson(request);
      if (!env.SHIPPO_API_KEY && !env.EASYPOST_API_KEY) {
        return json({
          source: 'preview',
          labelId: 'preview-label-' + crypto.randomUUID(),
          tracking: 'PREVIEW' + Math.floor(Math.random() * 1e10),
          party: body.party || '',
          note: 'Sandbox label. Connect SHIPPO_API_KEY or EASYPOST_API_KEY for live labels.',
        });
      }
      return json({ error: 'Live label purchase is wired after owner approval.' }, 501);
    }

    if (request.method === 'POST' && path === '/api/swap/webhooks/tracking') {
      const body = await readJson(request);
      console.log(JSON.stringify({ msg: 'tracking webhook', event: body.event || body.tracking_status || 'unknown' }));
      return json({ received: true, mapped: body.tracking_status || body.event || null });
    }

    if (request.method === 'POST' && path === '/api/swap/escrow/quote') {
      const body = await readJson(request);
      const perLeg = escrowComFeePerLeg(body.agreedValue, body.payMethod || 'ach');
      return json({
        provider: body.provider || 'escrow.com',
        mode: env.ESCROW_COM_API_KEY ? 'live-ready' : 'sandbox',
        feePerLeg: perLeg,
        feeBothLegs: Math.round(perLeg * 200) / 100,
        collateralPerParty: Number(body.agreedValue) || 0,
        paykeeper: 'Quote-only until a PayKeeper demo is booked.',
      });
    }

    if (request.method === 'POST' && path === '/api/swap/escrow/holds') {
      const body = await readJson(request);
      if (env.ESCROW_COM_EMAIL && env.ESCROW_COM_API_KEY) {
        return json({ error: 'Live Escrow.com hold creation waits for owner approval and partner setup.' }, 501);
      }
      return json({
        id: 'sbx-' + crypto.randomUUID(),
        mode: 'sandbox',
        provider: body.provider || 'escrow.com',
        status: 'awaiting_funding',
        agreedValue: Number(body.agreedValue) || 0,
        note: 'Sandbox hold. Site never receives funds.',
      });
    }

    return json({ error: 'not found' }, 404);
  },
};
