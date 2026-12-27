/* Pending-review banner and shared rating markup. */
(function () {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function stars(n) {
    var full = Math.round(Number(n) || 0);
    var out = '';
    for (var i = 1; i <= 5; i++) out += i <= full ? '★' : '☆';
    return out;
  }
  function ratingHtml(agg) {
    if (!agg) return '';
    return '<div class="rx-rating"><b>' + esc(agg.overall.toFixed(1)) + '</b> <span class="rx-stars" aria-label="' + esc(agg.overall.toFixed(1)) + ' stars">' + stars(agg.overall) + '</span>' +
      '<span>Seller ' + esc(agg.seller.stars.toFixed(1)) + ' (' + esc(agg.seller.deals) + ')</span>' +
      '<span>Buyer ' + esc(agg.buyer.stars.toFixed(1)) + ' (' + esc(agg.buyer.deals) + ')</span>' +
      '<span>Barter ' + esc(agg.barter.stars.toFixed(1)) + ' (' + esc(agg.barter.deals) + ')</span></div>';
  }
  function memberOf(data, handle) {
    return ((data && data.members) || []).filter(function (m) { return m.handle === handle; })[0] || { handle: handle };
  }
  function aggFor(data, handle) {
    return TrdSwapRatings.aggregate(handle, TrdSwapStore.loadReviews(), memberOf(data, handle));
  }

  function banner() {
    if (!window.TrdSwapSession || !window.TrdSwapStore || !window.TrdSwapRatings) return;
    TrdSwapSession.ready().then(function (member) {
      if (!member) return;
      return TrdSwapStore.ensureTrustSeed().then(function () {
        var pending = TrdSwapRatings.pendingFor(member.handle, TrdSwapStore.loadDeals(), TrdSwapStore.loadReviews());
        if (!pending.length) return;
        var bar = document.createElement('div');
        bar.className = 'rx-review-banner';
        bar.innerHTML = '<b>Mandatory review pending.</b> A completed deal stays open until you submit an Admin-Monitored Review. You are not in good standing until then. ' +
          '<a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(pending[0].listingId) + '&review=1">Write the review</a>';
        var main = document.querySelector('.rx-main');
        if (main) main.insertBefore(bar, main.firstChild);
      });
    });
  }

  window.TrdSwapTrust = { esc: esc, stars: stars, ratingHtml: ratingHtml, aggFor: aggFor, memberOf: memberOf };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner);
  else banner();
})();
