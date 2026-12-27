/* Shared listing card markup for Browse and What do I have. */
(function (root) {
  'use strict';
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function kindLabel(k) {
    return k === 'want' ? 'WANTED' : k === 'sale' ? 'For Sale' : 'For Barter';
  }
  function catClass(category) {
    var map = {
      'Books & Collectibles': 'books',
      'Tools & Hobby': 'tools',
      'Low-Risk Tech & Gear': 'tech',
      'Home & Garden': 'garden',
      'Local Services & Skills': 'skills'
    };
    return map[category] || 'books';
  }
  function thumb(l) {
    if (l.photos && l.photos[0]) return '<img src="' + esc(l.photos[0]) + '" alt="">';
    return '<span class="rx-art rx-art-' + catClass(l.category) + '" aria-hidden="true"></span>';
  }
  function terms(l) {
    if (l.kind === 'sale' && Number(l.estimatedValue) > 0) return '<p><b>$' + esc(l.estimatedValue) + '</b> · ' + esc(l.fulfillment) + '</p>';
    var trade = l.acceptsInTrade ? esc(l.acceptsInTrade) : 'Open to a fair trade';
    return '<p class="rx-terms">Would trade for: ' + trade + '</p><p class="rx-muted">' + esc(l.fulfillment) + '</p>';
  }
  function card(l, data) {
    var rating = root.TrdSwapTrust ? TrdSwapTrust.ratingHtml(TrdSwapTrust.aggFor(data || { members: [] }, l.handle)) : '';
    var cta = l.kind === 'want' ? 'I have this' : 'View listing';
    return '<article class="rx-card' + (l.kind === 'want' ? ' rx-card-want' : '') + '"><div class="rx-thumb">' + thumb(l) + '</div>' +
      '<span class="rx-badge' + (l.kind === 'want' ? ' rx-wanted' : '') + '">' + esc(kindLabel(l.kind)) + '</span>' +
      '<h3>' + esc(l.title) + '</h3>' +
      '<p class="rx-meta"><a href="/swap-shop/barter/member/?handle=' + encodeURIComponent(l.handle) + '">@' + esc(l.handle) + '</a> · ' + esc(l.category) + ' · ' + esc(l.location || 'Location on request') + '</p>' +
      rating +
      '<p class="rx-muted">' + esc(l.summary || '') + '</p>' +
      terms(l) +
      '<a class="rx-btn primary block" href="/swap-shop/barter/listing/?id=' + encodeURIComponent(l.id) + '">' + cta + '</a></article>';
  }
  root.TrdSwapCards = { esc: esc, kindLabel: kindLabel, thumb: thumb, terms: terms, card: card };
})(typeof window !== 'undefined' ? window : globalThis);
