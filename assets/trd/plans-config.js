/* The Rubber Duck — Subscriber Vault & SI-Powered Stored Search Plans Configuration (Preview)
   Edit prices, titles, or bullet lists here; /plans/, /vault/, and the welcome pop-up read this config. */
(function (W) {
  'use strict';
  W.TRD_PLANS_CONFIG = {
    foundingMember: {
      /* Confirmed Founding Member cutoff: Jan 15, 2027.
         Open through the end of January 15, 2027, US Eastern time. */
      cutoff: '2027-01-15',
      cutoffLabel: 'Jan 15, 2027',
      reminderDaysBefore: 5,
      source: 'https://therubberduck78.substack.com/p/therubberducknet-free-year-on-the'
    },
    previewNotice: 'Preview mode — accounts, vault lock, and Stripe 30-day trial checkout run locally on this device. No real card is charged and no live Stripe prices are created.',
    freeNote: 'Browsing therubberduck.net stays 100% free. Support the site, keep it free — start your free 30-day trial for your personal vault, Exchange membership, and SI-Powered Stored Search.',
    trialTimeline: [
      { day: 'Day 1', label: 'Start free 30 days', detail: 'Enter your card via Stripe up front (no invite code needed). Instant access to Vault, Exchange & SI-Powered Stored Search.' },
      { day: 'Day 25', label: '5-day heads-up reminder', detail: 'We remind you 5 days before your trial ends so you can cancel free with one click if it is not for you.' },
      { day: 'Day 30', label: 'Auto-billing starts', detail: 'If you stay, your selected monthly or annual plan bills automatically through Stripe. Cancel anytime.' }
    ],
    tiers: [
      {
        id: 'vault-999',
        name: 'Vault + Exchange',
        tagline: 'Personal vault, full Exchange access & SI-Powered Stored Search',
        monthlyPrice: '$9.99',
        monthlyCents: 999,
        annualPrice: '$99',
        annualCents: 9900,
        annualSavings: 'Save $20.88/yr',
        badge: '30-Day Free Trial',
        featured: false,
        image: '/images/brand/room-q-drop-ledger-20261219.jpg',
        imageAlt: 'Q Drop Ledger research archive',
        siUnlimited: false,
        featuredListings: false,
        storageLabel: 'Standard Vault storage (up to 1,000 saved items)',
        features: [
          'Your own password-protected Vault — save drops, memes, videos & EOs',
          'SI-Powered Stored Search — remembers your past searches so you can pick up where you left off',
          'Stack the cassette tapes in your own order and save it',
          'Custom skins & settings to make the site yours',
          'The Exchange — full membership to buy, sell & send private messages',
      ]
      },
      {
        id: 'vault-1999',
        name: 'Patriot Pro',
        tagline: 'Unlimited SI-Powered Stored Searches, expanded Vault & featured Exchange listings',
        monthlyPrice: '$19.99',
        monthlyCents: 1999,
        annualPrice: '$199',
        annualCents: 19900,
        annualSavings: 'Save $40.88/yr',
        badge: 'Most Popular · Best Value',
        featured: true,
        image: '/images/brand/room-pdfs-20261219.jpg',
        imageAlt: 'Executive Order Library and full research vault desk',
        siUnlimited: true,
        featuredListings: true,
        storageLabel: 'Expanded Vault storage + research exports',
        features: [
          'Everything in Vault + Exchange ($9.99/mo or $99/yr): your password-protected Vault, SI-Powered Stored Search, cassette order, skins, settings & The Exchange',
          'Unlimited SI-Powered Stored Searches & full cross-room search recall',
          'More Vault storage for deep investigations, plus Markdown & JSON research exports',
          'Featured Exchange listings — priority placement across Swap Shop & Exchange'
      ]
      }
    ]
  };
  function foundingOpen() {
    var f = W.TRD_PLANS_CONFIG.foundingMember;
    try {
      if (new URLSearchParams(location.search).get('founding') === 'closed') return false;
    } catch (e) {}
    if (!f.cutoff) return true;
    var end;
    if (/^\d{4}-\d{2}-\d{2}$/.test(f.cutoff)) {
      var parts = f.cutoff.split('-').map(Number);
      // Find midnight after the launch date in New York, accounting for daylight saving time.
      var guess = Date.UTC(parts[0], parts[1] - 1, parts[2] + 1, 5, 0, 0);
      try {
        var hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', hourCycle: 'h23' }).format(new Date(guess)));
        end = guess - hour * 3600000;
        if (hour > 12) end += 24 * 3600000;
      } catch (e) { end = guess; }
    } else end = Date.parse(f.cutoff);
    return isFinite(end) && Date.now() < end;
  }
  W.TRD_PLANS_CONFIG.foundingOpen = foundingOpen;
  W.TRD_PLANS_CONFIG.foundingHtml = function (compact) {
    var f = W.TRD_PLANS_CONFIG.foundingMember;
    var open = foundingOpen();
    var label = f.cutoffLabel.replace(/[&<>"]/g, function (c) { return ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]; });
    return '<div class="trd-founding-banner' + (compact ? ' is-compact' : '') + '">' +
      '<span class="trd-founding-badge">★ Founding Member</span> ' +
      (open
        ? '<strong>Founding Member spots close <span style="white-space:nowrap">' + label + '</span></strong>' +
          '<p>Put a card on file. Nothing is charged for 12 months. We remind you 5 days before your first charge, and you can cancel anytime before it. Anyone joining later gets the 30-day trial.</p>'
        : '<strong>Founding Member spots are closed.</strong><p>New members can start with the free 30-day trial.</p>') +
      '<p class="trd-founding-original">The <a href="' + f.source + '" target="_blank" rel="noopener">December 28 Substack gift</a> still stands: everyone who read that post gets their first year on The Exchange free when it opens, with no card required.</p>' +
      '</div>';
  };

})(window);
