/* Membership tiers. Checkout is PayPal Personal only. */
(function () {
  'use strict';
  var root = document.getElementById('rx-account');
  if (!root) return;
  var KEY = 'rx.founding.contributors';
  function count() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]').length; } catch (e) { return 0; }
  }
  function paypal(item, number, amount) {
    return 'https://www.paypal.com/cgi-bin/webscr?cmd=_xclick&business=mjmartoe%40gmail.com&item_name=' + encodeURIComponent(item) +
      '&item_number=' + encodeURIComponent(number) + '&amount=' + amount +
      '&currency_code=USD&no_shipping=1&return=https%3A%2F%2Ftherubberduck.net%2Fswap-shop%2Fbarter%2Faccount%2F&cancel_return=https%3A%2F%2Ftherubberduck.net%2Fswap-shop%2Fbarter%2Faccount%2F';
  }
  function render() {
    var member = window.TrdSwapSession && TrdSwapSession.get();
    var standing = '';
    if (member && window.TrdSwapRatings) {
      var pending = TrdSwapRatings.pendingFor(member.handle, TrdSwapStore.loadDeals(), TrdSwapStore.loadReviews());
      standing = pending.length
        ? '<p class="rx-note">Not in good standing. Submit the mandatory Admin-Monitored Review for the completed deal.</p>'
        : '<p class="rx-muted">Good standing. No mandatory reviews are waiting.</p>';
    }
    root.innerHTML =
      '<section class="rx-card"><h2>Account</h2>' +
      (member ? '<p>Signed in as <b>@' + member.handle + '</b>.</p>' + standing + '<p><a href="/swap-shop/barter/member/?handle=' + encodeURIComponent(member.handle) + '">View Seller, Buyer, and Barter ratings</a></p><p><a href="/swap-shop/barter/admin/?admin=1">Open Admin Review Moderation Queue</a></p>' : '<p>Community chat is open to visitors. Posting and encrypted messages use a member handle.</p><button type="button" class="rx-btn primary" id="rx-login">Continue as preview member</button>') +
      '</section>' +
      '<div class="rx-tier">' +
      '<article class="rx-card"><h3>Monthly Membership</h3><p><b>$5/month</b></p><p class="rx-muted">Supports therubberduck.net. PayPal Personal checkout to MJ Martoe.</p>' +
      '<a class="rx-btn primary block" href="' + paypal('Rubber Duck Swap Shop Monthly Membership', 'ssx-monthly', '5.00') + '" rel="noopener">Pay $5 with PayPal Personal</a></article>' +
      '<article class="rx-card"><h3>Annual Pass</h3><p><b>$49/year</b></p><p class="rx-muted">Save about 18% versus monthly. PayPal Personal checkout to MJ Martoe.</p>' +
      '<a class="rx-btn primary block" href="' + paypal('Rubber Duck Swap Shop Annual Pass', 'ssx-annual', '49.00') + '" rel="noopener">Pay $49 with PayPal Personal</a></article>' +
      '<article class="rx-card"><h3>Founding Contributor Pass</h3><p>$100+ one-time. First 50 Founding Contributors. Free lifetime Swap Shop & Exchange membership, plus a free 1-year ad on Rubberduck Business & Service Sponsors.</p>' +
      '<p class="rx-muted">' + count() + ' of 50 preview seats marked in this browser.</p>' +
      '<a class="rx-btn primary block" href="' + paypal('Rubber Duck Swap Shop Founding Contributor Pass', 'ssx-founding', '100.00') + '" rel="noopener">Pay $100+ with PayPal Personal</a></article></div>' +
      '<p class="rx-muted">PayPal Personal only: mjmartoe@gmail.com (MJ Martoe). No Cash App, Zelle, or PayPal Business.</p>';
    var login = document.getElementById('rx-login');
    if (login) login.onclick = function () { TrdSwapSession.demoLogin('previewduck'); location.reload(); };
  }
  TrdSwapStore.ensureTrustSeed().then(render);
})();
