/* Member profile with Seller, Buyer, and Barter ratings. */
(function () {
  'use strict';
  var root = document.getElementById('rx-member');
  if (!root) return;
  var handle = (new URLSearchParams(location.search).get('handle') || 'duckcards').replace(/^@+/, '');
  TrdSwapStore.ensureTrustSeed().then(function (data) {
    var agg = TrdSwapTrust.aggFor(data, handle);
    var reviews = TrdSwapRatings.publicReviews(TrdSwapStore.loadReviews()).filter(function (r) { return r.to === handle; });
    var listings = data.listings.filter(function (l) { return l.handle === handle; });
    root.innerHTML = '<section class="rx-card"><p class="rx-kicker">Member profile</p><h1>@' + TrdSwapTrust.esc(handle) + '</h1>' +
      TrdSwapTrust.ratingHtml(agg) +
      '<p class="rx-muted">Admin-Monitored Reviews. Only approved reviews count toward these scores.</p></section>' +
      '<section class="rx-card"><h2>Approved reviews</h2>' +
      (reviews.map(function (r) {
        return '<article class="rx-bubble"><b>' + TrdSwapTrust.esc(TrdSwapRatings.roleLabel(r.role)) + ' · ' + TrdSwapTrust.stars(r.stars) + '</b><p>' + TrdSwapTrust.esc(r.text) + '</p><p class="rx-meta">@' + TrdSwapTrust.esc(r.from) + '</p></article>';
      }).join('') || '<p class="rx-muted">No approved written reviews yet. Seed scores still show completed deal counts.</p>') +
      '</section><section class="rx-card"><h2>Listings</h2><ul>' + listings.map(function (l) {
        return '<li><a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(l.id) + '">' + TrdSwapTrust.esc(l.title) + '</a></li>';
      }).join('') + '</ul></section>';
  });
})();
