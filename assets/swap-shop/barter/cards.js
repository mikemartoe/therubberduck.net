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
  function fulfillmentLabel(v) {
    if (v === 'local') return 'Pickup';
    if (v === 'ship') return 'Shipping';
    if (v === 'either') return 'Pickup or shipping';
    return v || '';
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
  function artSvg(kind) {
    var chrome = '#D8DCE3';
    var shine = '#F5F6F8';
    var steel = '#8E929E';
    var ruby = '#E50914';
    var icons = {
      books:
        '<rect x="22" y="30" width="22" height="38" rx="2.5" fill="' + steel + '"/>' +
        '<rect x="26" y="26" width="24" height="40" rx="2.5" fill="' + chrome + '"/>' +
        '<rect x="30" y="22" width="26" height="42" rx="2.5" fill="' + shine + '"/>' +
        '<rect x="48" y="22" width="4" height="18" fill="' + ruby + '"/>' +
        '<rect x="36" y="32" width="14" height="2.2" rx="1" fill="' + steel + '"/>' +
        '<rect x="36" y="38" width="12" height="2.2" rx="1" fill="' + steel + '"/>' +
        '<rect x="58" y="34" width="16" height="28" rx="2" fill="' + chrome + '" stroke="' + shine + '" stroke-width="1.4"/>' +
        '<circle cx="66" cy="46" r="4.5" fill="' + ruby + '"/>',
      tools:
        '<path d="M28 62l22-22 6 6-22 22c-2 2-6 2-8 0s-2-6 2-6z" fill="' + chrome + '"/>' +
        '<path d="M52 28l12 12-5 5-12-12z" fill="' + ruby + '"/>' +
        '<rect x="58" y="22" width="8" height="16" rx="2" transform="rotate(45 62 30)" fill="' + shine + '"/>' +
        '<circle cx="30" cy="66" r="5" fill="none" stroke="' + shine + '" stroke-width="2.4"/>' +
        '<path d="M62 58h16v8H62z" fill="' + steel + '"/>' +
        '<path d="M66 50h8v8h-8z" fill="' + chrome + '"/>',
      tech:
        '<rect x="24" y="28" width="48" height="32" rx="5" fill="' + chrome + '"/>' +
        '<rect x="28" y="32" width="40" height="24" rx="3" fill="#121318"/>' +
        '<rect x="40" y="62" width="16" height="5" rx="1.5" fill="' + steel + '"/>' +
        '<rect x="34" y="67" width="28" height="3.5" rx="1.5" fill="' + shine + '"/>' +
        '<circle cx="48" cy="44" r="6" fill="none" stroke="' + ruby + '" stroke-width="2.4"/>' +
        '<circle cx="48" cy="44" r="2.2" fill="' + ruby + '"/>',
      garden:
        '<path d="M30 58h28l-3 16H33z" fill="' + chrome + '"/>' +
        '<path d="M34 58c0-10 6-16 14-16s14 6 14 16" fill="none" stroke="' + shine + '" stroke-width="3"/>' +
        '<path d="M48 42c-8-1-14-8-13-16 9 1 14 7 13 16z" fill="' + ruby + '"/>' +
        '<path d="M48 44c8-1 14-8 13-16-9 1-14 7-13 16z" fill="' + chrome + '"/>' +
        '<rect x="46" y="40" width="4" height="18" rx="2" fill="' + steel + '"/>',
      skills:
        '<circle cx="48" cy="30" r="9" fill="' + chrome + '"/>' +
        '<path d="M30 68c2-14 10-20 18-20s16 6 18 20" fill="' + steel + '"/>' +
        '<path d="M28 50c6 2 10 8 12 16" fill="none" stroke="' + shine + '" stroke-width="3.2" stroke-linecap="round"/>' +
        '<path d="M68 50c-6 2-10 8-12 16" fill="none" stroke="' + ruby + '" stroke-width="3.2" stroke-linecap="round"/>' +
        '<rect x="40" y="62" width="16" height="8" rx="2" fill="' + ruby + '"/>'
    };
    return '<svg class="rx-art-svg" viewBox="0 0 96 96" aria-hidden="true">' + (icons[kind] || icons.books) + '</svg>';
  }
  function thumb(l) {
    if (l.photos && l.photos[0]) return '<img src="' + esc(l.photos[0]) + '" alt="">';
    var kind = catClass(l.category);
    return '<span class="rx-art rx-art-' + kind + '" aria-hidden="true">' + artSvg(kind) + '</span>';
  }
  function terms(l) {
    var ship = fulfillmentLabel(l.fulfillment);
    if (l.kind === 'sale' && Number(l.estimatedValue) > 0) return '<p><b>$' + esc(l.estimatedValue) + '</b> · ' + esc(ship) + '</p>';
    var trade = l.acceptsInTrade ? esc(l.acceptsInTrade) : 'Open to a fair trade';
    return '<p class="rx-terms">Would trade for: ' + trade + '</p><p class="rx-muted">' + esc(ship) + '</p>';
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
  root.TrdSwapCards = { esc: esc, kindLabel: kindLabel, fulfillmentLabel: fulfillmentLabel, thumb: thumb, terms: terms, card: card };
})(typeof window !== 'undefined' ? window : globalThis);
