#!/usr/bin/env node
'use strict';
const shipping = require('../assets/swap-shop/barter/shipping.js');
const listings = require('../assets/swap-shop/barter/listings.js');
const e2ee = require('../assets/swap-shop/barter/e2ee.js');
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

assert(listings.reputationTier(0) === 'New', '0 trades is New');
assert(listings.reputationTier(5) === 'Established', '5 trades is Established');
assert(listings.reputationTier(15) === 'Experienced', '15 trades is Experienced');
assert(listings.reputationTier(50) === 'Community Veteran', '50 trades is Community Veteran');

const seed = JSON.parse(fs.readFileSync(path.join(__dirname, '../swap-shop/barter/data/listings.json'), 'utf8'));
assert(seed.listings.some(l => l.kind === 'have'), 'seed has HAVE listings');
assert(seed.listings.some(l => l.kind === 'sale'), 'seed has SALE listings');
assert(seed.listings.some(l => l.kind === 'want'), 'seed has WANT reverse listings');
assert(listings.CATEGORIES.length === 5, 'five launch categories');

const want = seed.listings.find(l => l.id === 'want-cards');
const matches = listings.matchWantToHave(want, seed.listings);
assert(matches.length > 0, 'WANT listing matches HAVE listings');
assert(matches[0].listing.kind === 'have', 'match is a HAVE listing');

const bulky = listings.normalizeListing({
  kind: 'have', category: 'Home & Garden', title: 'Lawn cart', summary: 'cart',
  conditionOrScope: 'used', handle: 'gardenshare', bulky: true, ownershipPhoto: true
});
assert(bulky.fulfillment === 'local', 'bulky items default to local pickup');

const pii = listings.normalizeListing({
  kind: 'want', category: 'Tools & Hobby', title: 'Need a drill',
  summary: 'email me at person@example.com', handle: 'toolbench'
});
assert(listings.validateListing(pii).some(e => /email/.test(e)), 'PII in listing text is rejected');

const pubAnon = listings.publicListing(seed.listings[0], { member: false });
const pubMember = listings.publicListing(seed.listings[0], { member: true });
assert(!pubAnon.email && !pubAnon.phone && !pubAnon.address, 'public listing has no PII fields');
assert(pubAnon.handle && !pubAnon.summary, 'anonymous listing is gated');
assert(!!pubMember.summary, 'member listing includes details');
assert(!JSON.stringify(pubMember).includes('@gmail.com'), 'member listing response has no email');

assert(listings.nextLifecycle('listed', 'offer') === 'offer', 'lifecycle offer');
assert(listings.nextLifecycle('negotiation', 'accept') === 'locked', 'lifecycle lock');
assert(listings.nextLifecycle('delivered', 'confirm') === 'completed', 'lifecycle complete');

const landing = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/index.html'), 'utf8');
assert(landing.includes('/assets/trd/onair.js'), 'landing includes ON AIR');
assert(landing.includes('Rubber Duck Swap Shop &amp; Exchange'), 'app renamed');
assert(landing.includes('TRADE NOT COMMERCE'), 'tagline present');
const exchangeJs = fs.readFileSync(path.join(__dirname, '../assets/swap-shop/barter/exchange.js'), 'utf8');
assert(exchangeJs.includes('For Barter'), 'barter tab present');
assert(landing.includes('Wanted') || exchangeJs.includes('Wanted'), 'wanted tab present');
assert(!/#E4C98A|#D0AF6C|k-gold|--gold/.test(landing), 'landing has no gold tokens');
assert(!landing.includes('gc.zgo.at'), 'no goatcounter on beta landing');
assert(!landing.includes('sandbox escrow'), 'no escrow checkout on landing');
assert(!/Tier 2/.test(landing), 'no Tier 2 escrow flow on landing');

const tradeHtml = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/trade/index.html'), 'utf8');
assert(!tradeHtml.includes('escrow.js'), 'trade page does not load escrow adapter');

const rules = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/rules/index.html'), 'utf8');
assert(rules.includes('entirely outside therubberduck.net'), 'rules frame outside escrow only');
assert(rules.includes('Escrow.com or Veriswap'), 'rules name optional external services');

const agreement = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/agreement.txt'), 'utf8');
assert(agreement.includes('PEER-TO-PEER'), 'agreement is peer-to-peer');
assert(agreement.includes('outside therubberduck.net'), 'agreement keeps escrow off-site');

(async () => {
  const alice = await e2ee.generateIdentity();
  const bob = await e2ee.generateIdentity();
  const envelope = await e2ee.encryptMessage(alice.privateJwk, bob.publicJwk, 'Meet at the library, 12 Oak is private');
  assert(e2ee.serverSeesCiphertextOnly(envelope), 'envelope is ciphertext only');
  assert(!JSON.stringify(envelope).includes('library'), 'ciphertext does not contain plaintext');
  const round = await e2ee.decryptMessage(bob.privateJwk, alice.publicJwk, envelope);
  assert(round === 'Meet at the library, 12 Oak is private', 'E2EE round-trip decrypts');

  if (failed) {
    console.error(failed + ' failed');
    process.exit(1);
  }
  console.log('all passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
