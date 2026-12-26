/* Local preview store for listings, onboarding counts, trades, and ciphertext messages. */
(function (root) {
  'use strict';
  var LIST_KEY = 'trd.swapBarter.listings.v2';
  var TRADE_KEY = 'trd.swapBarter.lifecycle.v2';
  var MSG_KEY = 'trd.swapBarter.messages.v2';
  var KEYS_KEY = 'trd.swapBarter.e2ee.v2';

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch (e) { return fallback; }
  }
  function write(key, val) { localStorage.setItem(key, JSON.stringify(val)); }

  function seed() {
    return fetch('/swap-shop/barter/data/listings.json', { cache: 'no-store' }).then(function (r) { return r.json(); });
  }

  function loadListings() {
    var saved = read(LIST_KEY, null);
    if (saved && saved.listings) return Promise.resolve(saved);
    return seed().then(function (data) {
      write(LIST_KEY, data);
      return data;
    });
  }

  function saveListings(data) { write(LIST_KEY, data); }

  function addListing(listing) {
    return loadListings().then(function (data) {
      data.listings.unshift(listing);
      saveListings(data);
      return listing;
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

  var api = {
    loadListings: loadListings,
    saveListings: saveListings,
    addListing: addListing,
    countsFor: countsFor,
    loadTrades: function () { return read(TRADE_KEY, []); },
    saveTrades: function (t) { write(TRADE_KEY, t); },
    loadMessages: function () { return read(MSG_KEY, []); },
    saveMessages: function (m) { write(MSG_KEY, m); },
    loadKeys: function () { return read(KEYS_KEY, {}); },
    saveKeys: function (k) { write(KEYS_KEY, k); }
  };
  root.TrdSwapStore = api;
})(typeof window !== 'undefined' ? window : globalThis);
