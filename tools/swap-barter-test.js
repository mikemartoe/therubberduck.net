#!/usr/bin/env node
'use strict';
const shipping = require('../assets/swap-shop/barter/shipping.js');
const listings = require('../assets/swap-shop/barter/listings.js');
const ratings = require('../assets/swap-shop/barter/ratings.js');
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

const duck = seed.members.find(m => m.handle === 'duckcards');
const duckAgg = ratings.aggregate('duckcards', seed.reviews, duck);
assert(duckAgg.seller.deals === 7 && duckAgg.buyer.deals === 4 && duckAgg.barter.deals === 12, 'seed role deal counts');
assert(duckAgg.overall > 4.5, 'overall score uses seller buyer and barter');
assert(ratings.publicReviews(seed.reviews).every(r => r.status === 'approved'), 'only approved reviews are public');
assert(!ratings.publicReviews(seed.reviews).some(r => r.id === 'rv-pending-1'), 'pending review stays off public scores');

const saleRoles = ratings.dealRoles({ handle: 'booknook', kind: 'sale' }, 'previewduck');
assert(saleRoles.roles.booknook === 'seller' && saleRoles.roles.previewduck === 'buyer', 'sale deal assigns seller and buyer');
const barterRoles = ratings.dealRoles({ handle: 'duckcards', kind: 'have' }, 'previewduck');
assert(barterRoles.roles.duckcards === 'barter' && barterRoles.roles.previewduck === 'barter', 'barter deal assigns barter role');

const openDeal = seed.deals[0];
assert(ratings.pendingFor('previewduck', seed.deals, seed.reviews).length === 1, 'completed deal requires a review');
assert(ratings.goodStanding('previewduck', seed.deals, seed.reviews) === false, 'missing review blocks good standing');
assert(ratings.validateReview({ dealId: 'd', from: 'a', to: 'b', role: 'barter', stars: 5, text: '' }).length > 0, 'written review is mandatory');
assert(ratings.validateReview({ dealId: 'd', from: 'a', to: 'b', role: 'seller', stars: 0, text: 'Clear and fair deal.' }).length > 0, 'star rating is mandatory');

const both = [
  { dealId: openDeal.id, from: 'duckcards', to: 'previewduck', role: 'barter', stars: 5, text: 'Fair swap.', status: 'pending' },
  { dealId: openDeal.id, from: 'previewduck', to: 'duckcards', role: 'barter', stars: 4, text: 'Item matched photos.', status: 'pending' }
];
assert(ratings.bothReviewed(openDeal, both), 'both participants reviewed');
assert(ratings.closeDealIfReady(Object.assign({}, openDeal), both).state === 'closed', 'deal closes only after both reviews');
assert(ratings.goodStanding('previewduck', seed.deals, both) === true, 'submitted review restores good standing');

const held = { id: 'rv-x', status: 'pending', adminNote: '' };
assert(ratings.moderate(held, 'hold', '').ok === false, 'hold requires a moderation reason');
assert(ratings.moderate(held, 'approve', 'ok').ok && held.status === 'approved', 'admin can approve');
assert(ratings.moderate(held, 'hold', 'Possible retaliation').ok && held.status === 'flagged', 'admin can hold');
assert(ratings.moderate(held, 'reject', 'Unverified').ok && held.status === 'rejected', 'admin can reject');

const adminHtml = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/admin/index.html'), 'utf8');
assert(adminHtml.includes('Admin Review Moderation Queue'), 'admin queue page exists');
assert(adminHtml.includes('noindex, nofollow'), 'admin page is noindex, nofollow');
const accountJs = fs.readFileSync(path.join(__dirname, '../assets/swap-shop/barter/account.js'), 'utf8');
assert(accountJs.includes('$5/month'), 'monthly price is $5');
assert(accountJs.includes('$49/year'), 'annual price is $49');
assert(accountJs.includes('18%'), 'annual pass notes the savings');
assert(accountJs.includes('$100+'), 'founding pass stays $100+');
assert(accountJs.includes('mjmartoe%40gmail.com') || accountJs.includes('mjmartoe@gmail.com'), 'checkout uses PayPal Personal');
assert(accountJs.includes('amount=') || accountJs.includes("'5.00'") && accountJs.includes("'49.00'") && accountJs.includes("'100.00'"), 'PayPal amounts are wired');
assert(!/cash\.app|zelle|paypal business/i.test(accountJs.replace('No Cash App, Zelle, or PayPal Business', '')), 'no alternate checkout rails');

