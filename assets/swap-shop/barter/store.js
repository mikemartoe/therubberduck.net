/* Shared backend store. Seed JSON stays in the repo for unit tests only. */
(function (root) {
  'use strict';
  var KEYS_KEY = 'trd.swapBarter.e2ee.v3';
  var cache = { listings: null, reviews: null, deals: null, trades: null, messages: null };

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch (e) { return fallback; }
  }
  function write(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

  function loadListings() {
    return TrdSwapApi.get('/api/swap/listings').then(function (data) {
      cache.listings = data.listings || [];
      return { listings: cache.listings, members: data.members || [], mixedFeed: true };
    });
  }

  function addListing(listing) {
    return TrdSwapApi.post('/api/swap/listings', listing).then(function (data) {
      if (!data._ok) throw new Error(data.error || 'listing failed');
      return data;
    });
  }

  function countsFor(handle) {
    return loadListings().then(function (data) {
      var mine = data.listings.filter(function (l) { return l.handle === handle; });
      return {
        have: mine.filter(function (l) { return l.kind === 'have'; }).length,
        want: mine.filter(function (l) { return l.kind === 'want'; }).length,
        sale: mine.filter(function (l) { return l.kind === 'sale'; }).length
      };
    });
  }

  function loadReviews() {
    return cache.reviews || [];
  }
  function loadDeals() {
    return cache.deals || [];
  }
  function loadTrades() {
    return cache.trades || [];
  }

  function refreshTrust() {
    return Promise.all([
      TrdSwapApi.get('/api/swap/reviews'),
      TrdSwapSession.ready().then(function (m) {
        return m ? TrdSwapApi.get('/api/swap/deals') : { deals: [], trades: [] };
      }),
      TrdSwapSession.ready().then(function (m) {
        return m ? TrdSwapApi.get('/api/swap/reviews?mine=1') : { reviews: [] };
      })
    ]).then(function (rows) {
      cache.reviews = (rows[2].reviews && rows[2].reviews.length ? rows[2].reviews : rows[0].reviews) || [];
      cache.deals = rows[1].deals || [];
      cache.trades = rows[1].trades || [];
      return cache;
    });
  }

  var api = {
    loadListings: loadListings,
    saveListings: function () {},
    addListing: addListing,
    countsFor: countsFor,
    loadTrades: loadTrades,
    saveTrades: function () {},
    loadMessages: function () { return cache.messages || []; },
    saveMessages: function (m) { cache.messages = m; },
    loadKeys: function () { return read(KEYS_KEY, {}); },
    saveKeys: function (k) { write(KEYS_KEY, k); },
    loadReviews: loadReviews,
    saveReviews: function () {},
    loadDeals: loadDeals,
    saveDeals: function () {},
    refreshTrust: refreshTrust,
    ensureTrustSeed: function () {
      return TrdSwapSession.ready().then(function () {
        return Promise.all([loadListings(), refreshTrust()]);
      }).then(function (rows) {
        var data = rows[0];
        data.reviews = cache.reviews;
        data.deals = cache.deals;
        return data;
      });
    }
  };
  root.TrdSwapStore = api;
})(typeof window !== 'undefined' ? window : globalThis);
