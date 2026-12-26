/* Create HAVE / SALE / WANT listings. No PII in listing fields. */
(function () {
  'use strict';
  var form = document.getElementById('bb-post-form') || document.getElementById('rx-post-form');
  if (!form) return;
  var status = document.getElementById('bb-post-status') || document.getElementById('rx-post-status');
  var guide = document.getElementById('rx-want-guide');
  var params = new URLSearchParams(location.search);
  if (params.get('kind') && form.kind) form.kind.value = params.get('kind');
  TrdSwapListings.CATEGORIES.forEach(function (c) {
    var opt = document.createElement('option');
    opt.value = c; opt.textContent = c;
    form.category.appendChild(opt);
  });
  function syncKind() {
    if (guide) guide.hidden = form.kind.value !== 'want';
  }
  function syncBulky() {
    if (!form.bulky) return;
    if (form.bulky.checked) form.fulfillment.value = 'local';
    form.fulfillment.disabled = form.bulky.checked;
  }
  form.kind.addEventListener('change', syncKind);
  if (form.bulky) form.bulky.addEventListener('change', syncBulky);
  form.category.addEventListener('change', function () {
    form.itemOrService.value = form.category.value === 'Local Services & Skills' ? 'service' : 'item';
  });
  syncKind();
  TrdSwapStore.ensureTrustSeed();
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var member = TrdSwapSession.requireMember() || TrdSwapSession.demoLogin('previewduck');
    if (window.TrdSwapRatings && !TrdSwapRatings.goodStanding(member.handle, TrdSwapStore.loadDeals(), TrdSwapStore.loadReviews())) {
      status.hidden = false;
      status.textContent = 'Submit your mandatory Admin-Monitored Review before posting again.';
      return;
    }
    var listing = TrdSwapListings.normalizeListing({
      kind: form.kind.value,
      category: form.category.value,
      title: form.title.value,
      summary: form.summary.value,
      conditionOrScope: form.conditionOrScope.value,
      estimatedValue: form.estimatedValue.value,
      acceptsInTrade: form.acceptsInTrade.value,
      openToOffers: form.openToOffers.value === 'yes',
      bulky: form.bulky && form.bulky.checked,
      fulfillment: form.fulfillment.value,
      tradeModes: Array.prototype.map.call(form.querySelectorAll('input[name=mode]:checked'), function (i) { return i.value; }),
      itemOrService: form.itemOrService.value,
      handle: member.handle,
      ownershipPhoto: form.ownershipPhoto && form.ownershipPhoto.checked,
      location: form.location ? form.location.value : '',
      completedTrades: 0
    });
    listing.createdAt = new Date().toISOString();
    var errors = TrdSwapListings.validateListing(listing);
    if (listing.kind === 'want') {
      errors = errors.filter(function (e) { return e.indexOf('ownership photo') < 0; });
    }
    if (errors.length) {
      status.hidden = false;
      status.textContent = errors.join('. ');
      return;
    }
    TrdSwapStore.addListing(listing).then(function () {
      status.hidden = false;
      status.innerHTML = 'Listing saved in this closed beta. <a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(listing.id) + '">Open listing</a>';
      form.reset();
      syncKind();
    });
  });
})();
