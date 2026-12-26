/* Closed-beta owner moderation queue for Admin-Monitored Reviews. */
(function () {
  'use strict';
  var root = document.getElementById('rx-admin');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  if (params.get('admin') === '1') localStorage.setItem('rx.admin', '1');
  var filter = params.get('status') || 'pending';

  function esc(s) { return TrdSwapTrust.esc(s); }

  function allowed() {
    return localStorage.getItem('rx.admin') === '1';
  }

  function render() {
    if (!allowed()) {
      root.innerHTML = '<section class="rx-card"><h1>Admin Review Moderation Queue</h1>' +
        '<p>Closed-beta owner mode is required.</p>' +
        '<a class="rx-btn primary" href="/swap-shop/barter/admin/?admin=1">Open owner admin mode</a></section>';
      return;
    }
    var reviews = TrdSwapStore.loadReviews();
    var rows = reviews.filter(function (r) { return filter === 'all' || r.status === filter; });
    root.innerHTML = '<section class="rx-hero"><p class="rx-kicker">Owner admin</p><h1>Admin Review Moderation Queue</h1>' +
      '<p>Every review is admin-monitored. Approve, hold, or reject abusive, fake, or retaliatory reviews.</p></section>' +
      '<div class="rx-pills">' + ['pending', 'approved', 'flagged', 'rejected', 'all'].map(function (s) {
        return '<a class="rx-pill" href="/swap-shop/barter/admin/?status=' + s + '" aria-pressed="' + (filter === s) + '">' + s + '</a>';
      }).join('') + '</div>' +
      (rows.map(function (r) {
        return '<article class="rx-card" data-id="' + esc(r.id) + '"><span class="rx-badge">' + esc(r.status) + '</span>' +
          '<h3>@' + esc(r.from) + ' reviewed @' + esc(r.to) + ' as ' + esc(TrdSwapRatings.roleLabel(r.role)) + '</h3>' +
          '<p class="rx-stars">' + TrdSwapTrust.stars(r.stars) + ' ' + esc(r.stars) + '/5</p>' +
          '<p>' + esc(r.text) + '</p>' +
          (r.adminNote ? '<p class="rx-muted">Admin note: ' + esc(r.adminNote) + '</p>' : '') +
          '<label class="rx-form">Moderation reason<textarea class="rx-field" data-note>' + esc(r.adminNote || '') + '</textarea></label>' +
          '<div class="rx-toolbar">' +
          '<button type="button" class="rx-btn primary" data-act="approve">Approve</button>' +
          '<button type="button" class="rx-btn" data-act="hold">Hold</button>' +
          '<button type="button" class="rx-btn" data-act="reject">Reject</button>' +
          '</div><p class="rx-note" data-err hidden></p></article>';
      }).join('') || '<p class="rx-muted">No reviews in this queue.</p>');

    root.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.onclick = function () {
        var card = btn.closest('[data-id]');
        var id = card.getAttribute('data-id');
        var note = card.querySelector('[data-note]').value;
        var all = TrdSwapStore.loadReviews();
        var review = all.filter(function (r) { return r.id === id; })[0];
        var result = TrdSwapRatings.moderate(review, btn.getAttribute('data-act'), note);
        var err = card.querySelector('[data-err]');
        if (!result.ok) {
          err.hidden = false;
          err.textContent = result.error;
          return;
        }
        TrdSwapStore.saveReviews(all);
        render();
      };
    });
  }

  TrdSwapStore.ensureTrustSeed().then(render);
})();
