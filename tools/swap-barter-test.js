#!/usr/bin/env node
'use strict';
const shipping = require('../assets/swap-shop/barter/shipping.js');
const escrow = require('../assets/swap-shop/barter/escrow.js');
const fs = require('fs');
const path = require('path');

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error('FAIL', msg);
  } else {
    console.log('ok', msg);
  }
}

const q = shipping.previewRates({
  fromZip: '33101',
  toZip: '10001',
  declaredValue: 125,
  insure: true,
  parcel: { weightLb: 0.5, lengthIn: 8, widthIn: 6, heightIn: 2 }
});
assert(q.options.length >= 6, 'preview returns carrier options');
assert(q.options.some(o => o.carrier === 'USPS'), 'USPS present');
assert(q.options.some(o => o.carrier === 'UPS'), 'UPS present');
assert(q.options.some(o => o.carrier === 'FedEx'), 'FedEx present');
assert(q.source === 'preview', 'preview source');

const local = shipping.previewRates({
  fromZip: '33101',
  toZip: '33109',
  declaredValue: 40,
  parcel: { weightLb: 1, lengthIn: 6, widthIn: 4, heightIn: 2 }
});
assert(local.options.some(o => o.id === 'local-pickup'), 'nearby ZIPs offer local pickup');

const heavy = shipping.previewRates({
  fromZip: '33101',
  toZip: '94107',
  declaredValue: 750,
  parcel: { weightLb: 80, lengthIn: 50, widthIn: 40, heightIn: 30, oversized: true }
});
assert(heavy.options.some(o => o.id === 'freight-pallet'), 'oversized offers freight');
assert(shipping.signatureCost(750) === 3.75, 'signature on $500+');

assert(escrow.escrowComFeePerLeg(100) === 50, '$100 uses $50 minimum');
assert(escrow.escrowComFeePerLeg(500) === 50, '$500 uses $50 minimum');
assert(escrow.escrowComFeePerLeg(2000) === 52, '$2000 is 2.6%');
const fees = escrow.quoteFees(750, 'ach');
assert(fees.feeBothLegs === 100, 'Tier 2 $750 paired fees are $50+$50');
assert(fees.siteCommission === 0, 'site commission is 0');

let hold = escrow.createSandboxHold({ agreedValue: 750 });
hold = escrow.fundLeg(hold, 'A');
assert(hold.status === 'partially_funded', 'one funded leg is partial');
hold = escrow.fundLeg(hold, 'B');
assert(hold.status === 'funded', 'both funded');
hold = escrow.releaseOnComplete(hold);
assert(hold.status === 'released', 'release on complete');

const agreement = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/agreement.txt'), 'utf8');
assert(agreement.includes('3A. UPFRONT DISCLOSURE'), 'agreement has 3A');
assert(agreement.includes('3B. EXPECTATION CAP'), 'agreement has 3B');
assert(agreement.includes('3C. VERIFIED MEMBERS'), 'agreement has 3C');
assert(agreement.includes('PENDING') === false, 'banner is in the UI, draft text stays swappable');

const landing = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/index.html'), 'utf8');
assert(landing.includes('/assets/trd/onair.js'), 'landing includes ON AIR');
assert(landing.includes('live.json') === false, 'ON AIR script reads live.json itself');

if (failed) {
  console.error(failed + ' failed');
  process.exit(1);
}
console.log('all passed');
