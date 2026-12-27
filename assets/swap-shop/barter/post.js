/* Create HAVE / SALE / WANT listings. WANT posts join the same feed. */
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

  function fileToPhoto(file) {
    if (!file) return Promise.resolve(null);
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        var canvas = document.createElement('canvas');
        var scale = Math.min(1, 1200 / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        var dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        URL.revokeObjectURL(url);
        resolve({ type: 'image/jpeg', data: dataUrl.split(',')[1] });
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    TrdSwapSession.ready().then(function (member) {
      if (!member) {
        location.href = '/swap-shop/barter/signin/?next=' + encodeURIComponent(location.pathname);
        return;
      }
      return fileToPhoto(form.photo && form.photo.files && form.photo.files[0]).then(function (photo) {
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
        listing.linkedWantId = params.get('want') || '';
        listing.photo = photo;
        var errors = TrdSwapListings.validateListing(listing);
        if (listing.kind === 'want') {
          errors = errors.filter(function (e) { return e.indexOf('ownership photo') < 0; });
        }
        if (errors.length) {
          status.hidden = false;
          status.textContent = errors.join('. ');
          return;
        }
        return TrdSwapStore.addListing(listing).then(function (data) {
          var extra = '';
          if (data.matchingWants && data.matchingWants.length) {
            extra = ' Matching WANTED posts: ' + data.matchingWants.map(function (w) {
              return '<a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(w.id) + '">' + w.title + '</a>';
            }).join(', ');
          }
          status.hidden = false;
          status.innerHTML = 'Listing published to the shared feed. <a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(data.listing.id) + '">Open listing</a>.' + extra;
          form.reset();
          syncKind();
        });
      });
    }).catch(function (err) {
      status.hidden = false;
      status.textContent = err.message || 'Could not publish listing';
    });
  });
})();
