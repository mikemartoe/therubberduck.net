/* Membership tiers. PayPal Personal primary checkout; XRP and approved alternatives available. Paid status is admin-confirmed (Substack Free First Year activates automatically). */
(function () {
  'use strict';
  var root = document.getElementById('rx-account');
  if (!root) return;
  function paypal(item, number, amount) {
    return 'https://www.paypal.com/cgi-bin/webscr?cmd=_xclick&business=mjmartoe%40gmail.com&item_name=' + encodeURIComponent(item) +
      '&item_number=' + encodeURIComponent(number) + '&amount=' + amount +
      '&currency_code=USD&no_shipping=1&return=https%3A%2F%2Ftherubberduck.net%2Fswap-shop%2Fbarter%2Faccount%2F&cancel_return=https%3A%2F%2Ftherubberduck.net%2Fswap-shop%2Fbarter%2Faccount%2F';
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  function planLabel(member) {
    if (member.paidPlan === 'free_year') return 'Free First Year (Substack Reader Gift)';
    if (member.paidPlan === 'founding' || member.founding) return 'Founding Contributor (Lifetime)';
    if (member.paidPlan === 'complimentary' || member.complimentary) return 'Complimentary Beta Member';
    if (member.paidPlan === 'annual') return 'Annual Pass ($49/year)';
    if (member.paidPlan === 'monthly') return 'Monthly Membership ($5/month)';
    return member.paidPlan || 'Active';
  }
  function render(foundingCount, freeYearOpen) {
    var member = window.TrdSwapSession && TrdSwapSession.get();
    var standing = '';
    if (member && window.TrdSwapRatings) {
      var pending = TrdSwapRatings.pendingFor(member.handle, TrdSwapStore.loadDeals(), TrdSwapStore.loadReviews());
      standing = pending.length
        ? '<p class="rx-note">Not in good standing. Submit the mandatory Admin-Monitored Review for the completed deal.</p>'
        : '<p class="rx-muted">Good standing. No mandatory reviews are waiting.</p>';
    }
    var expText = member && member.paidUntil ? ' Active through <b>' + fmtDate(member.paidUntil) + '</b>.' : '';
    var plan = member && member.paid
      ? '<p>Membership: <b>' + planLabel(member) + '</b>.' + expText + '</p>'
      : '<p class="rx-note">No active membership is recorded yet. Substack readers can claim a free first year immediately, or check out via PayPal Personal below. Community Chat and Blog stay free.</p>';

    var freeYearCard = (freeYearOpen && !(member && member.paid))
      ? '<section class="rx-card rx-fy-card"><p class="rx-kicker">Substack Reader Gift</p>' +
        '<h2>First Year Free on The Exchange</h2>' +
        '<p>From Duck&rsquo;s Dec 28 Substack note: every reader gets a full 12-month membership free when The Exchange opens &mdash; no invite code or credit card needed.</p>' +
        '<p><a class="rx-btn primary" href="/swap-shop/barter/free-year/">Claim Your Free First Year</a></p></section>'
      : '';

    root.innerHTML =
      freeYearCard +
      '<section class="rx-card"><h2>Account</h2>' +
      (member ? '<p>Signed in as <b>@' + member.handle + '</b>.</p>' + standing + plan +
        '<p><a href="/swap-shop/barter/member/?handle=' + encodeURIComponent(member.handle) + '">View Seller, Buyer, and Barter ratings</a></p>' +
        (member.admin ? '<p><a href="/swap-shop/barter/admin/">Open Admin Moderation &amp; Claims Panel</a></p>' : '') +
        '<p><button type="button" class="rx-btn" id="rx-logout">Sign out</button></p>'
        : '<p>Sign in with a passkey on this device. No Google, Facebook, or Apple login.</p><p><a class="rx-btn primary" href="/swap-shop/barter/signin/">Member sign-in</a> ' +
          (freeYearOpen ? '<a class="rx-btn" href="/swap-shop/barter/free-year/">Claim Free First Year</a>' : '') + '</p>') +
      '</section>' +
      '<div class="rx-tier">' +
      '<article class="rx-card"><h3>Monthly Membership</h3><p><b>$5/month</b></p><p class="rx-muted">Supports therubberduck.net. Zero per-trade fees. PayPal Personal checkout to MJ Martoe.</p>' +
      '<a class="rx-btn primary block" href="' + paypal('Rubber Duck Swap Shop Monthly Membership', 'ssx-monthly', '5.00') + '" target="_blank" rel="noopener">Pay $5 with PayPal Personal</a></article>' +
      '<article class="rx-card"><h3>Annual Pass</h3><p><b>$49/year</b></p><p class="rx-muted">Save about 18% versus monthly. Zero per-trade fees. PayPal Personal checkout to MJ Martoe.</p>' +
      '<a class="rx-btn primary block" href="' + paypal('Rubber Duck Swap Shop Annual Pass', 'ssx-annual', '49.00') + '" target="_blank" rel="noopener">Pay $49 with PayPal Personal</a></article>' +
      '<article class="rx-card"><h3>Founding Contributor Pass</h3><p><b>$100+ one-time</b> &middot; First 50 Founding Contributors. Free lifetime Exchange membership plus a free 1-year ad on Rubberduck Business &amp; Service Sponsors.</p>' +
      '<p class="rx-muted">' + foundingCount + ' of 50 Founding Contributor seats recorded on the server.</p>' +
      '<a class="rx-btn primary block" href="' + paypal('Rubber Duck Swap Shop Founding Contributor Pass', 'ssx-founding', '100.00') + '" target="_blank" rel="noopener">Pay $100+ with PayPal Personal</a>' +
      '<p class="rx-muted" style="margin-top:8px"><a href="/swap-shop/barter/founding/">Full Founding Pass details &rarr;</a></p></article></div>' +
      '<p class="rx-muted">Primary checkout: PayPal Personal (mjmartoe@gmail.com, MJ Martoe). Also accepted: <a href="/pay-xrp/">XRP</a>, plus Venmo, X Money, BTC, and USDC via <a href="https://x.com/TheRubberDuck79" target="_blank" rel="noopener">@TheRubberDuck79</a> or <a href="mailto:therubberduk@gmail.com">therubberduk@gmail.com</a>. No Cash App or Zelle.</p>';
    var logout = document.getElementById('rx-logout');
    if (logout) logout.onclick = function () { TrdSwapSession.logout().then(function () { location.reload(); }); };
  }
  function boot() {
    Promise.all([
      TrdSwapApi.get('/api/swap/founding').catch(function () { return { count: 0 }; }),
      TrdSwapApi.get('/api/swap/free-year/status').catch(function () { return { open: true }; })
    ]).then(function (rows) {
      render((rows[0] && rows[0].count) || 0, rows[1] ? rows[1].open !== false : true);
    });
  }
  if (window.TrdSwapSession) TrdSwapSession.ready().then(boot); else boot();
})();
