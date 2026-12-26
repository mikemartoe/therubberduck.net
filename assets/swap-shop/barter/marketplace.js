/* Swap Shop v2 marketplace feed: HAVE / SALE / WANT. */
(function () {
  'use strict';
  var root = document.getElementById('bb-market');
  if (!root) return;
  var state = { tab: 'have', category: 'all', q: '', member: TrdSwapSession.get(), data: null };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function filtered() {
    var listings = (state.data && state.data.listings) || [];
    return listings.filter(function (l) {
      if (state.tab !== 'all' && l.kind !== state.tab) return false;
      if (state.category !== 'all' && l.category !== state.category) return false;
      if (state.q) {
        var hay = (l.title + ' ' + l.summary + ' ' + l.category + ' ' + l.handle).toLowerCase();
        if (hay.indexOf(state.q) < 0) return false;
      }
      return true;
    });
  }

  function card(listing) {
    var pub = TrdSwapListings.publicListing(listing, { member: !!state.member });
    var photo = (listing.photos && listing.photos[0]) ? '<img src="' + esc(listing.photos[0]) + '" alt="">' : '<span class="bb-ph">' + esc(listing.itemOrService === 'service' ? 'Skill' : 'Item') + '</span>';
    var cta = listing.kind === 'want'
      ? '<a class="ss-btn primary" href="/swap-shop/barter/listing/?id=' + encodeURIComponent(listing.id) + '">I Have This / Start Barter</a>'
      : '<a class="ss-btn primary" href="/swap-shop/barter/listing/?id=' + encodeURIComponent(listing.id) + '">View listing</a>';
    return '<article class="bb-card bb-listing">' +
      '<div class="bb-listing-pic">' + photo + '</div>' +
      '<p class="bb-kicker">' + esc(listing.kind.toUpperCase()) + ' · ' + esc(listing.category) + '</p>' +
      '<h3>' + esc(listing.title) + '</h3>' +
      '<p class="bb-muted">@' + esc(listing.handle) + ' · ' + esc(pub.reputation) + ' · ' + esc(listing.fulfillment) +
      (listing.bulky ? ' · bulky, local pickup' : '') + '</p>' +
      '<p>' + esc(state.member ? listing.summary : pub.teaser) + (state.member ? '' : '…') + '</p>' +
      '<p><b>Est. value:</b> $' + esc(listing.estimatedValue) + ' · <b>Modes:</b> ' + esc((listing.tradeModes || []).join(', ')) + '</p>' +
      (state.member ? '' : '<p class="bb-warn">Sign in as a member to see full details and message.</p>') +
      cta + '</article>';
  }

  function onboarding() {
    var m = state.member;
    if (!m) {
      return '<section class="bb-card"><h2>Founding Beta onboarding</h2><p>Sign in to post listings. Day-1 testers are asked to post <b>3 HAVE + 3 WANT</b> listings. Listing, swapping, and membership fees are $0.</p>' +
        '<div class="bb-actions"><button type="button" class="ss-btn primary" id="bb-demo-login">Continue as preview member</button>' +
        '<a class="ss-btn" href="/swap-shop/barter/founding/">Apply as a Founding Swapper</a></div></section>';
    }
    return TrdSwapStore.countsFor(m.handle).then(function (c) {
      var haveNeed = Math.max(0, 3 - c.have);
      var wantNeed = Math.max(0, 3 - c.want);
      return '<section class="bb-card"><h2>Founding Beta onboarding</h2>' +
        '<p>Signed in as <b>@' + esc(m.handle) + '</b>. Post 3 HAVE + 3 WANT listings to finish the Day-1 checklist.</p>' +
        '<ul class="bb-list"><li>HAVE listings: ' + c.have + ' / 3' + (haveNeed ? ' · ' + haveNeed + ' to go' : ' · done') + '</li>' +
        '<li>WANT listings: ' + c.want + ' / 3' + (wantNeed ? ' · ' + wantNeed + ' to go' : ' · done') + '</li>' +
        '<li>$0 listing, swap, and membership fees. No points or tokens.</li></ul>' +
        '<div class="bb-actions"><a class="ss-btn primary" href="/swap-shop/barter/post/?kind=have">Post a HAVE listing</a>' +
        '<a class="ss-btn" href="/swap-shop/barter/post/?kind=want">Post a WANT listing</a></div></section>';
    });
  }

  function render() {
    var tabs = [
      ['have', 'For Barter (HAVE)'],
      ['sale', 'For Sale'],
      ['want', 'Want Lists']
    ];
    var cats = ['all'].concat(TrdSwapListings.CATEGORIES);
    var html = '<div class="bb-tabs" role="tablist" aria-label="Marketplace tabs">' + tabs.map(function (t) {
      return '<button type="button" role="tab" data-tab="' + t[0] + '" aria-selected="' + (state.tab === t[0]) + '">' + t[1] + '</button>';
    }).join('') + '</div>' +
      '<div class="bb-filters"><label>Category <select id="bb-cat">' + cats.map(function (c) {
        return '<option value="' + esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + (c === 'all' ? 'All categories' : esc(c)) + '</option>';
      }).join('') + '</select></label>' +
      '<label>Search <input id="bb-q" type="search" value="' + esc(state.q) + '" placeholder="Search listings"></label></div>';
    Promise.resolve(onboarding()).then(function (ob) {
      var items = filtered();
      root.innerHTML = ob + html + '<p class="bb-muted">' + items.length + ' listings</p><div class="bb-grid two">' + items.map(card).join('') + '</div>';
      bind();
    });
  }

  function bind() {
    root.querySelectorAll('[data-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { state.tab = btn.getAttribute('data-tab'); render(); });
    });
    var cat = document.getElementById('bb-cat');
    if (cat) cat.addEventListener('change', function () { state.category = cat.value; render(); });
    var q = document.getElementById('bb-q');
    if (q) q.addEventListener('change', function () { state.q = q.value.trim().toLowerCase(); render(); });
    var login = document.getElementById('bb-demo-login');
    if (login) login.addEventListener('click', function () {
      state.member = TrdSwapSession.demoLogin('previewduck');
      render();
    });
  }

  var params = new URLSearchParams(location.search);
  if (params.get('tab')) state.tab = params.get('tab');
  TrdSwapStore.loadListings().then(function (data) {
    state.data = data;
    render();
  });
})();
