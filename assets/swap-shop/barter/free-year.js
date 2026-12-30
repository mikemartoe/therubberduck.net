/* Substack Free First Year claim & passkey signup flow. */
(function () {
  'use strict';
  var root = document.getElementById('rx-free-year');
  if (!root) return;

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  function bufToB64url(buf) {
    var bytes = new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64urlToBuf(s) {
    var pad = '='.repeat((4 - (s.length % 4)) % 4);
    var b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  async function createPasskey(opt) {
    var cred = await navigator.credentials.create({
      publicKey: {
        challenge: b64urlToBuf(opt.publicKey.challenge),
        rp: opt.publicKey.rp,
        user: {
          id: b64urlToBuf(opt.publicKey.user.id),
          name: opt.publicKey.user.name,
          displayName: opt.publicKey.user.displayName
        },
        pubKeyCredParams: opt.publicKey.pubKeyCredParams,
        authenticatorSelection: opt.publicKey.authenticatorSelection,
        timeout: opt.publicKey.timeout
      }
    });
    return TrdSwapApi.post('/api/swap/auth/passkey/register', {
      challengeId: opt.challengeId,
      response: {
        clientDataJSON: bufToB64url(cred.response.clientDataJSON),
        attestationObject: bufToB64url(cred.response.attestationObject)
      }
    });
  }

  var state = { open: true, claimed: 0, member: null };

  function render() {
    var m = state.member;
    var perks =
      '<section class="rx-card">' +
      '<h2>What Your Free Year Includes</h2>' +
      '<ul class="rx-list">' +
      '<li><b>Full Exchange Access (12 Months)</b> &mdash; Post Wanted ads, For Barter listings, and For Sale listings with zero per-trade fees.</li>' +
      '<li><b>End-to-End Encrypted P2P Messaging</b> &mdash; Negotiate directly in private encrypted messages and the live Negotiating Room.</li>' +
      '<li><b>Passkey-First Privacy</b> &mdash; No Google, Facebook, or Apple login. Zero data selling.</li>' +
      '<li><b>No Credit Card Needed</b> &mdash; After your free year ends, renew at $5/month, $49/year, or upgrade anytime to a Founding Contributor Pass.</li>' +
      '</ul>' +
      '<p class="rx-muted">Want lifetime access plus a 1-year sponsor ad instead? <a href="/swap-shop/barter/founding/">See the $100+ Founding Contributor Pass (First 50)</a>.</p>' +
      '</section>';

    if (!state.open) {
      root.innerHTML =
        '<section class="rx-card"><h2>Claim Window Closed</h2>' +
        '<p class="rx-muted">The Substack Free First Year claim window is currently closed. You can still sign in or choose a membership tier below.</p>' +
        '<p><a class="rx-btn primary" href="/swap-shop/barter/account/">View Membership Tiers</a> <a class="rx-btn" href="/swap-shop/barter/signin/">Member Sign-in</a></p></section>' +
        perks;
      return;
    }

    if (m && m.paid) {
      var label = m.paidPlan === 'free_year' ? 'Free First Year (Substack)' : (m.paidPlan || (m.founding ? 'Founding Contributor' : 'Active'));
      var exp = m.paidUntil ? ' Active through <b>' + esc(fmtDate(m.paidUntil)) + '</b>.' : '';
      root.innerHTML =
        '<section class="rx-card rx-fy-card"><p class="rx-kicker">Membership Active</p>' +
        '<h2>Welcome, @' + esc(m.handle) + '</h2>' +
        '<p>Your account already has active membership: <b>' + esc(label) + '</b>.' + exp + '</p>' +
        '<p><a class="rx-btn primary" href="/swap-shop/barter/">Enter The Exchange</a> <a class="rx-btn" href="/swap-shop/barter/post/">Post a Listing</a></p></section>' +
        perks;
      return;
    }

    if (m && !m.paid) {
      root.innerHTML =
        '<section class="rx-card rx-fy-card"><p class="rx-kicker">Signed in as @' + esc(m.handle) + '</p>' +
        '<h2>Activate Your Free First Year</h2>' +
        '<p class="rx-muted">Enter the email address where you read The Rubber Duck on Substack. One free year per reader email.</p>' +
        '<form class="rx-form" id="rx-fy-existing">' +
        '<label>Substack reader email<input class="rx-field" name="substackEmail" type="email" required placeholder="you@example.com"></label>' +
        '<label class="rx-check"><input type="checkbox" name="agree" required><span>I agree to the <a href="/swap-shop/barter/rules/">Exchange Rules</a> (peer-to-peer, no escrow, honest listings).</span></label>' +
        '<button class="rx-btn primary" type="submit">Activate My Free First Year</button>' +
        '</form>' +
        '<p class="rx-note" id="rx-fy-msg" hidden></p>' +
        '</section>' + perks;

      var exForm = document.getElementById('rx-fy-existing');
      var exMsg = document.getElementById('rx-fy-msg');
      exForm.onsubmit = function (ev) {
        ev.preventDefault();
        exMsg.hidden = false;
        exMsg.textContent = 'Activating your free first year...';
        TrdSwapApi.post('/api/swap/membership/claim-free-year', {
          substackEmail: exForm.substackEmail.value.trim()
        }).then(function (res) {
          if (!res._ok) {
            exMsg.textContent = res.error || 'Could not activate Free First Year.';
            return;
          }
          state.member = res.member;
          render();
        }).catch(function (err) {
          exMsg.textContent = (err && err.message) || 'Could not activate Free First Year.';
        });
      };
      return;
    }

    root.innerHTML =
      '<section class="rx-card rx-fy-card">' +
      '<p class="rx-kicker">No Invite Code Needed · No Card Required</p>' +
      '<h2>Create Your Passkey &amp; Claim 1 Free Year</h2>' +
      '<p class="rx-muted">Pick your Exchange handle, enter the email you read The Rubber Duck on Substack with, and save a passkey on this device. Your 12-month membership activates immediately.</p>' +
      '<form class="rx-form" id="rx-fy-new">' +
      '<label>Choose your Exchange handle<input class="rx-field" name="handle" maxlength="24" required placeholder="letters, numbers, or _ (3-24 chars)"></label>' +
      '<label>Substack reader email<input class="rx-field" name="substackEmail" type="email" required placeholder="you@example.com"></label>' +
      '<label class="rx-check"><input type="checkbox" name="agree" required><span>I agree to the <a href="/swap-shop/barter/rules/">Exchange Rules</a> (peer-to-peer, no escrow, zero data selling).</span></label>' +
      '<button class="rx-btn primary block" type="submit">Claim Free First Year with Passkey</button>' +
      '</form>' +
      '<p class="rx-note" id="rx-fy-msg" hidden></p>' +
      '<p class="rx-muted">Already have an Exchange account? <a href="/swap-shop/barter/signin/?next=/swap-shop/barter/free-year/">Sign in with your passkey</a> first to attach the free year to your handle.</p>' +
      '</section>' + perks;

    var form = document.getElementById('rx-fy-new');
    var msg = document.getElementById('rx-fy-msg');
    form.onsubmit = async function (ev) {
      ev.preventDefault();
      msg.hidden = false;
      msg.textContent = 'Checking your handle and starting passkey setup...';
      try {
        var opt = await TrdSwapApi.post('/api/swap/auth/passkey/register/options', {
          handle: form.handle.value.trim(),
          substackEmail: form.substackEmail.value.trim(),
          claim: 'substack-free-year'
        });
        if (!opt._ok) {
          msg.textContent = opt.error || 'Could not start Free First Year signup.';
          return;
        }
        msg.textContent = 'Approve the passkey prompt on your device...';
        var done = await createPasskey(opt);
        if (!done._ok) {
          msg.textContent = done.error || 'Passkey registration did not finish.';
          return;
        }
        state.member = done.member;
        render();
      } catch (err) {
        msg.textContent = (err && err.message) || 'Passkey creation was canceled or is not available on this browser.';
      }
    };
  }

  Promise.all([
    TrdSwapApi.get('/api/swap/free-year/status').catch(function () { return { open: true, claimed: 0 }; }),
    (window.TrdSwapSession ? TrdSwapSession.ready() : Promise.resolve(null)).catch(function () { return null; })
  ]).then(function (res) {
    state.open = res[0] && res[0].open !== false;
    state.claimed = (res[0] && res[0].claimed) || 0;
    state.member = res[1] || null;
    render();
  });
})();
