/* Listing detail, matching, offer start, and P2P trade lifecycle. */
(function () {
  'use strict';
  var root = document.getElementById('bb-listing');
  if (!root) return;
  var id = new URLSearchParams(location.search).get('id');
  var member = TrdSwapSession.get();

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function lifecycleHtml(trade) {
    var steps = TrdSwapListings.LIFECYCLE.filter(function (s) { return s !== 'disputed'; });
    return '<ol class="bb-list">' + steps.map(function (s) {
      return '<li>' + (trade.state === s ? '<b>' + s + '</b>' : s) + '</li>';
    }).join('') + '</ol>' +
      '<p>Current state: <b>' + esc(trade.state) + '</b></p>' +
      '<div class="bb-actions">' +
      '<button type="button" class="ss-btn" data-act="offer">Send offer</button>' +
      '<button type="button" class="ss-btn" data-act="negotiate">Negotiate</button>' +
      '<button type="button" class="ss-btn" data-act="accept">Both accept / lock terms</button>' +
      '<button type="button" class="ss-btn" data-act="ship">Ship or local pickup</button>' +
      '<button type="button" class="ss-btn" data-act="deliver">Mark delivered</button>' +
      '<button type="button" class="ss-btn primary" data-act="confirm">Two-sided confirmation</button>' +
      '<button type="button" class="ss-btn" data-act="dispute">Report / dispute</button>' +
      '</div>';
  }

  TrdSwapStore.loadListings().then(function (data) {
    var listing = data.listings.filter(function (l) { return l.id === id; })[0];
    if (!listing) {
      root.innerHTML = '<p>Listing not found.</p>';
      return;
    }
    if (!member) {
      root.innerHTML = '<section class="bb-card"><h2>' + esc(listing.title) + '</h2>' +
        '<p>@' + esc(listing.handle) + '</p>' +
        '<p class="bb-warn">Full listing details and messaging are for signed-in members.</p>' +
        '<button type="button" class="ss-btn primary" id="bb-demo-login">Continue as preview member</button></section>';
      document.getElementById('bb-demo-login').onclick = function () {
        TrdSwapSession.demoLogin('previewduck');
        location.reload();
      };
      return;
    }
    var matches = listing.kind === 'want' ? TrdSwapListings.matchWantToHave(listing, data.listings) : [];
    var trades = TrdSwapStore.loadTrades();
    var trade = trades.filter(function (t) { return t.listingId === listing.id; })[0] || {
      id: 'tr-' + listing.id, listingId: listing.id, state: 'listed', parties: [member.handle, listing.handle]
    };
    root.innerHTML = '<section class="bb-card">' +
      '<p class="bb-kicker">' + esc(listing.kind.toUpperCase()) + ' · ' + esc(listing.category) + '</p>' +
      '<h2>' + esc(listing.title) + '</h2>' +
      '<p>@' + esc(listing.handle) + ' · ' + esc(TrdSwapListings.reputationTier(listing.completedTrades)) + '</p>' +
      '<p>' + esc(listing.summary) + '</p>' +
      '<table class="bb-cost"><tbody>' +
      '<tr><th>Condition or service scope</th><td>' + esc(listing.conditionOrScope) + '</td></tr>' +
      '<tr><th>Estimated value</th><td>$' + esc(listing.estimatedValue) + '</td></tr>' +
      '<tr><th>Accepts in trade</th><td>' + esc(listing.acceptsInTrade) + '</td></tr>' +
      '<tr><th>Open to other offers</th><td>' + (listing.openToOffers ? 'Yes' : 'No') + '</td></tr>' +
      '<tr><th>Ship or local pickup</th><td>' + esc(listing.fulfillment) + (listing.bulky ? ' (bulky items default to local pickup)' : '') + '</td></tr>' +
      '<tr><th>Trade modes</th><td>' + esc((listing.tradeModes || []).join(', ')) + '</td></tr>' +
      '<tr><th>Ownership photo</th><td>' + (listing.kind === 'have' ? (listing.ownershipPhoto ? 'Timestamped ownership photo on file' : 'Missing') : 'Not required on WANT listings') + '</td></tr>' +
      '</tbody></table>' +
      (listing.kind === 'want' ? '<a class="ss-btn primary" href="/swap-shop/barter/messages/?with=' + encodeURIComponent(listing.handle) + '&listing=' + encodeURIComponent(listing.id) + '">I Have This / Start Barter</a>'
        : '<a class="ss-btn primary" href="/swap-shop/barter/messages/?with=' + encodeURIComponent(listing.handle) + '&listing=' + encodeURIComponent(listing.id) + '">Message @' + esc(listing.handle) + '</a>') +
      '</section>' +
      (matches.length ? '<section class="bb-card"><h3>Matching HAVE listings</h3><ul class="bb-list">' + matches.slice(0, 5).map(function (m) {
        return '<li><a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(m.listing.id) + '">' + esc(m.listing.title) + '</a> · @' + esc(m.listing.handle) + '</li>';
      }).join('') + '</ul></section>' : '') +
      '<section class="bb-card"><h3>Trade lifecycle</h3>' +
      '<p>listed → offer → negotiation → both accept → shipment/pickup → delivery and two-sided confirmation → completed. Reports go to moderation.</p>' +
      lifecycleHtml(trade) +
      '<p class="bb-muted">Peer-to-peer only. therubberduck.net does not hold items or money. Optional high-value protection, if two members want it, is arranged entirely outside this site with a third-party service such as Escrow.com or Veriswap.</p>' +
      '</section>';

    root.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        trade.state = TrdSwapListings.nextLifecycle(trade.state, btn.getAttribute('data-act'));
        var all = TrdSwapStore.loadTrades().filter(function (t) { return t.listingId !== listing.id; });
        all.push(trade);
        TrdSwapStore.saveTrades(all);
        location.reload();
      });
    });
  });
})();
