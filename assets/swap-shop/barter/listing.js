/* Listing detail, matching, P2P lifecycle, and mandatory Admin-Monitored Reviews. */
(function () {
  'use strict';
  var root = document.getElementById('bb-listing') || document.getElementById('rx-listing');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var id = params.get('id');
  var member = TrdSwapSession.get();

  function esc(s) { return TrdSwapTrust.esc(s); }

  function currentDeal(listing, handle) {
    var deals = TrdSwapStore.loadDeals();
    var deal = deals.filter(function (d) { return d.listingId === listing.id; })[0];
    if (deal) return deal;
    var roles = TrdSwapRatings.dealRoles(listing, handle || 'previewduck');
    return {
      id: 'deal-' + listing.id,
      listingId: listing.id,
      title: listing.title,
      mode: roles.mode,
      state: 'listed',
      participants: roles.participants,
      roles: roles.roles
    };
  }

  function saveDeal(deal) {
    var all = TrdSwapStore.loadDeals().filter(function (d) { return d.id !== deal.id; });
    all.push(deal);
    TrdSwapStore.saveDeals(all);
  }

  function reviewForm(deal, handle) {
    var other = (deal.participants || []).filter(function (h) { return h !== handle; })[0];
    var role = (deal.roles && deal.roles[other]) || 'barter';
    return '<section class="rx-card" id="rx-review-modal"><p class="rx-kicker">Admin-Monitored Reviews</p>' +
      '<h2>Mandatory review</h2>' +
      '<p>This completed ' + esc(deal.mode) + ' deal stays open until both members submit a star rating and a written review. Reviews are admin-monitored before they affect public scores.</p>' +
      '<form class="rx-form" id="rx-review-form">' +
      '<label>Role<select class="rx-select" name="role"><option value="seller"' + (role === 'seller' ? ' selected' : '') + '>Seller</option><option value="buyer"' + (role === 'buyer' ? ' selected' : '') + '>Buyer</option><option value="barter"' + (role === 'barter' ? ' selected' : '') + '>Barter</option></select></label>' +
      '<label>Star rating<select class="rx-select" name="stars"><option value="5">5 stars</option><option value="4">4 stars</option><option value="3">3 stars</option><option value="2">2 stars</option><option value="1">1 star</option></select></label>' +
      '<label>Written review<textarea class="rx-field" name="text" required minlength="8" placeholder="Describe the completed deal"></textarea></label>' +
      '<button class="rx-btn primary" type="submit">Submit Admin-Monitored Review</button>' +
      '<p class="rx-note" id="rx-review-status" hidden></p></form></section>';
  }

  TrdSwapStore.ensureTrustSeed().then(function (data) {
    var listing = data.listings.filter(function (l) { return l.id === id; })[0];
    if (!listing) {
      root.innerHTML = '<p>Listing not found.</p>';
      return;
    }
    if (!member) member = TrdSwapSession.demoLogin('previewduck');
    var matches = listing.kind === 'want' ? TrdSwapListings.matchWantToHave(listing, data.listings) : [];
    var trades = TrdSwapStore.loadTrades();
    var trade = trades.filter(function (t) { return t.listingId === listing.id; })[0] || {
      id: 'tr-' + listing.id, listingId: listing.id, state: 'listed'
    };
    var deal = currentDeal(listing, member.handle);
    var agg = TrdSwapTrust.aggFor(data, listing.handle);
    var pending = TrdSwapRatings.pendingFor(member.handle, TrdSwapStore.loadDeals(), TrdSwapStore.loadReviews());
    var owes = pending.filter(function (d) { return d.listingId === listing.id; })[0];
    var photo = (listing.photos && listing.photos[0]) ? '<div class="rx-thumb"><img src="' + esc(listing.photos[0]) + '" alt=""></div>' : '';
    root.innerHTML = (owes || params.get('review') === '1' ? reviewForm(owes || deal, member.handle) : '') +
      '<article class="rx-card">' + photo +
      '<span class="rx-badge">' + esc(listing.kind === 'want' ? 'Wanted' : listing.kind === 'sale' ? 'For Sale' : 'For Barter') + '</span>' +
      '<h1>' + esc(listing.title) + '</h1>' +
      '<p class="rx-meta"><a href="/swap-shop/barter/member/?handle=' + encodeURIComponent(listing.handle) + '">@' + esc(listing.handle) + '</a> · ' + esc(TrdSwapListings.reputationTier(listing.completedTrades)) + '</p>' +
      TrdSwapTrust.ratingHtml(agg) +
      '<p>' + esc(listing.summary) + '</p>' +
      (listing.kind === 'want' ? '<p class="rx-note">If you post a Wanted listing, add a photo of the item as it appears or appeared new. Someone may have an open-box or extra unopened version to offer.</p>' : '') +
      '<table class="rx-table"><tbody>' +
      '<tr><th>Condition or scope</th><td>' + esc(listing.conditionOrScope) + '</td></tr>' +
      '<tr><th>Estimated value</th><td>$' + esc(listing.estimatedValue) + '</td></tr>' +
      '<tr><th>Accepts in trade</th><td>' + esc(listing.acceptsInTrade) + '</td></tr>' +
      '<tr><th>Ship or pickup</th><td>' + esc(listing.fulfillment) + '</td></tr>' +
      '</tbody></table>' +
      '<a class="rx-btn primary block" id="rx-offer" href="/swap-shop/barter/messages/?with=' + encodeURIComponent(listing.handle) + '&listing=' + encodeURIComponent(listing.id) + '">' +
      (listing.kind === 'want' ? 'I Have This / Start Barter' : 'Propose a peer-to-peer trade') + '</a>' +
      '</article>' +
      (matches.length ? '<section class="rx-card"><h2>Matching barter listings</h2><ul>' + matches.slice(0, 5).map(function (m) {
        return '<li><a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(m.listing.id) + '">' + esc(m.listing.title) + '</a> · @' + esc(m.listing.handle) + '</li>';
      }).join('') + '</ul></section>' : '') +
      '<section class="rx-card"><h2>Trade lifecycle</h2>' +
      '<p class="rx-muted">listed → offer → negotiation → both accept → shipment or pickup → delivery and two-sided confirmation → mandatory Admin-Monitored Reviews → closed.</p>' +
      '<p>Current state: <b>' + esc(deal.state === 'listed' ? trade.state : deal.state) + '</b></p>' +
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

    var offer = document.getElementById('rx-offer');
    if (offer && !TrdSwapRatings.goodStanding(member.handle, TrdSwapStore.loadDeals(), TrdSwapStore.loadReviews())) {
      offer.addEventListener('click', function (ev) {
        ev.preventDefault();
        alert('Submit your mandatory Admin-Monitored Review before starting another deal.');
      });
    }

    root.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!TrdSwapRatings.goodStanding(member.handle, TrdSwapStore.loadDeals(), TrdSwapStore.loadReviews()) && btn.getAttribute('data-act') !== 'confirm') {
          alert('Submit your mandatory Admin-Monitored Review before continuing a new deal.');
          return;
        }
        trade.state = TrdSwapListings.nextLifecycle(trade.state, btn.getAttribute('data-act'));
        var all = TrdSwapStore.loadTrades().filter(function (t) { return t.listingId !== listing.id; });
        all.push(trade);
        TrdSwapStore.saveTrades(all);
        if (trade.state === 'completed') {
          var roles = TrdSwapRatings.dealRoles(listing, member.handle);
          deal.mode = roles.mode;
          deal.participants = roles.participants;
          deal.roles = roles.roles;
          deal.state = 'awaiting_reviews';
          saveDeal(deal);
        }
        location.reload();
      });
    });

    var form = document.getElementById('rx-review-form');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var target = owes || deal;
      var other = (target.participants || []).filter(function (h) { return h !== member.handle; })[0];
      var review = {
        id: 'rv-' + Date.now().toString(36),
        dealId: target.id,
        from: member.handle,
        to: other,
        role: form.role.value,
        stars: Number(form.stars.value),
        text: form.text.value.trim(),
        status: 'pending',
        adminNote: '',
        createdAt: new Date().toISOString()
      };
      var errors = TrdSwapRatings.validateReview(review);
      var status = document.getElementById('rx-review-status');
      if (errors.length) {
        status.hidden = false;
        status.textContent = errors.join('. ');
        return;
      }
      var reviews = TrdSwapStore.loadReviews().filter(function (r) { return !(r.dealId === review.dealId && r.from === review.from); });
      reviews.push(review);
      TrdSwapStore.saveReviews(reviews);
      TrdSwapRatings.closeDealIfReady(target, reviews);
      saveDeal(target);
      location.href = '/swap-shop/barter/listing/?id=' + encodeURIComponent(listing.id);
    });
  });
})();
