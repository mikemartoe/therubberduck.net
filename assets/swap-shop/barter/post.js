/* Create HAVE / SALE / WANT listings. No PII in listing fields. */
(function () {
  'use strict';
  var form = document.getElementById('bb-post-form');
  if (!form) return;
  var member = TrdSwapSession.requireMember();
  var status = document.getElementById('bb-post-status');
  var params = new URLSearchParams(location.search);
  if (params.get('kind')) form.kind.value = params.get('kind');
  TrdSwapListings.CATEGORIES.forEach(function (c) {
    var opt = document.createElement('option');
    opt.value = c; opt.textContent = c;
    form.category.appendChild(opt);
  });
  function syncBulky() {
    if (form.bulky.checked) form.fulfillment.value = 'local';
    else if (form.fulfillment.value === 'local') form.fulfillment.value = 'either';
    form.fulfillment.disabled = form.bulky.checked;
  }
  form.bulky.addEventListener('change', syncBulky);
  form.category.addEventListener('change', function () {
    form.itemOrService.value = form.category.value === 'Local Services & Skills' ? 'service' : 'item';
  });
  if (!member) {
    status.hidden = false;
    status.textContent = 'Sign in as a member to post a listing.';
  }
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    member = TrdSwapSession.requireMember() || TrdSwapSession.demoLogin('previewduck');
    var listing = TrdSwapListings.normalizeListing({
      kind: form.kind.value,
      category: form.category.value,
      title: form.title.value,
      summary: form.summary.value,
      conditionOrScope: form.conditionOrScope.value,
      estimatedValue: form.estimatedValue.value,
      acceptsInTrade: form.acceptsInTrade.value,
      openToOffers: form.openToOffers.value === 'yes',
      bulky: form.bulky.checked,
      fulfillment: form.fulfillment.value,
      tradeModes: Array.prototype.filter.call(form.querySelectorAll('input[name=mode]:checked'), Boolean).map(function (i) { return i.value; }),
      itemOrService: form.itemOrService.value,
      handle: member.handle,
      ownershipPhoto: form.ownershipPhoto.checked,
      completedTrades: 0
    });
    var errors = TrdSwapListings.validateListing(listing);
    if (errors.length) {
      status.hidden = false;
      status.textContent = errors.join('. ');
      return;
    }
    TrdSwapStore.addListing(listing).then(function () {
      status.hidden = false;
      status.innerHTML = 'Listing saved in this preview. <a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(listing.id) + '">Open listing</a>';
      form.reset();
    });
  });
})();