const landing = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/index.html'), 'utf8');
assert(landing.includes('/assets/trd/onair.js'), 'landing includes ON AIR');
assert(landing.includes('content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"'), 'barter landing is index, follow');
assert(landing.includes('Rubber Duck Swap Shop &amp; Exchange'), 'app renamed');
assert(landing.includes('TRADE NOT COMMERCE'), 'tagline present');
assert(landing.includes('rx-tagline'), 'header tagline is prominent');
const exchangeJs = fs.readFileSync(path.join(__dirname, '../assets/swap-shop/barter/exchange.js'), 'utf8');
assert(exchangeJs.includes('For Barter'), 'barter tab present');
assert(landing.includes('Wanted') || exchangeJs.includes('Wanted'), 'wanted tab present');
assert(!/#E4C98A|#D0AF6C|k-gold|--gold/.test(landing), 'landing has no gold tokens');
assert(!landing.includes('gc.zgo.at'), 'no goatcounter on beta landing');
assert(!landing.includes('sandbox escrow'), 'no escrow checkout on landing');
assert(!/Tier 2/.test(landing), 'no Tier 2 escrow flow on landing');
const notice = 'Proprietary concept of The Rubber Duck™';
const barterPages = fs.readdirSync(path.join(__dirname, '../swap-shop/barter'), { recursive: true })
  .filter(name => String(name).endsWith('.html'));
assert(barterPages.length === 14, 'fourteen Exchange beta pages');
for (const name of barterPages) {
  const html = fs.readFileSync(path.join(__dirname, '../swap-shop/barter', name), 'utf8');
  assert(html.includes(notice), name + ' shows the proprietary concept notice');
  assert(!/patent pending/i.test(html), name + ' has no patent claim');
  const publicPages = ['index.html', path.join('wanted', 'index.html')];
  if (publicPages.includes(String(name))) {
    assert(html.includes('content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"'), name + ' is index, follow');
    assert(!html.includes('noindex'), name + ' has no noindex');
  } else {
    assert(html.includes('noindex, nofollow'), name + ' stays noindex, nofollow');
  }
}
assert(!/patent pending/i.test(fs.readFileSync(path.join(__dirname, '../assets/swap-shop/barter/exchange.css'), 'utf8')), 'Exchange CSS has no patent claim');
assert(fs.readFileSync(path.join(__dirname, '../assets/swap-shop/barter/exchange.css'), 'utf8').includes('.rx-legal'), 'Exchange CSS styles the proprietary notice');

const tradeHtml = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/trade/index.html'), 'utf8');
assert(!tradeHtml.includes('escrow.js'), 'trade page does not load escrow adapter');

const listingHtml = fs.readFileSync(path.join(__dirname, '../swap-shop/barter/listing/index.html'), 'utf8');
const listingJs = fs.readFileSync(path.join(__dirname, '../assets/swap-shop/barter/listing.js'), 'utf8');
const negotiateJs = fs.readFileSync(path.join(__dirname, '../assets/swap-shop/barter/negotiate.js'), 'utf8');
const negotiateCss = fs.readFileSync(path.join(__dirname, '../assets/swap-shop/barter/exchange.css'), 'utf8');
assert(listingHtml.includes('negotiate.js'), 'listing page loads the Negotiating Room');
assert(listingHtml.includes('noindex, nofollow'), 'listing page stays noindex, nofollow');
assert(listingJs.includes('Open Negotiating Room'), 'listing can open the Negotiating Room');
assert(negotiateJs.includes('Negotiating Room'), 'Negotiating Room UI is named');
assert(negotiateJs.includes('encryptMessage'), 'Negotiating Room encrypts in the browser');
assert(!/#E4C98A|#D0AF6C|k-gold|--gold/.test(negotiateCss), 'Negotiating Room CSS has no gold tokens');
assert(negotiateCss.includes('--rx-ruby'), 'Negotiating Room keeps the ruby theme');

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
