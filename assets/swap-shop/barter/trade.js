/* Swap Shop Barter v1 Beta interactive trade preview. */
(function () {
  'use strict';
  var KEY = 'trd.swapBarter.trade.v1';
  var MEMBER = 'trd.swapBarter.member.v1';
  var TIER2 = 500;
  var STEPS = [
    { id: 'upfront', n: 1, title: 'Upfront Record' },
    { id: 'shipping', n: 2, title: 'Shipping Options' },
    { id: 'commit', n: 3, title: 'Mutual Commit' },
    { id: 'ship', n: 4, title: '3-Day First Scan' },
    { id: 'track', n: 5, title: 'Live Tracking' },
    { id: 'inspect', n: 6, title: '72-Hour Window' },
    { id: 'done', n: 7, title: 'Auto-Release' }
  ];

  var DEMOS = {
    tier1: {
      agreedValue: 125,
      chooseEscrow: false,
      A: {
        title: 'Jose Canseco Lot - 6 Cards',
        description: 'Six Jose Canseco cards as photographed. Corners sharp, light surface wear on two cards, no creases. Ships in a toploader, team bag, and bubble mailer.',
        condition: 'Used - Excellent, light wear disclosed',
        photos: ['/assets/swap-shop/img/lot8r-c.webp', '/assets/swap-shop/img/lot8r-1.webp'],
        video: 'https://example.com/preview/canseco-lot-condition.mp4',
        weightLb: 0.5, lengthIn: 8, widthIn: 6, heightIn: 2, zip: '33101', fragile: false, oversized: false
      },
      B: {
        title: '1984 Fleer Update #U-43 Dwight Gooden RC',
        description: 'Raw ungraded 1984 Fleer Update Dwight Gooden rookie. Near mint as photographed. Light edge wear on the back, disclosed in the photos.',
        condition: 'Used - Like New',
        photos: ['/assets/swap-shop/img/l001-1.webp'],
        video: 'https://example.com/preview/gooden-rc-condition.mp4',
        weightLb: 0.25, lengthIn: 7, widthIn: 5, heightIn: 1, zip: '10001', fragile: false, oversized: false
      }
    },
    tier2: {
      agreedValue: 750,
      chooseEscrow: true,
      A: {
        title: 'High-value signed memorabilia lot',
        description: 'Preview Tier 2 item: signed memorabilia lot, agreed value $750. Photos show front, back, and the disclosed corner ding on the case.',
        condition: 'Used - Excellent, case ding disclosed',
        photos: ['/assets/swap-shop/img/l015-1.webp', '/assets/swap-shop/img/l020-1.webp'],
        video: 'https://example.com/preview/tier2-a.mp4',
        weightLb: 2.4, lengthIn: 12, widthIn: 10, heightIn: 4, zip: '33101', fragile: true, oversized: false
      },
      B: {
        title: 'Graded vintage card collection',
        description: 'Preview Tier 2 item: graded vintage collection, agreed value $750. Photos show slabs, labels, and one hairline on a case corner.',
        condition: 'Graded, case hairline disclosed',
        photos: ['/assets/swap-shop/img/sold-griffey-1.webp', '/assets/swap-shop/img/sold-ohtani50-1.webp'],
        video: 'https://example.com/preview/tier2-b.mp4',
        weightLb: 3.1, lengthIn: 14, widthIn: 10, heightIn: 5, zip: '94107', fragile: true, oversized: false
      }
    }
  };

  var root = document.getElementById('bb-app');
  if (!root) return;

  function $(id) { return document.getElementById(id); }
  function money(n) { return '$' + (Math.round((Number(n) || 0) * 100) / 100).toFixed(2); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function member() {
    try { return JSON.parse(localStorage.getItem(MEMBER) || 'null'); } catch (e) { return null; }
  }
  function blankRecord() {
    return { title: '', description: '', condition: '', photos: [], video: '', weightLb: '', lengthIn: '', widthIn: '', heightIn: '', zip: '', fragile: false, oversized: false, photoNote: '' };
  }
  function defaultState() {
    return {
      step: 'gate',
      party: 'A',
      demo: 'tier1',
      agreedValue: 125,
      chooseEscrow: false,
      records: { A: blankRecord(), B: blankRecord() },
      quotes: { A: null, B: null },
      selected: { A: '', B: '' },
      reviewed: { A: false, B: false },
      capAck: { A: false, B: false },
      waiver: { A: false, B: false },
      committed: { A: false, B: false },
      acceptances: [],
      escrowHold: null,
      labelsReleased: false,
      labelsAt: '',
      pack: { A: false, B: false },
      scan: { A: false, B: false },
      tracking: { A: 'Label pending', B: 'Label pending' },
      delivered: { A: false, B: false },
      inspectStart: '',
      confirmed: { A: false, B: false },
      dispute: null,
      completed: false,
      quoteStamp: ''
    };
  }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      return s && s.records ? s : defaultState();
    } catch (e) { return defaultState(); }
  }
  function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }
  var state = load();

  function tierOf(s) {
    return (Number(s.agreedValue) >= TIER2 || s.chooseEscrow) ? 2 : 1;
  }
  function other(p) { return p === 'A' ? 'B' : 'A'; }
  function recordReady(r) {
    return r && r.title && r.description && r.condition && (r.photos && r.photos.length) && r.video && r.weightLb && r.lengthIn && r.widthIn && r.heightIn && /^\d{5}$/.test(String(r.zip || ''));
  }
  function bothRecords(s) { return recordReady(s.records.A) && recordReady(s.records.B); }

  function applyDemo(kind) {
    var d = DEMOS[kind] || DEMOS.tier1;
    state = defaultState();
    state.demo = kind;
    state.agreedValue = d.agreedValue;
    state.chooseEscrow = !!d.chooseEscrow;
    state.records.A = JSON.parse(JSON.stringify(d.A));
    state.records.B = JSON.parse(JSON.stringify(d.B));
    state.step = member() ? 'upfront' : 'gate';
    save(state);
  }

  function stepIndex(id) {
    for (var i = 0; i < STEPS.length; i++) if (STEPS[i].id === id) return i;
    return -1;
  }

  function navHtml() {
    var cur = stepIndex(state.step);
    return '<div class="bb-steps" role="tablist" aria-label="Seven-step guided checklist">' + STEPS.map(function (st, i) {
      var cls = i < cur || state.completed ? 'done' : '';
      var current = st.id === state.step ? 'step' : 'false';
      return '<button type="button" class="' + cls + '" data-goto="' + st.id + '" aria-current="' + current + '">' + st.n + '. ' + esc(st.title) + '</button>';
    }).join('') + '</div>';
  }

  function partyToggle() {
    return '<div class="bb-party" role="group" aria-label="Preview as trader">' +
      '<button type="button" data-party="A" aria-pressed="' + (state.party === 'A') + '">Party A</button>' +
      '<button type="button" data-party="B" aria-pressed="' + (state.party === 'B') + '">Party B</button></div>' +
      '<p class="bb-muted">Preview control: switch sides to complete both traders\' steps. Live trades keep each member on their own account.</p>';
  }

  function photosHtml(list) {
    return '<div class="bb-photos">' + (list || []).map(function (src) {
      return '<img src="' + esc(src) + '" alt="Upfront Record photo">';
    }).join('') + '</div>';
  }

  function renderGate() {
    var m = member();
    return '<section class="bb-card"><h2>Founding Swappers beta gate</h2>' +
      '<p>Barter beta trading is limited to the first 50 to 100 verified Founding Swappers. Access is free. Site commission is 0%.</p>' +
      (m ? '<p class="bb-ok">Signed in for this preview as ' + esc(m.name) + ' (@' + esc(m.handle) + ').</p>'
        : '<p class="bb-warn">Apply as a Founding Swapper, or continue with the owner preview pass.</p>') +
      '<div class="bb-actions">' +
      '<a class="ss-btn primary" href="/swap-shop/barter/founding/">Apply as a Founding Swapper</a>' +
      '<button type="button" class="ss-btn" id="bb-preview-pass">Continue with owner preview pass</button>' +
      '</div></section>' +
      '<section class="bb-card"><h2>Start a demo trade</h2>' +
      '<p>These demo trades use Swap Shop photos so every step can be tested before live keys are connected.</p>' +
      '<div class="bb-actions">' +
      '<button type="button" class="ss-btn primary" data-demo="tier1">Tier 1 demo · $125 agreed value</button>' +
      '<button type="button" class="ss-btn" data-demo="tier2">Tier 2 demo · $750 agreed value</button>' +
      '</div></section>';
  }

  function recordForm(p) {
    var r = state.records[p];
    return '<form class="bb-form" id="bb-record-form">' +
      '<label>Item title<input name="title" value="' + esc(r.title) + '" required></label>' +
      '<label>Condition description<textarea name="condition" required>' + esc(r.condition) + '</textarea></label>' +
      '<label>Detailed description<textarea name="description" required>' + esc(r.description) + '</textarea></label>' +
      '<label>Video link or upload note<input name="video" value="' + esc(r.video) + '" placeholder="https://… or uploaded clip name" required></label>' +
      '<label>Add photos (digital only)<input name="photos" type="file" accept="image/*" multiple></label>' +
      photosHtml(r.photos) +
      '<div class="bb-3"><label>Weight (lb)<input name="weightLb" type="number" min="0.1" step="0.1" value="' + esc(r.weightLb) + '" required></label>' +
      '<label>Length (in)<input name="lengthIn" type="number" min="1" step="0.1" value="' + esc(r.lengthIn) + '" required></label>' +
      '<label>Width (in)<input name="widthIn" type="number" min="1" step="0.1" value="' + esc(r.widthIn) + '" required></label></div>' +
      '<div class="bb-2"><label>Height (in)<input name="heightIn" type="number" min="0.5" step="0.1" value="' + esc(r.heightIn) + '" required></label>' +
      '<label>Origin ZIP<input name="zip" inputmode="numeric" maxlength="5" value="' + esc(r.zip) + '" required></label></div>' +
      '<label class="bb-check"><input type="checkbox" name="fragile"' + (r.fragile ? ' checked' : '') + '> Fragile</label>' +
      '<label class="bb-check"><input type="checkbox" name="oversized"' + (r.oversized ? ' checked' : '') + '> Oversized / freight</label>' +
      '<p class="bb-muted">Digital only. Do not mail the item to the site or to Mike. Street address is shared only after both traders commit.</p>' +
      '<button class="ss-btn primary" type="submit">Save Party ' + p + ' Upfront Record</button></form>';
  }

  function renderUpfront() {
    var p = state.party;
    return partyToggle() +
      '<section class="bb-card"><h2>Step 1 · Digital Upfront Record</h2>' +
      '<p>Both traders submit photos, a video, condition notes, packed weight and dimensions, and origin ZIP <b>before committing</b>. Clauses 3A, 3B, and 3C apply.</p>' +
      '<p>Agreed value: <b>' + money(state.agreedValue) + '</b> · Tier ' + tierOf(state) +
      (tierOf(state) === 1 ? ' Standard Verified Swap' : ' Escrow-Protected Swap') + '</p>' +
      '<label class="bb-check"><input type="checkbox" id="bb-escrow-opt"' + (state.chooseEscrow ? ' checked' : '') + (Number(state.agreedValue) >= TIER2 ? ' disabled' : '') + '> Both traders choose escrow on this trade</label>' +
      recordForm(p) +
      '<p>' + (recordReady(state.records.A) ? '<span class="bb-ok">Party A record complete.</span>' : '<span class="bb-warn">Party A record incomplete.</span>') +
      ' · ' + (recordReady(state.records.B) ? '<span class="bb-ok">Party B record complete.</span>' : '<span class="bb-warn">Party B record incomplete.</span>') + '</p>' +
      '<button type="button" class="ss-btn primary" id="bb-to-ship"' + (bothRecords(state) ? '' : ' disabled') + '>Continue to shipping options</button></section>';
  }

  function optionList(p) {
    var q = state.quotes[p];
    if (!q) return '<p>Get quotes to see USPS, UPS, and FedEx options.</p>';
    return '<p class="bb-muted">Source: ' + esc(q.source) + ' · zone ' + esc(q.zone) + ' · billable ' + esc(q.billableWeightLb) + ' lb · quote held until ' + esc(q.expiresAt) + '</p>' +
      q.options.map(function (o) {
        var sel = state.selected[p] === o.id;
        return '<label class="bb-opt' + (sel ? ' sel' : '') + '" aria-checked="' + sel + '"><input type="radio" name="ship-' + p + '" value="' + esc(o.id) + '"' + (sel ? ' checked' : '') + '>' +
          '<span><b>' + esc(o.carrier) + ' · ' + esc(o.service) + '</b>' +
          '<span class="bb-muted">' + esc(o.eta) + (o.insured ? ' · insured' : '') + (o.signatureRequired ? ' · adult signature' : '') + '</span></span>' +
          '<b style="margin-left:auto">' + money(o.price) + '</b></label>';
      }).join('');
  }

  function selectedOption(p) {
    var q = state.quotes[p];
    if (!q) return null;
    return q.options.filter(function (o) { return o.id === state.selected[p]; })[0] || null;
  }

  function costTable(p) {
    var opt = selectedOption(p);
    var t = tierOf(state);
    var fees = t === 2 ? TrdSwapEscrow.quoteFees(state.agreedValue, 'ach') : { feePerLeg: 0, collateralPerParty: 0 };
    var ship = opt ? opt.price : 0;
    var total = ship + (t === 2 ? fees.feePerLeg + fees.collateralPerParty : 0);
    return '<table class="bb-cost"><tbody>' +
      '<tr><th>Item you send</th><td>' + esc(state.records[p].title) + '</td></tr>' +
      '<tr><th>Item you receive</th><td>' + esc(state.records[other(p)].title) + '</td></tr>' +
      '<tr><th>Refundable escrow collateral</th><td>' + (t === 2 ? money(fees.collateralPerParty) : 'None') + '</td></tr>' +
      '<tr><th>Escrow fee for your leg</th><td>' + money(fees.feePerLeg) + '</td></tr>' +
      '<tr><th>Your shipping option</th><td>' + (opt ? esc(opt.carrier + ' ' + opt.service) + ' · ' + money(opt.price) : 'Select an option') + '</td></tr>' +
      '<tr><th>Site commission</th><td>0%</td></tr>' +
      '<tr><th>Total due at commit</th><td><b>' + money(total) + '</b></td></tr>' +
      '</tbody></table>';
  }

  function renderShipping() {
    var p = state.party;
    return partyToggle() +
      '<section class="bb-card"><h2>Step 2 · Pre-commit shipping estimator</h2>' +
      '<p>Quotes use packed weight, dimensions, and both ZIP codes. Preview estimates appear when no live Shippo key is set. Each trader pays their own shipping.</p>' +
      '<div class="bb-actions"><button type="button" class="ss-btn primary" id="bb-quote">Get shipping options for both traders</button>' +
      '<button type="button" class="ss-btn" id="bb-requote">Re-quote if details changed</button></div>' +
      '<h3>Party ' + p + ' options · ' + esc(state.records[p].zip) + ' → ' + esc(state.records[other(p)].zip) + '</h3>' +
      optionList(p) +
      '<h3>All-in cost before commit</h3>' + costTable(p) +
      '<button type="button" class="ss-btn primary" id="bb-to-commit"' + (state.selected.A && state.selected.B ? '' : ' disabled') + '>Continue to review and commit</button></section>';
  }

  function renderCommit() {
    var p = state.party;
    var theirs = state.records[other(p)];
    return partyToggle() +
      '<section class="bb-card"><h2>Step 3 · Review, Expectation Cap, and Mutual Commit</h2>' +
      '<p>Review the other trader\'s Upfront Record. Your expectation is capped at what both of you agreed to after this review (Clauses 3A, 3B, 3C).</p>' +
      '<div class="bb-grid two"><div><h3>You send</h3><p><b>' + esc(state.records[p].title) + '</b></p>' + photosHtml(state.records[p].photos) +
      '<p>' + esc(state.records[p].condition) + '</p></div>' +
      '<div><h3>You receive</h3><p><b>' + esc(theirs.title) + '</b></p>' + photosHtml(theirs.photos) +
      '<p>' + esc(theirs.condition) + '</p><p>' + esc(theirs.description) + '</p><p>Video: ' + esc(theirs.video) + '</p></div></div>' +
      costTable(p) +
      '<label class="bb-check"><input type="checkbox" id="bb-reviewed"' + (state.reviewed[p] ? ' checked' : '') + '> I reviewed Party ' + other(p) + '\'s photos, video, and description.</label>' +
      '<label class="bb-check"><input type="checkbox" id="bb-cap"' + (state.capAck[p] ? ' checked' : '') + '> I accept the Expectation Cap: anything visible or disclosed in the Upfront Record is accepted as-is.</label>' +
      '<div class="bb-banner">PENDING FLORIDA ATTORNEY REVIEW — BETA PREVIEW</div>' +
      '<p class="bb-muted">Draft text lives in <a href="/swap-shop/barter/agreement.txt">/swap-shop/barter/agreement.txt</a> so the owner can drop in the attorney-approved copy later.</p>' +
      '<pre class="bb-agree" id="bb-agree-text">Loading agreement…</pre>' +
      '<label class="bb-check"><input type="checkbox" id="bb-waiver"' + (state.waiver[p] ? ' checked' : '') + '> I have read the Mutual Barter Agreement, Liability Release and Arbitration Election.</label>' +
      '<div class="bb-actions"><button type="button" class="ss-btn primary" id="bb-agree-commit">I Agree and Commit</button></div>' +
      '<p>' + (state.committed.A ? '<span class="bb-ok">Party A committed.</span>' : 'Party A has not committed.') +
      ' · ' + (state.committed.B ? '<span class="bb-ok">Party B committed.</span>' : 'Party B has not committed.') + '</p>' +
      (tierOf(state) === 2 ? renderEscrowBox() : '<p>Tier 1: $0 escrow fee, $0 site commission. Labels release after both traders commit.</p>') +
      '<button type="button" class="ss-btn primary" id="bb-to-shipstep"' + (canReleaseLabels() ? '' : ' disabled') + '>Open the shipping checklist</button></section>';
  }

  function renderEscrowBox() {
    var hold = state.escrowHold;
    var fees = TrdSwapEscrow.quoteFees(state.agreedValue, 'ach');
    return '<div class="bb-sandbox"><h3>Tier 2 sandbox escrow hold</h3>' +
      '<p>Licensed third-party hold. The site never touches the money. Preview mode uses Escrow.com paired-transaction math: ' +
      money(fees.feePerLeg) + ' per leg, ' + money(fees.feeBothLegs) + ' both legs, bank/ACH estimate. PayKeeper remains adapter-ready.</p>' +
      (hold ? '<p>Hold <b>' + esc(hold.id) + '</b> · status <b>' + esc(hold.status) + '</b></p>' +
        '<p>Party A deposit: ' + esc(hold.legs.A.status) + ' · Party B deposit: ' + esc(hold.legs.B.status) + '</p>'
        : '<p>Create the sandbox hold after both traders commit.</p>') +
      '<div class="bb-actions">' +
      '<button type="button" class="ss-btn" id="bb-escrow-create"' + (state.committed.A && state.committed.B && !state.escrowHold ? '' : ' disabled') + '>Create sandbox hold</button>' +
      '<button type="button" class="ss-btn" id="bb-escrow-fund"' + (hold ? '' : ' disabled') + '>Fund Party ' + state.party + ' deposit (sandbox)</button>' +
      '</div></div>';
  }

  function canReleaseLabels() {
    if (!(state.committed.A && state.committed.B)) return false;
    if (tierOf(state) === 2) return !!(state.escrowHold && state.escrowHold.status === 'funded');
    return true;
  }

  function renderShip() {
    var p = state.party;
    return partyToggle() +
      '<section class="bb-card"><h2>Step 4 · 3-business-day first-scan ship deadline</h2>' +
      '<p>Labels release to both traders together. Each trader prints the chosen label, uploads packing photos or video, and gets a first carrier scan within 3 business days.</p>' +
      '<p>Labels: ' + (state.labelsReleased ? '<span class="bb-ok">Released ' + esc(state.labelsAt) + '</span>' : '<span class="bb-warn">Waiting</span>') + '</p>' +
      '<div class="bb-actions">' +
      '<button type="button" class="ss-btn primary" id="bb-release-labels"' + (canReleaseLabels() ? '' : ' disabled') + '>Release both labels (preview)</button>' +
      '<button type="button" class="ss-btn" id="bb-print-label"' + (state.labelsReleased ? '' : ' disabled') + '>Print Party ' + p + ' label</button>' +
      '<button type="button" class="ss-btn" id="bb-pack"' + (state.labelsReleased ? '' : ' disabled') + '>Upload packing photo/video for Party ' + p + '</button>' +
      '<button type="button" class="ss-btn" id="bb-scan"' + (state.pack[p] ? '' : ' disabled') + '>Record first carrier scan for Party ' + p + '</button>' +
      '</div>' +
      '<ul class="bb-list"><li>Party A packed: ' + (state.pack.A ? 'yes' : 'no') + ' · first scan: ' + (state.scan.A ? 'yes' : 'no') + '</li>' +
      '<li>Party B packed: ' + (state.pack.B ? 'yes' : 'no') + ' · first scan: ' + (state.scan.B ? 'yes' : 'no') + '</li></ul>' +
      '<button type="button" class="ss-btn primary" id="bb-to-track"' + (state.scan.A && state.scan.B ? '' : ' disabled') + '>Continue to live tracking</button></section>';
  }

  function renderTrack() {
    return partyToggle() +
      '<section class="bb-card"><h2>Step 5 · Live tracking</h2>' +
      '<p>Carrier updates check off this step. Preview buttons simulate Label Created, Accepted, In Transit, and Delivered webhooks.</p>' +
      '<p>Party A → B: <b>' + esc(state.tracking.A) + '</b></p>' +
      '<p>Party B → A: <b>' + esc(state.tracking.B) + '</b></p>' +
      '<div class="bb-actions">' +
      '<button type="button" class="ss-btn" data-track="In transit">Mark both in transit</button>' +
      '<button type="button" class="ss-btn primary" data-track="Delivered">Mark both delivered</button>' +
      '</div>' +
      '<button type="button" class="ss-btn primary" id="bb-to-inspect"' + (state.delivered.A && state.delivered.B ? '' : ' disabled') + '>Start the 72-hour inspection window</button></section>';
  }

  function hoursLeft() {
    if (!state.inspectStart) return 72;
    var end = new Date(state.inspectStart).getTime() + 72 * 3600 * 1000;
    return Math.max(0, Math.round((end - Date.now()) / 3600000));
  }

  function renderInspect() {
    var p = state.party;
    return partyToggle() +
      '<section class="bb-card"><h2>Step 6 · Delivery and 72-hour inspection window</h2>' +
      '<p>The Delivered update starts a 72-hour window. Confirm early, wait for auto-close, or open a dispute with photos and an unboxing video. A claim that you expected more than the Upfront Record is not grounds for a dispute.</p>' +
      '<p>Window started: ' + esc(state.inspectStart || 'not started') + ' · hours left in this preview clock: <b>' + hoursLeft() + '</b></p>' +
      '<div class="bb-actions">' +
      '<button type="button" class="ss-btn primary" id="bb-confirm">Party ' + p + ' confirms receipt</button>' +
      '<button type="button" class="ss-btn" id="bb-dispute">Open a dispute (preview)</button>' +
      '<button type="button" class="ss-btn" id="bb-fast-forward">Fast-forward 72 hours (preview)</button>' +
      '</div>' +
      (state.dispute ? '<p class="bb-warn">Dispute open. Mike compares the delivered item only against the agreed Upfront Record and decides within 5 business days. Tier 2 collaterals stay held.</p>' : '') +
      '<p>Confirmations: A ' + (state.confirmed.A ? 'yes' : 'waiting') + ' · B ' + (state.confirmed.B ? 'yes' : 'waiting') + '</p>' +
      '<button type="button" class="ss-btn primary" id="bb-to-done"' + ((state.confirmed.A && state.confirmed.B) || state.completed ? '' : ' disabled') + '>Close the window</button></section>';
  }

  function renderDone() {
    return '<section class="bb-card"><h2>Step 7 · Auto-release and completion</h2>' +
      '<p class="bb-ok">Trade complete. No positive-feedback gate is required to release funds or close a swap.</p>' +
      '<p>Tier ' + tierOf(state) + '. Site commission 0%.</p>' +
      (tierOf(state) === 2 ? '<p>Sandbox escrow status: ' + esc(state.escrowHold ? state.escrowHold.status : 'n/a') + '. Each party\'s collateral returns when the item they sent clears inspection.</p>'
        : '<p>Tier 1 held no collateral. The one-strike ban still applies if a trader ghosts or sends an item that does not match the Upfront Record.</p>') +
      '<div class="bb-actions"><button type="button" class="ss-btn" id="bb-reset">Reset this preview trade</button>' +
      '<a class="ss-btn primary" href="/swap-shop/barter/">Back to Barter beta</a></div></section>';
  }

  function render() {
    var html = '';
    if (state.step !== 'gate') html += navHtml();
    if (state.step === 'gate') html += renderGate();
    else if (state.step === 'upfront') html += renderUpfront();
    else if (state.step === 'shipping') html += renderShipping();
    else if (state.step === 'commit') html += renderCommit();
    else if (state.step === 'ship') html += renderShip();
    else if (state.step === 'track') html += renderTrack();
    else if (state.step === 'inspect') html += renderInspect();
    else html += renderDone();
    html += '<p class="bb-muted"><button type="button" class="ss-btn" id="bb-reset-inline">Reset preview</button></p>';
    root.innerHTML = html;
    if (state.step === 'commit') {
      TrdSwapAgreement.load().then(function (t) {
        var el = $('bb-agree-text');
        if (el) el.textContent = t;
      }).catch(function () {
        var el = $('bb-agree-text');
        if (el) el.textContent = 'Agreement text could not be loaded.';
      });
    }
    bind();
  }

  function fetchQuotes() {
    var a = state.records.A, b = state.records.B;
    var payloadA = {
      fromZip: a.zip, toZip: b.zip, declaredValue: state.agreedValue, insure: true,
      parcel: { weightLb: a.weightLb, lengthIn: a.lengthIn, widthIn: a.widthIn, heightIn: a.heightIn, oversized: a.oversized, fragile: a.fragile }
    };
    var payloadB = {
      fromZip: b.zip, toZip: a.zip, declaredValue: state.agreedValue, insure: true,
      parcel: { weightLb: b.weightLb, lengthIn: b.lengthIn, widthIn: b.widthIn, heightIn: b.heightIn, oversized: b.oversized, fragile: b.fragile }
    };
    return Promise.all([TrdSwapShipping.quote(payloadA), TrdSwapShipping.quote(payloadB)]).then(function (qs) {
      state.quotes.A = qs[0];
      state.quotes.B = qs[1];
      state.quoteStamp = qs[0].quotedAt;
      if (!state.selected.A && qs[0].options[0]) state.selected.A = qs[0].options[0].id;
      if (!state.selected.B && qs[1].options[0]) state.selected.B = qs[1].options[0].id;
      save(state);
    });
  }

  function bind() {
    root.querySelectorAll('[data-demo]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!member()) {
          localStorage.setItem(MEMBER, JSON.stringify({ name: 'Preview Owner', email: 'preview@therubberduck.net', handle: 'TheRubberDuck79', zip: '33101', verified: true }));
        }
        applyDemo(btn.getAttribute('data-demo'));
        state.step = 'upfront';
        save(state);
        render();
      });
    });
    var pass = $('bb-preview-pass');
    if (pass) pass.addEventListener('click', function () {
      localStorage.setItem(MEMBER, JSON.stringify({ name: 'Preview Owner', email: 'preview@therubberduck.net', handle: 'TheRubberDuck79', zip: '33101', verified: true }));
      applyDemo(state.demo || 'tier1');
      state.step = 'upfront';
      save(state);
      render();
    });
    root.querySelectorAll('[data-party]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.party = btn.getAttribute('data-party');
        save(state); render();
      });
    });
    root.querySelectorAll('[data-goto]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-goto');
        if (id === 'upfront' || bothRecords(state) || stepIndex(id) <= stepIndex(state.step)) {
          state.step = id; save(state); render();
        }
      });
    });
    var form = $('bb-record-form');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var p = state.party;
      var r = state.records[p];
      r.title = form.title.value.trim();
      r.condition = form.condition.value.trim();
      r.description = form.description.value.trim();
      r.video = form.video.value.trim();
      r.weightLb = form.weightLb.value;
      r.lengthIn = form.lengthIn.value;
      r.widthIn = form.widthIn.value;
      r.heightIn = form.heightIn.value;
      r.zip = form.zip.value.trim();
      r.fragile = form.fragile.checked;
      r.oversized = form.oversized.checked;
      var files = form.photos.files;
      if (files && files.length) {
        var left = files.length;
        Array.prototype.forEach.call(files, function (file) {
          var reader = new FileReader();
          reader.onload = function () {
            r.photos.push(reader.result);
            left--;
            if (!left) { save(state); render(); }
          };
          reader.readAsDataURL(file);
        });
      } else {
        save(state); render();
      }
    });
    var escrowOpt = $('bb-escrow-opt');
    if (escrowOpt) escrowOpt.addEventListener('change', function () {
      state.chooseEscrow = escrowOpt.checked;
      save(state); render();
    });
    var toShip = $('bb-to-ship');
    if (toShip) toShip.addEventListener('click', function () { state.step = 'shipping'; save(state); render(); });
    var quoteBtn = $('bb-quote');
    if (quoteBtn) quoteBtn.addEventListener('click', function () { fetchQuotes().then(render); });
    var requote = $('bb-requote');
    if (requote) requote.addEventListener('click', function () {
      state.selected = { A: '', B: '' };
      fetchQuotes().then(render);
    });
    root.querySelectorAll('input[name^="ship-"]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        state.selected[state.party] = inp.value;
        save(state); render();
      });
    });
    var toCommit = $('bb-to-commit');
    if (toCommit) toCommit.addEventListener('click', function () { state.step = 'commit'; save(state); render(); });
    var agree = $('bb-agree-commit');
    if (agree) agree.addEventListener('click', function () {
      var p = state.party;
      state.reviewed[p] = !!($('bb-reviewed') && $('bb-reviewed').checked);
      state.capAck[p] = !!($('bb-cap') && $('bb-cap').checked);
      state.waiver[p] = !!($('bb-waiver') && $('bb-waiver').checked);
      if (!state.reviewed[p] || !state.capAck[p] || !state.waiver[p] || !state.selected[p]) {
        alert('Review the other Upfront Record, accept the Expectation Cap, choose shipping, and check the agreement box.');
        save(state); render();
        return;
      }
      state.committed[p] = true;
      state.acceptances.push({ party: p, version: 'attorney-review-draft', at: new Date().toISOString() });
      save(state); render();
    });
    var createHold = $('bb-escrow-create');
    if (createHold) createHold.addEventListener('click', function () {
      state.escrowHold = TrdSwapEscrow.createSandboxHold({ agreedValue: state.agreedValue, provider: 'escrow.com' });
      save(state); render();
    });
    var fund = $('bb-escrow-fund');
    if (fund) fund.addEventListener('click', function () {
      state.escrowHold = TrdSwapEscrow.fundLeg(state.escrowHold, state.party);
      save(state); render();
    });
    var toShipStep = $('bb-to-shipstep');
    if (toShipStep) toShipStep.addEventListener('click', function () { state.step = 'ship'; save(state); render(); });
    var rel = $('bb-release-labels');
    if (rel) rel.addEventListener('click', function () {
      state.labelsReleased = true;
      state.labelsAt = new Date().toISOString();
      state.tracking.A = 'Label created';
      state.tracking.B = 'Label created';
      save(state); render();
    });
    var printL = $('bb-print-label');
    if (printL) printL.addEventListener('click', function () {
      alert('Preview label for Party ' + state.party + '. Live Shippo/EasyPost labels print after keys are connected.');
    });
    var pack = $('bb-pack');
    if (pack) pack.addEventListener('click', function () { state.pack[state.party] = true; save(state); render(); });
    var scan = $('bb-scan');
    if (scan) scan.addEventListener('click', function () {
      state.scan[state.party] = true;
      state.tracking[state.party] = 'Accepted by carrier';
      save(state); render();
    });
    var toTrack = $('bb-to-track');
    if (toTrack) toTrack.addEventListener('click', function () { state.step = 'track'; save(state); render(); });
    root.querySelectorAll('[data-track]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var v = btn.getAttribute('data-track');
        state.tracking.A = v; state.tracking.B = v;
        if (v === 'Delivered') { state.delivered.A = true; state.delivered.B = true; }
        save(state); render();
      });
    });
    var toInspect = $('bb-to-inspect');
    if (toInspect) toInspect.addEventListener('click', function () {
      state.inspectStart = new Date().toISOString();
      state.step = 'inspect';
      save(state); render();
    });
    var conf = $('bb-confirm');
    if (conf) conf.addEventListener('click', function () { state.confirmed[state.party] = true; save(state); render(); });
    var disp = $('bb-dispute');
    if (disp) disp.addEventListener('click', function () {
      state.dispute = { by: state.party, at: new Date().toISOString(), reason: 'Preview dispute: compare delivered item only against the Upfront Record.' };
      save(state); render();
    });
    var ff = $('bb-fast-forward');
    if (ff) ff.addEventListener('click', function () {
      state.inspectStart = new Date(Date.now() - 73 * 3600 * 1000).toISOString();
      state.confirmed.A = true; state.confirmed.B = true;
      save(state); render();
    });
    var toDone = $('bb-to-done');
    if (toDone) toDone.addEventListener('click', function () {
      state.completed = true;
      state.step = 'done';
      if (state.escrowHold) state.escrowHold = TrdSwapEscrow.releaseOnComplete(state.escrowHold);
      save(state); render();
    });
    function reset() {
      localStorage.removeItem(KEY);
      state = defaultState();
      render();
    }
    var r1 = $('bb-reset'); if (r1) r1.addEventListener('click', reset);
    var r2 = $('bb-reset-inline'); if (r2) r2.addEventListener('click', reset);
  }

  var params = new URLSearchParams(location.search);
  if (params.get('demo') === 'tier1' || params.get('demo') === 'tier2') {
    if (!member()) localStorage.setItem(MEMBER, JSON.stringify({ name: 'Preview Owner', email: 'preview@therubberduck.net', handle: 'TheRubberDuck79', zip: '33101', verified: true }));
    applyDemo(params.get('demo'));
    state.step = params.get('step') || 'upfront';
    save(state);
  } else if (params.get('step')) {
    state.step = params.get('step');
  }
  render();
})();
