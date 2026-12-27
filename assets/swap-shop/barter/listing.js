/* Listing detail, demand-supply matching, P2P lifecycle, and mandatory reviews. */
(function () {
  'use strict';
  var root = document.getElementById('bb-listing') || document.getElementById('rx-listing');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var id = params.get('id');

  function esc(s) { return TrdSwapTrust.esc(s); }

  function kindLabel(k) {
    return k === 'want' ? 'WANTED' : k === 'sale' ? 'For Sale' : 'For Barter';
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
    return TrdSwapApi.get('/api/swap/listings/' + encodeURIComponent(id)).then(function (detail) {
      return TrdSwapApi.get('/api/swap/negotiate/rooms?listingId=' + encodeURIComponent(id)).then(function (roomData) {
        detail.rooms = roomData.rooms || [];
        return detail;
      }).catch(function () { detail.rooms = []; return detail; });
    }).then(function (detail) {
      var listing = detail.listing;
      var member = TrdSwapSession.get();
      if (!listing) {
        root.innerHTML = '<p>Listing not found.</p>';
        return;
      }
      if (!member) {
        root.innerHTML = '<p class="rx-note">Sign in to view listing details. <a href="/swap-shop/barter/signin/">Member sign-in</a></p>';
        return;
      }
      var deals = TrdSwapStore.loadDeals();
      var deal = deals.filter(function (d) { return d.listingId === listing.id; })[0];
      var trades = TrdSwapStore.loadTrades();
      var trade = trades.filter(function (t) { return t.listing_id === listing.id || t.listingId === listing.id; })[0] || {
        listingId: listing.id, state: 'listed'
      };
      var pending = TrdSwapRatings.pendingFor(member.handle, deals, TrdSwapStore.loadReviews());
      var owes = pending.filter(function (d) { return d.listingId === listing.id; })[0];
      var photo = '<div class="rx-thumb rx-thumb-lg">' + TrdSwapCards.thumb(listing) + '</div>';
      var matches = detail.matches || [];
      var matchTitle = listing.kind === 'want' ? 'Members who may have this' : 'Members looking for something like this';
      var wantOffer = listing.kind === 'want' && listing.handle !== member.handle ?
        '<section class="rx-card" id="rx-have-this"><h2>I have this</h2>' +
        '<p>Tell this member what you can offer. You two set the trade.</p>' +
        '<form class="rx-form" id="rx-want-offer"><label>What you can offer<textarea class="rx-field" name="note" maxlength="280" placeholder="I have this and can trade a drill or garden help."></textarea></label>' +
        '<button class="rx-btn primary" type="submit">I have this</button></form>' +
        '<p><a class="rx-btn" href="/swap-shop/barter/post/?kind=have&want=' + encodeURIComponent(listing.id) + '">List it for this request</a></p>' +
        '<p class="rx-note" id="rx-offer-status" hidden></p></section>' : '';
      var ownerRooms = '';
      if (listing.handle === member.handle) {
        var offers = detail.offers || [];
        var tradesHere = trades.filter(function (t) { return t.listingId === listing.id || t.listing_id === listing.id; });
        var peers = [];
        offers.forEach(function (o) { if (o.from_handle && peers.indexOf(o.from_handle) < 0) peers.push(o.from_handle); });
        tradesHere.forEach(function (t) {
          var other = (t.actorHandle || t.actor_handle) === member.handle ? (t.ownerHandle || t.owner_handle) : (t.actorHandle || t.actor_handle);
          if (other && peers.indexOf(other) < 0) peers.push(other);
        });
        if (deal && deal.participants) {
          deal.participants.forEach(function (h) { if (h !== member.handle && peers.indexOf(h) < 0) peers.push(h); });
        }
        (detail.rooms || []).forEach(function (r) {
          var other = r.partyA === member.handle ? r.partyB : r.partyA;
          if (other && peers.indexOf(other) < 0) peers.push(other);
        });
        ownerRooms = '<section class="rx-card"><h2>Negotiating Room</h2>' +
          '<p class="rx-muted">Open a private live room with a member who offered, traded, or already started a negotiation on this listing.</p>' +
          (peers.length ? peers.map(function (h) {
            return '<p><button type="button" class="rx-btn primary" data-nego-peer="' + esc(h) + '">Open with @' + esc(h) + '</button></p>';
          }).join('') : '<p class="rx-muted">When another member offers or opens a room, it will appear here.</p>') +
          '</section>';
      }
      root.innerHTML = (owes || params.get('review') === '1' ? reviewForm(owes || deal || { mode: listing.kind === 'sale' ? 'sale' : 'barter', participants: [listing.handle, member.handle], roles: {} }, member.handle) : '') +
        wantOffer + ownerRooms +
        '<article class="rx-card' + (listing.kind === 'want' ? ' rx-card-want' : '') + '">' + photo +
        '<span class="rx-badge' + (listing.kind === 'want' ? ' rx-wanted' : '') + '">' + esc(kindLabel(listing.kind)) + '</span>' +
        '<h1>' + esc(listing.title) + '</h1>' +
        '<p class="rx-meta"><a href="/swap-shop/barter/member/?handle=' + encodeURIComponent(listing.handle) + '">@' + esc(listing.handle) + '</a></p>' +
        TrdSwapTrust.ratingHtml(TrdSwapTrust.aggFor(data, listing.handle)) +
        '<p>' + esc(listing.summary) + '</p>' +
        (listing.kind === 'want' ? '<p class="rx-note">If you have this, say so. You and this member can agree on the trade yourselves.</p>' : '') +
        (detail.linkedWant ? '<p class="rx-muted">Offered for <a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(detail.linkedWant.id) + '">' + esc(detail.linkedWant.title) + '</a></p>' : '') +
        '<table class="rx-table"><tbody>' +
        '<tr><th>Condition or scope</th><td>' + esc(listing.conditionOrScope) + '</td></tr>' +
        (listing.kind === 'sale' && Number(listing.estimatedValue) > 0 ? '<tr><th>Asking price</th><td>$' + esc(listing.estimatedValue) + '</td></tr>' : '') +
        '<tr><th>Would trade for</th><td>' + esc(listing.acceptsInTrade || 'Open to a fair trade') + '</td></tr>' +
        '<tr><th>Pickup or shipping</th><td>' + esc(TrdSwapCards.fulfillmentLabel(listing.fulfillment)) + '</td></tr>' +
        '</tbody></table>' +
        (listing.handle === member.handle ? '' : '<button type="button" class="rx-btn primary block" id="rx-nego-open">Open Negotiating Room</button>' +
        '<a class="rx-btn block" id="rx-offer" href="/swap-shop/barter/messages/?with=' + encodeURIComponent(listing.handle) + '&listing=' + encodeURIComponent(listing.id) + '">' +
        (listing.kind === 'want' ? 'Message the member who posted this want' : 'Propose a peer-to-peer trade') + '</a>') +
        '</article>' +
        (matches.length ? '<section class="rx-match-block"><h2>' + esc(matchTitle) + '</h2><div class="rx-grid">' + matches.slice(0, 5).map(function (m) {
          return TrdSwapCards.card(m, data);
        }).join('') + '</div></section>' : '') +
        (listing.handle === member.handle ? '' :
        '<section class="rx-card"><h2>Trade lifecycle</h2>' +
        '<p class="rx-muted">listed → offer → negotiation → both accept → shipment or pickup → delivery and two-sided confirmation → mandatory Admin-Monitored Reviews → closed.</p>' +
        '<p>Current state: <b>' + esc((deal && deal.state) || trade.state || 'listed') + '</b></p>' +
        '<div class="rx-toolbar">' +
        '<button type="button" class="rx-btn" data-act="offer">Send offer</button>' +
        '<button type="button" class="rx-btn" data-act="negotiate" id="rx-nego-lifecycle">Negotiate</button>' +
        '<button type="button" class="rx-btn" data-act="accept">Both accept</button>' +
        '<button type="button" class="rx-btn" data-act="ship">Ship or pickup</button>' +
        '<button type="button" class="rx-btn" data-act="deliver">Delivered</button>' +
        '<button type="button" class="rx-btn primary" data-act="confirm">Confirm both sides</button>' +
        '</div>' +
        '<p class="rx-note">Peer-to-peer only. therubberduck.net does not hold items, money, or escrow. Optional high-value protection stays outside this site.</p>' +
        '</section>');

      var offerForm = document.getElementById('rx-want-offer');
      if (offerForm) offerForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        TrdSwapApi.post('/api/swap/wants/' + encodeURIComponent(listing.id) + '/offer', { note: offerForm.note.value }).then(function (res) {
          var st = document.getElementById('rx-offer-status');
          st.hidden = false;
          st.textContent = res._ok ? 'Offer recorded. Message the member to arrange the peer-to-peer trade.' : (res.error || 'Could not record offer');
        });
      });

      var negoOpen = document.getElementById('rx-nego-open');
      if (negoOpen) negoOpen.addEventListener('click', function () {
        TrdNegotiate.open({ listingId: listing.id, peer: listing.handle, tradeId: trade.id && String(trade.id).indexOf('tr-') === 0 ? trade.id : '', dealId: deal && deal.id });
      });
      root.querySelectorAll('[data-nego-peer]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          TrdNegotiate.open({ listingId: listing.id, peer: btn.getAttribute('data-nego-peer') });
        });
      });

      root.querySelectorAll('[data-act]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var act = btn.getAttribute('data-act');
          if (act === 'negotiate') {
            TrdNegotiate.open({ listingId: listing.id, peer: listing.handle, tradeId: trade.id && String(trade.id).indexOf('tr-') === 0 ? trade.id : '', dealId: deal && deal.id });
            TrdSwapApi.post('/api/swap/trades', { listingId: listing.id, action: 'negotiate' }).then(function () {});
            return;
          }
          TrdSwapApi.post('/api/swap/trades', { listingId: listing.id, action: act }).then(function (res) {
            if (!res._ok) { alert(res.error || 'Trade update failed'); return; }
            location.reload();
          });
        });
      });

      var form = document.getElementById('rx-review-form');
      if (form) form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var target = owes || deal;
        if (!target) return;
        TrdSwapApi.post('/api/swap/reviews', {
          dealId: target.id,
          role: form.role.value,
          stars: Number(form.stars.value),
          text: form.text.value.trim()
        }).then(function (res) {
          var status = document.getElementById('rx-review-status');
          if (!res._ok) {
            status.hidden = false;
            status.textContent = res.error || 'Review failed';
            return;
          }
          location.href = '/swap-shop/barter/listing/?id=' + encodeURIComponent(listing.id);
        });
      });
    });
  });
})();
