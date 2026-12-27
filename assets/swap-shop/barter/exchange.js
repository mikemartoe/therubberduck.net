/* Mixed browse feed: Wanted, For Barter, and For Sale share one listing look. */
(function () {
  'use strict';
  var root = document.getElementById('rx-browse');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var defaultTab = document.body.getAttribute('data-tab') || 'all';
  var state = {
    tab: params.get('tab') || defaultTab,
    category: 'all',
    q: '',
    sort: 'newest',
    view: localStorage.getItem('rx.view') || 'grid',
    data: null
  };

  function esc(s) { return TrdSwapCards.esc(s); }
  function filtered() {
    var rows = ((state.data && state.data.listings) || []).filter(function (l) {
      if (state.tab !== 'all' && l.kind !== state.tab) return false;
      if (state.category !== 'all' && l.category !== state.category) return false;
      if (state.q) {
        var hay = (l.title + ' ' + (l.summary || '') + ' ' + l.category + ' ' + l.handle + ' ' + (l.location || '') + ' ' + (l.acceptsInTrade || '')).toLowerCase();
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
  function row(l) {
    return '<tr><td>' + TrdSwapCards.thumb(l) + '</td><td><a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(l.id) + '">' + esc(l.title) + '</a></td>' +
      '<td><span class="rx-badge' + (l.kind === 'want' ? ' rx-wanted' : '') + '">' + esc(TrdSwapCards.kindLabel(l.kind)) + '</span></td><td>' + esc(l.category) + '</td><td>' +
      (l.kind === 'sale' && Number(l.estimatedValue) > 0 ? '$' + esc(l.estimatedValue) : esc(l.acceptsInTrade || 'Trade')) + '</td>' +
      '<td>' + esc(l.location || '—') + '</td><td><a href="/swap-shop/barter/member/?handle=' + encodeURIComponent(l.handle) + '">@' + esc(l.handle) + '</a>' +
      TrdSwapTrust.ratingHtml(TrdSwapTrust.aggFor(state.data, l.handle)) + '</td></tr>';
  }
  function render() {
    document.body.classList.toggle('rx-rows-on', state.view === 'rows');
    var items = filtered();
    var cats = ['all'].concat(TrdSwapListings.CATEGORIES);
    var demand = state.demand || {};
    root.innerHTML =
      '<div class="rx-toolbar">' +
      '<div class="rx-seg" role="tablist" aria-label="Listing mode">' +
      [['all', 'All'], ['want', 'Wanted'], ['have', 'For Barter'], ['sale', 'For Sale']].map(function (t) {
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
      '<section class="rx-statstrip">' +
      '<article><b>' + esc(demand.liveWants || 0) + '</b><span>Looking now</span></article>' +
      '<article><b>' + esc(demand.liveSupply || 0) + '</b><span>Offered now</span></article>' +
      '<article><b>' + esc(demand.needsFulfilled || 0) + '</b><span>Needs met</span></article>' +
      '</section>' +
      '<a class="rx-have-cta" href="/swap-shop/barter/have/"><b>What do I have?</b><span>See who wants what you already own.</span></a>' +
      (state.tab === 'want' ? '<p class="rx-note">A reference photo helps someone recognize the item, even an older picture of it new.</p>' : '') +
      '<p class="rx-muted">' + items.length + ' listings</p>' +
      (items.length ? '' : '<p class="rx-note">The Exchange is ready for the first member listings.</p>') +
      '<div class="rx-grid">' + items.map(function (l) { return TrdSwapCards.card(l, state.data); }).join('') + '</div>' +
      '<div class="rx-rows-wrap"><table class="rx-rows"><thead><tr><th></th><th data-sort="title">Title</th><th data-sort="type">Type</th><th data-sort="category">Category</th><th data-sort="value">Trade</th><th data-sort="location">Location</th><th>Member</th></tr></thead><tbody>' +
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
  Promise.all([TrdSwapStore.ensureTrustSeed(), TrdSwapApi.get('/api/swap/demand')]).then(function (rows) {
    state.data = rows[0];
    state.demand = rows[1] || {};
    render();
  }).catch(function () {
    root.innerHTML = '<p class="rx-note">Sign in to browse. <a href="/swap-shop/barter/signin/">Member sign-in</a></p>';
  });
})();
