/* Shared preview estimator for the Worker. Mirrors assets/swap-shop/barter/shipping.js. */
export function money(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function zip3(z) {
  const s = String(z || '').replace(/\D/g, '');
  return s.length >= 3 ? parseInt(s.slice(0, 3), 10) : 0;
}

export function zoneFromZips(fromZip, toZip) {
  const a = zip3(fromZip), b = zip3(toZip);
  if (!a || !b) return 5;
  const d = Math.abs(a - b);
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
  return ((Number(length) || 0) * (Number(width) || 0) * (Number(height) || 0)) / 139;
}

function billableWeight(parcel) {
  const actual = Number(parcel.weightLb) || 0;
  return Math.max(actual, dimWeight(parcel.lengthIn, parcel.widthIn, parcel.heightIn), 0.25);
}

function isOversized(parcel) {
  const l = Number(parcel.lengthIn) || 0, w = Number(parcel.widthIn) || 0, h = Number(parcel.heightIn) || 0;
  const wt = Number(parcel.weightLb) || 0;
  return !!(parcel.oversized) || wt > 70 || l > 48 || w > 30 || h > 30 || (l + 2 * (w + h) > 130);
}

function insuranceCost(declared) {
  const v = Number(declared) || 0;
  if (v <= 0) return 0;
  return money(Math.max(1.5, v * 0.0125));
}

function signatureCost(declared, force) {
  if (force || Number(declared) >= 500) return 3.75;
  return 0;
}

export function previewRates(input) {
  const fromZip = String(input.fromZip || '');
  const toZip = String(input.toZip || '');
  const parcel = input.parcel || {};
  const declared = Number(input.declaredValue) || 0;
  const zone = zoneFromZips(fromZip, toZip);
  const wt = billableWeight(parcel);
  const insure = input.insure !== false;
  const sig = signatureCost(declared, !!input.signature);
  const ins = insure ? insuranceCost(declared) : 0;
  const options = [];

  function add(id, carrier, service, base, days) {
    options.push({
      id, carrier, service, days,
      eta: days + (days === 1 ? ' business day' : ' business days'),
      base: money(base),
      insurance: ins,
      signature: sig,
      price: money(base + ins + sig),
      tracked: true,
      insured: insure,
      signatureRequired: sig > 0,
      preview: true
    });
  }

  if (zip3(fromZip) && zip3(fromZip) === zip3(toZip)) {
    options.push({
      id: 'local-pickup', carrier: 'Local', service: 'Local pickup or in-person exchange',
      days: 0, eta: 'Arrange with the other trader', base: 0, insurance: 0, signature: 0,
      price: 0, tracked: false, insured: false, signatureRequired: false, preview: true
    });
  }
  if (isOversized(parcel)) add('freight-pallet', 'Freight', 'Pallet / oversized freight', 85 + zone * 18 + wt * 0.9, 7 + Math.min(zone, 4));
  add('usps-ground', 'USPS', 'Ground Advantage', 4.85 + zone * 0.72 + wt * 0.95, 2 + Math.min(zone, 5));
  add('usps-priority', 'USPS', 'Priority Mail', 8.4 + zone * 1.05 + wt * 1.35, 1 + Math.min(zone, 3));
  add('ups-ground', 'UPS', 'Ground', 9.15 + zone * 0.88 + wt * 1.12, 1 + Math.min(zone, 5));
  add('ups-2day', 'UPS', '2nd Day Air', 18.5 + zone * 2.1 + wt * 2.4, 2);
  add('fedex-ground', 'FedEx', 'Ground', 9.4 + zone * 0.9 + wt * 1.15, 1 + Math.min(zone, 5));
  add('fedex-home', 'FedEx', 'Home Delivery', 10.1 + zone * 0.95 + wt * 1.18, 1 + Math.min(zone, 5));
  options.sort((a, b) => a.price - b.price);
  const now = Date.now();
  return {
    source: 'preview',
    provider: 'preview-estimator',
    fromZip, toZip, zone,
    billableWeightLb: money(wt),
    dimensionalWeightLb: money(dimWeight(parcel.lengthIn, parcel.widthIn, parcel.heightIn)),
    oversized: isOversized(parcel),
    quotedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 48 * 60 * 60 * 1000).toISOString(),
    options
  };
}
