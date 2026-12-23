/* Loads the swap-ready Mutual Barter Agreement text file. */
(function (root) {
  'use strict';
  var SRC = '/swap-shop/barter/agreement.txt';
  function load() {
    return fetch(SRC, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('agreement missing');
      return r.text();
    });
  }
  root.TrdSwapAgreement = { src: SRC, load: load };
})(typeof window !== 'undefined' ? window : globalThis);
