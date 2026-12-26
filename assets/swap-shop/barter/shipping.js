/* Swap Shop Barter shipping estimator.
   Preview rates run in the browser when no live Shippo/EasyPost key is set.
   Live quotes go through /api/swap/rates (Worker adapter). */
(function (root) {
  'use strict';

  var QUOTE_HOLD_MS = 48 * 60 * 60 * 1000;

  function money(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function zip3(z) {
    var s = String(z || '').replace(/\D/g, '');
    return s.length >= 3 ? parseInt(s.slice(0, 3), 10) : 0;
  }

  function zoneFromZips(fromZip, toZip) {
    var a = zip3(fromZip), b = zip3(toZip);
    if (!a || !b) return 5;
    var d = Math.abs(a - b);
    if (d === 0) return 1;
    if (d < 20) return 2;
    if (d < 50) return 3;
    if (d < 120) return 4;
    if (d < 250) return 5;
    if (d < 450) return 6;
    if (d < 700) return 7;
    return 8;
  }

  function dimWeight(length, width, height) {
    var l = Number(length) || 0, w = Number(width) || 0, h = Number(height) || 0;
    return (l * w * h) / 139;
  }

  function billableWeight(parcel) {
    var actual = Number(parcel.weightLb) || 0;
    var dim = dimWeight(parcel.lengthIn, parcel.widthIn, parcel.heightIn);
    return Math.max(actual, dim, 0.25);
  }

  function isOversized(parcel) {
    var l = Number(parcel.lengthIn) || 0, w = Number(widthSafe(parcel.widthIn)), h = Number(parcel.heightIn) || 0;
    var wt = Number(parcel.weightLb) || 0;
    return !!(parcel.oversized) || wt > 70 || l > 48 || w > 30 || h > 30 || (l + 2 * (w + h) > 130);
  }

  function widthSafe(v) { return Number(v) || 0; }

  function nearby(fromZip, toZip) {
    return zip3(fromZip) && zip3(fromZip) === zip3(toZip);
  }

  function insuranceCost(declared) {
    var v = Number(declared) || 0;
    if (v <= 0) return 0;
    return money(Math.max(1.5, v * 0.0125));
  }

  function signatureCost(declared, force) {
    if (force || Number(declared) >= 500) return 3.75;
    return 0;
  }

  function previewRates(input) {
    var fromZip = String(input.fromZip || '');
    var toZip = String(input.toZip || '');
    var parcel = input.parcel || {};
    var declared = Number(input.declaredValue) || 0;
    var zone = zoneFromZips(fromZip, toZip);
    var wt = billableWeight(parcel);
    var insure = input.insure !== false;
    var sig = signatureCost(declared, !!input.signature);
    var ins = insure ? insuranceCost(declared) : 0;
    var oversized = isOversized(parcel);
    var options = [];

    function add(id, carrier, service, base, days, extra) {
      var price = money(base + ins + sig + (extra || 0));
      options.push({
        id: id,
        carrier: carrier,
        service: service,
        days: days,
        eta: days + (days === 1 ? ' business day' : ' business days'),
        base: money(base),
        insurance: ins,
        signature: sig,
        price: price,
        tracked: true,
        insured: insure,
        signatureRequired: sig > 0,
        preview: true
      });
    }

    if (nearby(fromZip, toZip)) {
      options.push({
        id: 'local-pickup',
        carrier: 'Local',
        service: 'Local pickup or in-person exchange',
        days: 0,
        eta: 'Arrange with the other trader',
        base: 0,
        insurance: 0,
        signature: 0,
        price: 0,
        tracked: false,
        insured: false,
        signatureRequired: false,
        preview: true
      });
    }

    if (oversized) {
      add('freight-pallet', 'Freight', 'Pallet / oversized freight', 85 + zone * 18 + wt * 0.9, 7 + Math.min(zone, 4), 0);
    }

    add('usps-ground', 'USPS', 'Ground Advantage', 4.85 + zone * 0.72 + wt * 0.95, 2 + Math.min(zone, 5), 0);
    add('usps-priority', 'USPS', 'Priority Mail', 8.4 + zone * 1.05 + wt * 1.35, 1 + Math.min(zone, 3), 0);
    add('ups-ground', 'UPS', 'Ground', 9.15 + zone * 0.88 + wt * 1.12, 1 + Math.min(zone, 5), 0);
    add('ups-2day', 'UPS', '2nd Day Air', 18.5 + zone * 2.1 + wt * 2.4, 2, 0);
    add('fedex-ground', 'FedEx', 'Ground', 9.4 + zone * 0.9 + wt * 1.15, 1 + Math.min(zone, 5), 0);
    add('fedex-home', 'FedEx', 'Home Delivery', 10.1 + zone * 0.95 + wt * 1.18, 1 + Math.min(zone, 5), 0);

    options.sort(function (a, b) { return a.price - b.price; });
    return {
      source: 'preview',
      provider: 'preview-estimator',
      fromZip: fromZip,
      toZip: toZip,
      zone: zone,
      billableWeightLb: money(wt),
      dimensionalWeightLb: money(dimWeight(parcel.lengthIn, parcel.widthIn, parcel.heightIn)),
      oversized: oversized,
      quotedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + QUOTE_HOLD_MS).toISOString(),
      options: options
    };
  }

  function quote(input) {
    var endpoint = (input && input.endpoint) || '/api/swap/rates';
    if (typeof fetch !== 'function') {
      return Promise.resolve(previewRates(input));
    }
    return fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input)
    }).then(function (res) {
      if (!res.ok) throw new Error('rate api ' + res.status);
      return res.json();
    }).then(function (data) {
      if (!data || !data.options || !data.options.length) throw new Error('empty rates');
      return data;
    }).catch(function () {
      return previewRates(input);
    });
  }

  var api = {
    QUOTE_HOLD_MS: QUOTE_HOLD_MS,
    zoneFromZips: zoneFromZips,
    billableWeight: billableWeight,
    dimWeight: dimWeight,
    isOversized: isOversized,
    insuranceCost: insuranceCost,
    signatureCost: signatureCost,
    previewRates: previewRates,
    quote: quote,
    money: money
  };

  root.TrdSwapShipping = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
