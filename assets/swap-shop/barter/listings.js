/* Swap Shop v2 listing model: HAVE / SALE / WANT, matching, PII strip, reputation. */
(function (root) {
  'use strict';

  var CATEGORIES = [
    'Books & Collectibles',
    'Tools & Hobby',
    'Low-Risk Tech & Gear',
    'Home & Garden',
    'Local Services & Skills'
  ];
  var KINDS = ['have', 'sale', 'want'];
  var MODES = ['barter', 'bundle', 'giveaway', 'buy'];
  var PII_KEYS = ['email', 'phone', 'realName', 'name', 'street', 'address', 'zip', 'fullName'];

  function reputationTier(completedTrades) {
    var n = Number(completedTrades) || 0;
    if (n >= 50) return 'Community Veteran';
    if (n >= 15) return 'Experienced';
    if (n >= 5) return 'Established';
    return 'New';
  }

  function containsPii(value) {
    var s = String(value || '');
    if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(s)) return true;
    if (/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/.test(s)) return true;
    if (/\b\d{1,5}\s+[A-Za-z0-9.'-]+\s+(st|street|ave|avenue|rd|road|blvd|ln|drive|dr)\b/i.test(s)) return true;
    return false;
  }

  function publicListing(listing, opts) {
    opts = opts || {};
    var member = !!opts.member;
    var out = {
      id: listing.id,
      kind: listing.kind,
      category: listing.category,
      title: listing.title,
      handle: listing.handle,
      reputation: reputationTier(listing.completedTrades),
      estimatedValue: listing.estimatedValue,
      fulfillment: listing.fulfillment,
      tradeModes: listing.tradeModes || [],
      openToOffers: !!listing.openToOffers,
      bulky: !!listing.bulky,
      itemOrService: listing.itemOrService || 'item'
    };
    if (member) {
      out.summary = listing.summary;
      out.conditionOrScope = listing.conditionOrScope;
      out.acceptsInTrade = listing.acceptsInTrade;
      out.ownershipPhoto = listing.kind === 'have' ? !!listing.ownershipPhoto : false;
      out.photos = listing.photos || [];
    } else {
      out.teaser = (listing.summary || '').slice(0, 80);
      out.gated = true;
    }
    PII_KEYS.forEach(function (k) { delete out[k]; });
    Object.keys(out).forEach(function (k) {
      if (typeof out[k] === 'string' && containsPii(out[k])) out[k] = '[redacted]';
    });
    return out;
  }

  function defaultFulfillment(listing) {
    if (listing.bulky) return 'local';
    return listing.fulfillment || 'either';
  }

  function normalizeListing(input) {
    var listing = {
      id: input.id || ('lst-' + Date.now().toString(36)),
      kind: KINDS.indexOf(input.kind) >= 0 ? input.kind : 'have',
      category: CATEGORIES.indexOf(input.category) >= 0 ? input.category : CATEGORIES[0],
      title: String(input.title || '').trim(),
      summary: String(input.summary || '').trim(),
      conditionOrScope: String(input.conditionOrScope || '').trim(),
      estimatedValue: Number(input.estimatedValue) || 0,
      acceptsInTrade: String(input.acceptsInTrade || '').trim(),
      openToOffers: !!input.openToOffers,
      bulky: !!input.bulky,
      fulfillment: input.bulky ? 'local' : (input.fulfillment || 'either'),
      tradeModes: (input.tradeModes && input.tradeModes.length) ? input.tradeModes : ['barter'],
      itemOrService: input.category === 'Local Services & Skills' ? 'service' : (input.itemOrService || 'item'),
      location: String(input.location || '').trim(),
      handle: String(input.handle || '').replace(/^@+/, ''),
      completedTrades: Number(input.completedTrades) || 0,
      ownershipPhoto: !!input.ownershipPhoto,
      photos: input.photos || [],
      createdAt: input.createdAt || new Date().toISOString()
    };
    listing.fulfillment = defaultFulfillment(listing);
    return listing;
  }

  function validateListing(listing) {
    var errors = [];
    if (!listing.title) errors.push('Title is required');
    if (!listing.handle) errors.push('Member handle is required');
    if (containsPii(listing.title) || containsPii(listing.summary) || containsPii(listing.conditionOrScope) || containsPii(listing.acceptsInTrade)) {
      errors.push('Listings cannot include email, phone, or street address');
    }
    if (listing.kind === 'have' && !listing.ownershipPhoto) errors.push('HAVE listings need a timestamped ownership photo');
    return errors;
  }

  function tokens(s) {
    return String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(function (t) { return t.length > 2; });
  }

  function matchWantToHave(want, haves) {
    var wantTokens = tokens(want.title + ' ' + want.summary + ' ' + want.acceptsInTrade);
    return (haves || []).filter(function (h) { return h.kind === 'have' || h.kind === 'sale'; }).map(function (have) {
      var haveTokens = tokens(have.title + ' ' + have.summary + ' ' + have.acceptsInTrade);
      var overlap = wantTokens.filter(function (t) { return haveTokens.indexOf(t) >= 0; });
      var score = overlap.length + (have.category === want.category ? 2 : 0);
      return { listing: have, score: score, overlap: overlap };
    }).filter(function (m) { return m.score > 0; }).sort(function (a, b) { return b.score - a.score; });
  }

  var LIFECYCLE = [
    'listed', 'offer', 'negotiation', 'locked', 'fulfilling', 'delivered', 'completed', 'disputed'
  ];

  function nextLifecycle(state, action) {
    var map = {
      listed: { offer: 'offer' },
      offer: { negotiate: 'negotiation', accept: 'locked' },
      negotiation: { accept: 'locked', offer: 'offer' },
      locked: { ship: 'fulfilling', pickup: 'fulfilling' },
      fulfilling: { deliver: 'delivered', dispute: 'disputed' },
      delivered: { confirm: 'completed', dispute: 'disputed' },
      disputed: { resolve: 'completed' }
    };
    return (map[state] && map[state][action]) || state;
  }

  var api = {
    CATEGORIES: CATEGORIES,
    KINDS: KINDS,
    MODES: MODES,
    LIFECYCLE: LIFECYCLE,
    reputationTier: reputationTier,
    containsPii: containsPii,
    publicListing: publicListing,
    normalizeListing: normalizeListing,
    validateListing: validateListing,
    matchWantToHave: matchWantToHave,
    nextLifecycle: nextLifecycle
  };
  root.TrdSwapListings = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
