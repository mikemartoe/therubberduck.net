/* Server-enforced owner moderation, invites, and membership confirmation. */
(function () {
  'use strict';
  var root = document.getElementById('rx-admin');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var filter = params.get('status') || 'pending';

  function esc(s) { return TrdSwapTrust.esc(s); }

  function denied() {
    root.innerHTML = '<section class="rx-card"><h1>Admin Review Moderation Queue</h1>' +
      '<p>Owner admin rights are checked on the server. Adding ?admin=1 does not unlock this page.</p>' +
      '<a class="rx-btn primary" href="/swap-shop/barter/signin/?next=/swap-shop/barter/admin/">Owner sign-in</a></section>';
  }

  function render(reviews, members, invites, freeYearClaims) {
    freeYearClaims = freeYearClaims || [];
    var rows = reviews || [];
    root.innerHTML = '<section class="rx-hero"><p class="rx-kicker">Owner admin</p><h1>Admin Review Moderation Queue</h1>' +
      '<p>Every review is admin-monitored. Approve, hold, or reject abusive, fake, or retaliatory reviews.</p></section>' +
      '<div class="rx-pills">' + ['pending', 'approved', 'flagged', 'rejected', 'all'].map(function (s) {
        return '<a class="rx-pill" href="/swap-shop/barter/admin/?status=' + s + '" aria-pressed="' + (filter === s) + '">' + s + '</a>';
      }).join('') + '</div>' +
      (rows.map(function (r) {
        return '<article class="rx-card" data-id="' + esc(r.id) + '"><span class="rx-badge">' + esc(r.status) + '</span>' +
          '<h3>@' + esc(r.from_handle || r.from) + ' reviewed @' + esc(r.to_handle || r.to) + ' as ' + esc(TrdSwapRatings.roleLabel(r.role)) + '</h3>' +
          '<p class="rx-stars">' + TrdSwapTrust.stars(r.stars) + ' ' + esc(r.stars) + '/5</p>' +
          '<p>' + esc(r.text) + '</p>' +
          (r.admin_note || r.adminNote ? '<p class="rx-muted">Admin note: ' + esc(r.admin_note || r.adminNote) + '</p>' : '') +
          '<label class="rx-form">Moderation reason<textarea class="rx-field" data-note>' + esc(r.admin_note || r.adminNote || '') + '</textarea></label>' +
          '<div class="rx-toolbar">' +
          '<button type="button" class="rx-btn primary" data-act="approve">Approve</button>' +
          '<button type="button" class="rx-btn" data-act="hold">Hold</button>' +
          '<button type="button" class="rx-btn" data-act="reject">Reject</button>' +
          '</div><p class="rx-note" data-err hidden></p></article>';
      }).join('') || '<p class="rx-muted">No reviews in this queue.</p>') +
      '<section class="rx-card"><h2>Closed-beta invites</h2>' +
      '<form class="rx-form" id="rx-invite-form"><label>Max uses<input class="rx-field" name="maxUses" type="number" min="1" value="1"></label>' +
      '<label>Note<input class="rx-field" name="note" maxlength="120"></label>' +
      '<button class="rx-btn primary" type="submit">Create invite code</button></form>' +
      '<ul class="rx-admin-list">' + (invites || []).map(function (i) {
        return '<li><code>' + esc(i.code) + '</code> · ' + esc(i.uses) + '/' + esc(i.max_uses) + (i.note ? ' · ' + esc(i.note) : '') + '</li>';
      }).join('') + '</ul>' +
      '<form class="rx-form" id="rx-allow-form"><label>Allowlist email<input class="rx-field" name="email" type="email" required></label>' +
      '<button class="rx-btn" type="submit">Add to allowlist</button></form></section>' +
      '<section class="rx-card"><h2>Confirm paid membership</h2>' +
      '<p class="rx-muted">PayPal Personal has no reliable webhook. Record the plan after you confirm payment. Members cannot grant themselves paid status.</p>' +
      '<form class="rx-form" id="rx-plan-form"><label>Member handle<input class="rx-field" name="handle" required></label>' +
      '<label>Plan<select class="rx-select" name="plan"><option value="monthly">Monthly $5</option><option value="annual">Annual $49</option><option value="founding">Founding Contributor $100+</option><option value="free_year">Free First Year (Substack)</option><option value="complimentary">Complimentary closed-beta access</option></select></label>' +
      '<button class="rx-btn primary" type="submit">Record membership</button></form>' +
      '<ul class="rx-admin-list">' + (members || []).map(function (m) {
        return '<li>@' + esc(m.handle) + ' · ' + esc(m.paid_plan || 'unpaid') + (m.founding ? ' · founding' : '') + '</li>';
      }).join('') + '</ul><p class="rx-note" id="rx-admin-status" hidden></p></section>' +
      '<section class="rx-card"><h2>Passkey recovery</h2>' +
      '<p class="rx-muted">Issue a one-time recovery code if a member loses a passkey. The code lasts 24 hours.</p>' +
      '<form class="rx-form" id="rx-recover-admin"><label>Member handle<input class="rx-field" name="handle" required></label>' +
      '<button class="rx-btn" type="submit">Issue recovery code</button></form>' +
      '<p class="rx-note" id="rx-recover-code" hidden></p></section>' +
      '<section class="rx-card"><h2>Substack Free First Year Claims (' + freeYearClaims.length + ')</h2>' +
      (freeYearClaims.length
        ? '<ul class="rx-admin-list">' + freeYearClaims.map(function (c) {
            return '<li>@' + esc(c.handle) + ' · ' + esc(c.substack_email) + ' · expires ' + esc(String(c.expires_at || '').slice(0, 10)) + '</li>';
          }).join('') + '</ul>'
        : '<p class="rx-muted">No Substack Free First Year claims yet.</p>') +
      '</section>';

    root.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.onclick = function () {
        var card = btn.closest('[data-id]');
        TrdSwapApi.post('/api/swap/admin/reviews', {
          id: card.getAttribute('data-id'),
          action: btn.getAttribute('data-act'),
          note: card.querySelector('[data-note]').value
        }).then(function (res) {
          var err = card.querySelector('[data-err]');
          if (!res._ok) { err.hidden = false; err.textContent = res.error; return; }
          load();
        });
      };
    });
    document.getElementById('rx-invite-form').onsubmit = function (ev) {
      ev.preventDefault();
      TrdSwapApi.post('/api/swap/admin/invites', { maxUses: Number(ev.target.maxUses.value) || 1, note: ev.target.note.value }).then(load);
    };
    document.getElementById('rx-allow-form').onsubmit = function (ev) {
      ev.preventDefault();
      TrdSwapApi.post('/api/swap/admin/allowlist', { email: ev.target.email.value }).then(load);
    };
    document.getElementById('rx-recover-admin').onsubmit = function (ev) {
      ev.preventDefault();
      TrdSwapApi.post('/api/swap/admin/recovery', { handle: ev.target.handle.value }).then(function (res) {
        var st = document.getElementById('rx-recover-code');
        st.hidden = false;
        st.textContent = res._ok ? ('Recovery code for @' + res.handle + ': ' + res.code) : (res.error || 'Could not issue a recovery code');
      });
    };
    document.getElementById('rx-plan-form').onsubmit = function (ev) {
      ev.preventDefault();
      TrdSwapApi.post('/api/swap/admin/members', { handle: ev.target.handle.value, plan: ev.target.plan.value }).then(function (res) {
        var st = document.getElementById('rx-admin-status');
        st.hidden = false;
        st.textContent = res._ok ? 'Membership recorded.' : (res.error || 'Could not record membership');
        if (res._ok) load();
      });
    };
  }

  function load() {
    TrdSwapSession.ready().then(function (member) {
      if (!member || !member.admin) { denied(); return; }
      return Promise.all([
        TrdSwapApi.get('/api/swap/admin/reviews?status=' + encodeURIComponent(filter)),
        TrdSwapApi.get('/api/swap/admin/members'),
        TrdSwapApi.get('/api/swap/admin/invites'),
        TrdSwapApi.get('/api/swap/admin/free-year').catch(function () { return { claims: [] }; })
      ]).then(function (rows) {
        if (!rows[0]._ok) { denied(); return; }
        render(rows[0].reviews, rows[1].members, rows[2].invites, (rows[3] && rows[3].claims) || []);
      });
    });
  }
  load();
})();
