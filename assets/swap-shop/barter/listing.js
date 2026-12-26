/* Listing detail, matching, offer start, and P2P trade lifecycle. */
(function () {
  'use strict';
  var root = document.getElementById('bb-listing') || document.getElementById('rx-listing');
  if (!root) return;
  var id = new URLSearchParams(location.search).get('id');
  var member = TrdSwapSession.get();

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  TrdSwapStore.loadListings().then(function (data) {
    var listing = data.listings.filter(function (l) { return l.id === id; })[0];
    if (!listing) {
      root.innerHTML = '<p>Listing not found.</p>';
      return;
    }
    var matches = listing.kind === 'want' ? TrdSwapListings.matchWantToHave(listing, data.listings) : [];
    var trades = TrdSwapStore.loadTrades();
    var trade = trades.filter(function (t) { return t.listingId === listing.id; })[0] || {
      id: 'tr-' + listing.id, listingId: listing.id, state: 'listed'
    };
    var photo = (listing.photos && listing.photos[0]) ? '<div class="rx-thumb"><img src="' + esc(listing.photos[0]) + '" alt=""></div>' : '';
    root.innerHTML = '<article class="rx-card">' + photo +
      '<span class="rx-badge">' + esc(listing.kind === 'want' ? 'Wanted' : listing.kind === 'sale' ? 'For Sale' : 'For Barter') + '</span>' +
      '<h1>' + esc(listing.title) + '</h1>' +
      '<p class="rx-meta">@' + esc(listing.handle) + ' · ' + esc(TrdSwapListings.reputationTier(listing.completedTrades)) + '</p>' +
      '<p>' + esc(listing.summary) + '</p>' +
      (listing.kind === 'want' ? '<p class="rx-note">If you post a Wanted listing, add a photo of the item as it appears or appeared new. Someone may have an open-box or extra unopened version to offer.</p>' : '') +
      '<table class="rx-table"><tbody>' +
      '<tr><th>Condition or scope</th><td>' + esc(listing.conditionOrScope) + '</td></tr>' +
      '<tr><th>Estimated value</th><td>$' + esc(listing.estimatedValue) + '</td></tr>' +
      '<tr><th>Accepts in trade</th><td>' + esc(listing.acceptsInTrade) + '</td></tr>' +
      '<tr><th>Ship or pickup</th><td>' + esc(listing.fulfillment) + '</td></tr>' +
      '</tbody></table>' +
      '<a class="rx-btn primary block" href="/swap-shop/barter/messages/?with=' + encodeURIComponent(listing.handle) + '&listing=' + encodeURIComponent(listing.id) + '">' +
      (listing.kind === 'want' ? 'I Have This / Start Barter' : 'Propose a peer-to-peer trade') + '</a>' +
      '</article>' +
      (matches.length ? '<section class="rx-card"><h2>Matching barter listings</h2><ul>' + matches.slice(0, 5).map(function (m) {
        return '<li><a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(m.listing.id) + '">' + esc(m.listing.title) + '</a> · @' + esc(m.listing.handle) + '</li>';
      }).join('') + '</ul></section>' : '') +
      '<section class="rx-card"><h2>Trade lifecycle</h2>' +
      '<p class="rx-muted">listed → offer → negotiation → both accept → shipment or pickup → delivery and two-sided confirmation → completed.</p>' +
      '<p>Current state: <b>' + esc(trade.state) + '</b></p>' +
      '<div class="rx-toolbar">' +
      '<button type="button" class="rx-btn" data-act="offer">Send offer</button>' +
      '<button type="button" class="rx-btn" data-act="negotiate">Negotiate</button>' +
      '<button type="button" class="rx-btn" data-act="accept">Both accept</button>' +
      '<button type="button" class="rx-btn" data-act="ship">Ship or pickup</button>' +
      '<button type="button" class="rx-btn" data-act="deliver">Delivered</button>' +
      '<button type="button" class="rx-btn primary" data-act="confirm">Confirm both sides</button>' +
      '</div>' +
      '<p class="rx-note">Peer-to-peer only. therubberduck.net does not hold items, money, or escrow. Optional high-value protection stays outside this site.</p>' +
      '</section>';

    root.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!member) { TrdSwapSession.demoLogin('previewduck'); }
        trade.state = TrdSwapListings.nextLifecycle(trade.state, btn.getAttribute('data-act'));
        var all = TrdSwapStore.loadTrades().filter(function (t) { return t.listingId !== listing.id; });
        all.push(trade);
        TrdSwapStore.saveTrades(all);
        location.reload();
      });
    });
  });
})();
