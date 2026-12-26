/* Browse, Wanted, view toggle, sort, and listing sheet. */
(function () {
  'use strict';
  var root = document.getElementById('rx-browse');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var state = {
    tab: params.get('tab') || (document.body.getAttribute('data-tab') || 'have'),
    category: 'all',
    q: '',
    sort: 'newest',
    view: localStorage.getItem('rx.view') || 'grid',
    data: null
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function kindLabel(k) {
    return k === 'want' ? 'Wanted' : k === 'sale' ? 'For Sale' : 'For Barter';
  }
  function filtered() {
    var rows = ((state.data && state.data.listings) || []).filter(function (l) {
      if (state.tab !== 'all' && l.kind !== state.tab) return false;
      if (state.category !== 'all' && l.category !== state.category) return false;
      if (state.q) {
        var hay = (l.title + ' ' + (l.summary || '') + ' ' + l.category + ' ' + l.handle + ' ' + (l.location || '')).toLowerCase();
        if (hay.indexOf(state.q) < 0) return false;
      }
      return true;
    });
    rows.sort(function (a, b) {
      if (state.sort === 'value') return (b.estimatedValue || 0) - (a.estimatedValue || 0);
      if (state.sort === 'type') return String(a.kind).localeCompare(b.kind);
      if (state.sort === 'category') return String(a.category).localeCompare(b.category);
      if (state.sort === 'location') return String(a.location || '').localeCompare(b.location || '');
      if (state.sort === 'title') return String(a.title).localeCompare(b.title);
      return String(b.createdAt || b.id).localeCompare(String(a.createdAt || a.id));
    });
    return rows;
  }
  function thumb(l) {
    return (l.photos && l.photos[0])
      ? '<img src="' + esc(l.photos[0]) + '" alt="">'
      : '<span class="rx-ph">' + esc(l.itemOrService === 'service' ? 'Skill' : 'Item') + '</span>';
  }
  function rating(l) {
    return TrdSwapTrust.ratingHtml(TrdSwapTrust.aggFor(state.data, l.handle));
  }
  function card(l) {
    return '<article class="rx-card"><div class="rx-thumb">' + thumb(l) + '</div>' +
      '<span class="rx-badge">' + esc(kindLabel(l.kind)) + '</span>' +
      '<h3>' + esc(l.title) + '</h3>' +
      '<p class="rx-meta"><a href="/swap-shop/barter/member/?handle=' + encodeURIComponent(l.handle) + '">@' + esc(l.handle) + '</a> · ' + esc(l.category) + ' · ' + esc(l.location || 'Location on request') + '</p>' +
      rating(l) +
      '<p class="rx-muted">' + esc(l.summary || '') + '</p>' +
      '<p><b>$' + esc(l.estimatedValue) + '</b> · ' + esc(l.fulfillment) + '</p>' +
      '<a class="rx-btn primary block" href="/swap-shop/barter/listing/?id=' + encodeURIComponent(l.id) + '">' +
      (l.kind === 'want' ? 'I Have This / Start Barter' : 'View listing') + '</a></article>';
  }
  function row(l) {
    return '<tr><td>' + thumb(l) + '</td><td><a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(l.id) + '">' + esc(l.title) + '</a></td>' +
      '<td>' + esc(kindLabel(l.kind)) + '</td><td>' + esc(l.category) + '</td><td>$' + esc(l.estimatedValue) + '</td>' +
      '<td>' + esc(l.location || '—') + '</td><td><a href="/swap-shop/barter/member/?handle=' + encodeURIComponent(l.handle) + '">@' + esc(l.handle) + '</a>' + rating(l) + '</td></tr>';
  }
  function render() {
    document.body.classList.toggle('rx-rows-on', state.view === 'rows');
    var items = filtered();
    var cats = ['all'].concat(TrdSwapListings.CATEGORIES);
    root.innerHTML =
      '<div class="rx-toolbar">' +
      '<div class="rx-seg" role="tablist" aria-label="Listing mode">' +
      [['have', 'For Barter'], ['sale', 'For Sale'], ['want', 'Wanted']].map(function (t) {
        return '<button type="button" data-tab="' + t[0] + '" aria-selected="' + (state.tab === t[0]) + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="rx-seg" aria-label="View">' +
      '<button type="button" data-view="grid" aria-pressed="' + (state.view === 'grid') + '">Cards</button>' +
      '<button type="button" data-view="rows" aria-pressed="' + (state.view === 'rows') + '">Rows</button></div>' +
      '<select class="rx-select" id="rx-sort" aria-label="Sort">' +
      [['newest', 'Newest'], ['value', 'Value'], ['type', 'Type'], ['category', 'Category'], ['location', 'Location'], ['title', 'Title']].map(function (s) {
        return '<option value="' + s[0] + '"' + (state.sort === s[0] ? ' selected' : '') + '>' + s[1] + '</option>';
      }).join('') + '</select></div>' +
      '<div class="rx-pills">' + cats.map(function (c) {
        return '<button type="button" class="rx-pill" data-cat="' + esc(c) + '" aria-pressed="' + (state.category === c) + '">' + (c === 'all' ? 'All' : esc(c)) + '</button>';
      }).join('') + '</div>' +
      (state.tab === 'want' ? '<p class="rx-note">Wanted posts work best with a photo of the item as it appears or appeared new. Someone nearby may have an open-box or extra unopened version to offer.</p>' : '') +
      '<p class="rx-muted">' + items.length + ' listings · peer-to-peer · no escrow on this site</p>' +
      '<div class="rx-grid">' + items.map(card).join('') + '</div>' +
      '<div class="rx-rows-wrap"><table class="rx-rows"><thead><tr><th></th><th data-sort="title">Title</th><th data-sort="type">Type</th><th data-sort="category">Category</th><th data-sort="value">Value</th><th data-sort="location">Location</th><th>Member</th></tr></thead><tbody>' +
      items.map(row).join('') + '</tbody></table></div>';
    bind();
  }
  function bind() {
    root.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.onclick = function () { state.tab = btn.getAttribute('data-tab'); render(); };
    });
    root.querySelectorAll('[data-view]').forEach(function (btn) {
      btn.onclick = function () {
        state.view = btn.getAttribute('data-view');
        localStorage.setItem('rx.view', state.view);
        render();
      };
    });
    root.querySelectorAll('[data-cat]').forEach(function (btn) {
      btn.onclick = function () { state.category = btn.getAttribute('data-cat'); render(); };
    });
    var sort = document.getElementById('rx-sort');
    if (sort) sort.onchange = function () { state.sort = sort.value; render(); };
    root.querySelectorAll('.rx-rows th[data-sort]').forEach(function (th) {
      th.onclick = function () { state.sort = th.getAttribute('data-sort'); render(); };
    });
  }
  var search = document.getElementById('rx-q');
  if (search) search.addEventListener('input', function () { state.q = search.value.trim().toLowerCase(); render(); });
  TrdSwapStore.ensureTrustSeed().then(function (data) {
    data.listings.forEach(function (l, i) {
      if (!l.location) l.location = ['Miami, FL', 'Brooklyn, NY', 'Austin, TX', 'Portland, OR', 'Tampa, FL'][i % 5];
      if (!l.createdAt) l.createdAt = '2026-12-' + String(10 + (i % 16)).padStart(2, '0');
    });
    state.data = data;
    render();
  });
})();
