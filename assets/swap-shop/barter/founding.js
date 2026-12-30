/* Live Founding Contributor Pass ($100+, capped at First 50). Backed by /api/swap/founding. */
(function () {
  'use strict';
  var root = document.getElementById('rx-founding');
  if (!root) return;

  var PAYPAL_FOUNDING =
    'https://www.paypal.com/cgi-bin/webscr?cmd=_xclick&business=mjmartoe%40gmail.com' +
    '&item_name=' + encodeURIComponent('Rubber Duck Swap Shop Founding Contributor Pass (Lifetime + 1-Year Sponsor Ad)') +
    '&item_number=ssx-founding&amount=100.00&currency_code=USD&no_shipping=1' +
    '&return=' + encodeURIComponent('https://therubberduck.net/swap-shop/barter/account/') +
    '&cancel_return=' + encodeURIComponent('https://therubberduck.net/swap-shop/barter/founding/');

  function render(count, cap, member) {
    var left = Math.max(0, cap - count);
    var pct = Math.min(100, Math.round((count / cap) * 100));
    var isFounding = member && member.founding;

    root.innerHTML =
      '<section class="rx-card rx-fy-card">' +
      '<div class="rx-meter-head"><b>' + count + ' of ' + cap + ' Founding Seats Claimed</b><span>' + left + ' remaining</span></div>' +
      '<div class="rx-meter" role="progressbar" aria-valuenow="' + count + '" aria-valuemin="0" aria-valuemax="' + cap + '"><div class="rx-meter-fill" style="width:' + pct + '%"></div></div>' +
      (isFounding
        ? '<p class="rx-note">Your account (@' + member.handle + ') is already confirmed as a Founding Contributor. Thank you for backing The Rubber Duck™.</p>'
        : '') +
      '<h2>What You Get Forever</h2>' +
      '<ul class="rx-list">' +
      '<li><b>Free Lifetime Swap Shop &amp; Exchange Membership</b> &mdash; $0 monthly or annual fees, $0 per-trade fees, forever.</li>' +
      '<li><b>Free 1-Year Business or Service Sponsor Ad</b> &mdash; Featured on Rubberduck Business &amp; Service Sponsors across therubberduck.net.</li>' +
      '<li><b>Direct Support for Independent Media</b> &mdash; Helps keep the Q Drop Ledger, THE SIGNAL, and all research rooms 100% free with zero paywalls.</li>' +
      '</ul>' +
      (left > 0
        ? '<p><a class="rx-btn primary block" href="' + PAYPAL_FOUNDING + '" target="_blank" rel="noopener">Contribute $100+ via PayPal Personal (MJ Martoe)</a></p>'
        : '<p class="rx-note">All 50 Founding Contributor seats have been claimed.</p>') +
      '<p class="rx-muted">Primary checkout: PayPal Personal (mjmartoe@gmail.com, MJ Martoe). Prefer crypto or another method? We also accept <a href="/pay-xrp/">XRP</a>, plus Venmo, X Money, BTC, and USDC &mdash; message <a href="https://x.com/TheRubberDuck79" target="_blank" rel="noopener">@TheRubberDuck79</a> on X or email <a href="mailto:therubberduk@gmail.com">therubberduk@gmail.com</a>. No Cash App or Zelle.</p>' +
      '</section>' +
      '<section class="rx-card">' +
      '<h2>How Activation Works</h2>' +
      '<ol class="rx-list">' +
      '<li>Create your Exchange passkey account (if you have not already) on <a href="/swap-shop/barter/signin/">Sign-in</a> or <a href="/swap-shop/barter/free-year/">Free First Year</a>.</li>' +
      '<li>Complete your $100+ Founding Contributor payment above.</li>' +
      '<li>Email <a href="mailto:therubberduk@gmail.com">therubberduk@gmail.com</a> or message <a href="https://x.com/TheRubberDuck79" target="_blank" rel="noopener">@TheRubberDuck79</a> on X with your Exchange handle and sponsor ad details so the owner confirms your lifetime seat.</li>' +
      '</ol>' +
      '<p class="rx-muted">Substack reader looking for your free first year? <a href="/swap-shop/barter/free-year/">Claim your Free First Year here</a> &middot; <a href="/swap-shop/barter/account/">View $5/mo &amp; $49/yr tiers</a>.</p>' +
      '</section>';
  }

  Promise.all([
    TrdSwapApi.get('/api/swap/founding').catch(function () { return { count: 0, cap: 50 }; }),
    (window.TrdSwapSession ? TrdSwapSession.ready() : Promise.resolve(null)).catch(function () { return null; })
  ]).then(function (res) {
    var f = res[0] || { count: 0, cap: 50 };
    render(Number(f.count) || 0, Number(f.cap) || 50, res[1] || null);
  });
})();
