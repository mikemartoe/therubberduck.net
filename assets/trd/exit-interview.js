/* Visitor Debriefing / Exit Interview for therubberduck.net (Duck approved, Dec 26, 2026).
   Form TRD-EXIT-01. Loaded by suggest.js so it rides with the Suggestion Box.
   Shows once per visitor, on exit intent, and can be reopened from the Suggestion Box card.
   Submissions post to the same-origin Worker at /api/exit (workers/trd-exit/).
   Force it with ?debrief=1. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.trdExitInterview) return;
  var KEY = 'trd-exit-01';
  var ENDPOINT = '/api/exit';
  if (typeof W.TRD_EXIT_ENDPOINT === 'string') ENDPOINT = W.TRD_EXIT_ENDPOINT;
  var TIMEOUT_MS = 12000;
  var sending = false;
  var path = location.pathname || '/';
  if (/^\/(swap-shop|store|gear|christmas|offline|404)/.test(path) || /^\/(workers|tools)\//.test(path)) return;

  var forced = /(?:\?|&)debrief=1(?:&|$)/.test(location.search);
  var started = Date.now();
  var shown = false;
  var openedBy = '';
  var root = null;

  function seen() {
    try { return localStorage.getItem(KEY) === 'done'; } catch (e) { return false; }
  }
  function mark() {
    try { localStorage.setItem(KEY, 'done'); } catch (e) {}
  }
  function blocked() {
    if (D.querySelector('dialog[open]')) return true;
    if (D.querySelector('.trs-dlg[open]')) return true;
    return false;
  }

  function css() {
    if (D.getElementById('trd-exit-css')) return;
    var s = D.createElement('style');
    s.id = 'trd-exit-css';
    s.textContent = [
      '#trd-exit{position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:28px 16px 16px;background:rgba(8,12,28,.74);font-family:"EB Garamond",Georgia,"Times New Roman",serif;color:#F6F1E4}',
      '#trd-exit[hidden]{display:none}',
      '#trd-exit .xe-card{position:relative;width:min(560px,100%);max-height:calc(100vh - 36px);overflow:auto;background:linear-gradient(180deg,#1C2444 0%,#151B33 42%,#0C1020 100%);border:1px solid #D0AF6C;box-shadow:0 0 0 4px #0C1020,0 0 0 5px #D0AF6C,0 24px 60px rgba(0,0,0,.55);color:#F6F1E4}',
      '#trd-exit .xe-banner{display:flex;justify-content:space-between;gap:8px;background:#D0AF6C;color:#0C1020;font-family:Cinzel,"Times New Roman",serif;font-weight:700;letter-spacing:.16em;text-transform:uppercase;font-size:11px;padding:6px 14px}',
      '#trd-exit .xe-head{padding:14px 46px 8px 22px;text-align:center;position:relative}',
      '#trd-exit .xe-kicker{margin:0;font-family:Cinzel,"Times New Roman",serif;font-size:11px;letter-spacing:.22em;color:#D0AF6C;text-transform:uppercase}',
      '#trd-exit h2{margin:4px 0 0;font-family:Cinzel,"Times New Roman",serif;font-weight:700;font-size:26px;letter-spacing:.08em;line-height:1.15;color:#F6F1E4}',
      '#trd-exit .xe-sub{margin:4px 0 0;font-size:15px;color:#E4C98A;font-style:italic}',
      '#trd-exit .xe-meta{margin:6px 0 0;font-family:Cinzel,"Times New Roman",serif;font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#C9C0A8}',
      '#trd-exit .xe-x{position:absolute;top:8px;right:10px;width:36px;height:36px;border:1px solid #D0AF6C;background:transparent;color:#E4C98A;font-size:22px;line-height:1;cursor:pointer;outline:none}#trd-exit .xe-x:focus-visible{outline:2px solid #E4C98A;outline-offset:2px}',
      '#trd-exit .xe-rule{height:1px;margin:8px 22px 0;background:linear-gradient(90deg,transparent,#D0AF6C,transparent)}',
      '#trd-exit .xe-body{padding:10px 22px 8px}',
      '#trd-exit .xe-sec{margin:0 0 10px}',
      '#trd-exit h3{margin:0 0 6px;font-family:Cinzel,"Times New Roman",serif;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#E4C98A}',
      '#trd-exit h3 b{color:#D0AF6C;margin-right:6px}',
      '#trd-exit .xe-q{margin:0 0 6px;font-size:16px}',
      '#trd-exit .xe-pills{display:flex;flex-wrap:wrap;gap:6px}',
      '#trd-exit .xe-pill{appearance:none;border:1px solid #D0AF6C;background:rgba(12,16,32,.55);color:#F6F1E4;font-family:"EB Garamond",Georgia,serif;font-size:14px;line-height:1.2;padding:6px 10px;cursor:pointer;border-radius:2px}',
      '#trd-exit .xe-pill[aria-pressed="true"]{background:#D0AF6C;color:#0C1020;font-weight:700}',
      '#trd-exit .xe-found{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px}',
      '#trd-exit .xe-found .xe-pill{text-align:center}',
      '#trd-exit .xe-stars{display:flex;gap:4px;align-items:center;margin:2px 0 6px}',
      '#trd-exit .xe-star{appearance:none;background:transparent;border:0;color:#6d7390;font-size:28px;line-height:1;cursor:pointer;padding:0 2px}',
      '#trd-exit .xe-star.on{color:#E4C98A}',
      '#trd-exit .xe-starlab{margin-left:6px;font-size:14px;color:#C9C0A8;font-style:italic}',
      '#trd-exit label.xe-f{display:block;margin:6px 0 0}',
      '#trd-exit label.xe-f span{display:block;font-family:Cinzel,"Times New Roman",serif;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#D0AF6C;margin-bottom:3px}',
      '#trd-exit textarea,#trd-exit input[type=text]{width:100%;background:#0C1020;color:#F6F1E4;border:1px solid #D0AF6C;font-family:"EB Garamond",Georgia,serif;font-size:15px;padding:7px 9px;border-radius:2px;box-sizing:border-box}',
      '#trd-exit textarea{min-height:58px;resize:none}',
      '#trd-exit .xe-check{display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-size:14px}',
      '#trd-exit .xe-check input{margin-top:3px;accent-color:#D0AF6C;width:16px;height:16px}',
      '#trd-exit .xe-actions{display:flex;gap:8px;align-items:center;padding:8px 22px 14px;border-top:1px solid rgba(208,175,108,.35)}',
      '#trd-exit .xe-btn{appearance:none;cursor:pointer;font-family:Cinzel,"Times New Roman",serif;letter-spacing:.1em;text-transform:uppercase;font-size:12px;font-weight:700;padding:10px 12px;border-radius:2px}',
      '#trd-exit .xe-primary{flex:1;background:#D0AF6C;color:#0C1020;border:1px solid #E4C98A}',
      '#trd-exit .xe-primary:disabled{opacity:.7;cursor:wait}',
      '#trd-exit .xe-ghost{background:transparent;color:#E4C98A;border:1px solid #D0AF6C}',
      '#trd-exit .xe-msg{margin:0;padding:0 22px 10px;font-size:14px;color:#E4C98A;text-align:center}',
      '#trd-exit .xe-msg.is-error{color:#F6F1E4}',
      '#trd-exit .xe-msg:empty{display:none}',
      '#trd-exit .xe-done{display:none;padding:28px 24px 22px;text-align:center}',
      '#trd-exit.is-done .xe-body,#trd-exit.is-done .xe-actions,#trd-exit.is-done .xe-rule,#trd-exit.is-done .xe-msg{display:none}',
      '#trd-exit.is-done .xe-done{display:block}',
      '#trd-exit .xe-stamp{display:inline-block;border:2px solid #D0AF6C;color:#E4C98A;font-family:Cinzel,"Times New Roman",serif;letter-spacing:.2em;font-size:12px;padding:4px 10px;margin-bottom:12px}',
      '#trd-exit .xe-done h2{font-size:24px}',
      '#trd-exit .xe-done p{margin:8px 0 16px;font-size:16px;color:#E4C98A;font-style:italic}',
      '#trd-exit .xe-hp{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}',
      '@media (max-width:480px){#trd-exit{padding:12px 8px;align-items:center}#trd-exit .xe-card{max-height:calc(100vh - 20px)}#trd-exit .xe-banner{font-size:9px;letter-spacing:.1em;padding:4px 8px}#trd-exit .xe-head{padding:8px 42px 4px 12px}#trd-exit h2{font-size:18px}#trd-exit .xe-body{padding:6px 12px 2px}#trd-exit .xe-pill{font-size:12.5px;padding:5px 7px}#trd-exit textarea{min-height:40px}#trd-exit .xe-actions{padding:6px 12px 8px}#trd-exit .xe-btn{padding:8px 10px;font-size:11px}}'
    ].join('');
    D.head.appendChild(s);
  }

  function pillGroup(name, labels) {
    return '<div class="xe-pills' + (name === 'found' ? ' xe-found' : '') + '" data-group="' + name + '" role="group">' +
      labels.map(function (t) { return '<button class="xe-pill" type="button" aria-pressed="false">' + t + '</button>'; }).join('') +
      '</div>';
  }

  function build() {
    if (root) return root;
    css();
    root = D.createElement('div');
    root.id = 'trd-exit';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'trd-exit-title');
    root.innerHTML =
      '<form class="xe-card" novalidate>' +
        '<div class="xe-banner"><span>Declassified</span><span>Form TRD-EXIT-01</span><span>Visitor copy</span></div>' +
        '<div class="xe-head">' +
          '<button class="xe-x" type="button" aria-label="Skip and exit">×</button>' +
          '<p class="xe-kicker">therubberduck.net · voluntary</p>' +
          '<h2 id="trd-exit-title">Visitor Debriefing</h2>' +
          '<p class="xe-sub">Exit Interview · under 20 seconds</p>' +
          '<p class="xe-meta">Shown once · Skip anytime</p>' +
        '</div>' +
        '<div class="xe-rule"></div>' +
        '<div class="xe-body">' +
          '<section class="xe-sec"><h3><b>01</b> Quick debriefing</h3>' +
            '<p class="xe-q">What brought you in today?</p>' +
            pillGroup('brought', ['Q-drop Ledger', 'Videos / Docs', 'Red Pill Album', 'Newsroom / THE SIGNAL', 'Merch &amp; Exchange Mall', 'Just Exploring']) +
            '<p class="xe-q" style="margin-top:8px">Did you find what you came for?</p>' +
            pillGroup('found', ['Yes', 'Mostly', 'Couldn’t find it']) +
          '</section>' +
          '<section class="xe-sec"><h3><b>02</b> Leave a review</h3>' +
            '<div class="xe-stars" role="radiogroup" aria-label="Star rating">' +
              [1,2,3,4,5].map(function (n) { return '<button class="xe-star" type="button" data-n="' + n + '" aria-label="' + n + ' star' + (n > 1 ? 's' : '') + '">★</button>'; }).join('') +
              '<span class="xe-starlab">Optional</span>' +
            '</div>' +
            '<label class="xe-f"><span>Would you recommend therubberduck.net?</span><textarea name="review" maxlength="280" placeholder="Drop a quick quote we can share (optional)"></textarea></label>' +
            '<label class="xe-f"><span>Display name or handle (optional)</span><input name="name" type="text" maxlength="60" placeholder="How you’d like to be credited"></label>' +
            '<label class="xe-check"><input name="public_ok" type="checkbox"> <span>OK to share my review publicly</span></label>' +
            '<label class="xe-hp" aria-hidden="true">Leave this empty<input name="_honey" type="text" tabindex="-1" autocomplete="off"></label>' +
          '</section>' +
        '</div>' +
        '<p class="xe-msg" role="alert"></p>' +
        '<div class="xe-actions">' +
          '<button class="xe-btn xe-ghost xe-skip" type="button">Skip &amp; Exit</button>' +
          '<button class="xe-btn xe-primary xe-send" type="submit">Submit debriefing</button>' +
        '</div>' +
        '<div class="xe-done"><div class="xe-stamp">Logged</div><h2>Debriefing Logged</h2><p>Thank You, Patriot</p><button class="xe-btn xe-primary xe-close" type="button" style="min-width:160px">Close</button></div>' +
      '</form>';
    D.body.appendChild(root);

    root.addEventListener('click', function (e) {
      var pill = e.target.closest('.xe-pill');
      if (pill) {
        var group = pill.parentNode;
        group.querySelectorAll('.xe-pill').forEach(function (b) { b.setAttribute('aria-pressed', b === pill ? 'true' : 'false'); });
        return;
      }
      var star = e.target.closest('.xe-star');
      if (star) {
        var n = +star.getAttribute('data-n');
        root.querySelectorAll('.xe-star').forEach(function (s) { s.classList.toggle('on', +s.getAttribute('data-n') <= n); });
        root.querySelector('.xe-starlab').textContent = n + ' of 5';
        root.setAttribute('data-rating', String(n));
      }
    });
    root.querySelector('.xe-x').addEventListener('click', hide);
    root.querySelector('.xe-skip').addEventListener('click', hide);
    root.querySelector('.xe-close').addEventListener('click', hide);
    root.addEventListener('click', function (e) { if (e.target === root) hide(); });
    root.querySelector('form').addEventListener('submit', submit);
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && root && !root.hidden) hide(); });
    return root;
  }

  function chosen(name) {
    var b = root.querySelector('[data-group="' + name + '"] .xe-pill[aria-pressed="true"]');
    return b ? b.textContent.trim() : '';
  }

  function show(manual) {
    if (shown && root && !root.hidden) return;
    if (!manual && (seen() || blocked())) return;
    if (!manual && Date.now() - started < 8000) return;
    build();
    root.hidden = false;
    root.classList.remove('is-done');
    shown = true;
    if (!openedBy) openedBy = forced ? 'debrief-query' : (manual ? 'button' : 'exit-intent');
    if (!manual) mark();
    try { root.querySelector('.xe-x').focus(); } catch (e) {}
  }
  function hide() {
    if (!root) return;
    root.hidden = true;
    sending = false;
    mark();
  }

  function setBusy(busy) {
    var send = root.querySelector('.xe-send');
    sending = busy;
    send.disabled = busy;
    send.textContent = busy ? 'Sending...' : 'Submit debriefing';
    root.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  function showError(text) {
    var msg = root.querySelector('.xe-msg');
    msg.classList.add('is-error');
    msg.textContent = text;
    setBusy(false);
  }

  function submit(e) {
    e.preventDefault();
    if (sending) return;
    var form = root.querySelector('form');
    var msg = root.querySelector('.xe-msg');
    if (form.elements._honey && form.elements._honey.value) { root.classList.add('is-done'); mark(); return; }
    var data = {
      type: 'exit',
      brought: chosen('brought') || '(not given)',
      found: chosen('found') || '(not given)',
      rating: root.getAttribute('data-rating') || '(not given)',
      review: (form.elements.review.value || '').trim() || '(not given)',
      name: (form.elements.name.value || '').trim() || '(not given)',
      public_ok: form.elements.public_ok.checked ? 'yes' : 'no',
      page: location.href,
      _honey: ''
    };
    try {
      if (W.trdFormContext) data.context = W.trdFormContext({ opened_by: openedBy || (forced ? 'debrief-query' : 'unknown') });
    } catch (x) {}
    msg.classList.remove('is-error');
    msg.textContent = '';
    setBusy(true);
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = W.setTimeout(function () { if (ctrl) try { ctrl.abort(); } catch (x) {} }, TIMEOUT_MS);
    var opts = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(data),
      credentials: 'same-origin'
    };
    if (ctrl) opts.signal = ctrl.signal;
    fetch(ENDPOINT, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok && (j.success === true || String(j.success) === 'true')) return j;
        throw new Error('refused');
      });
    }).then(function (j) {
      W.clearTimeout(timer);
      setBusy(false);
      root.classList.add('is-done');
      mark();
      try { if (W.trdFormSubmitEvent) W.trdFormSubmitEvent('exit', j && j.id); } catch (x) {}
      try { root.querySelector('.xe-close').focus(); } catch (x) {}
    }, function () {
      W.clearTimeout(timer);
      showError('The debriefing did not go through. Your answers are still here. Please try again, or close this card.');
    });
  }

  function addTrigger() {
    var form = D.querySelector('.trs-dlg .trs-form');
    if (!form || form.querySelector('.trs-debrief')) return;
    var b = D.createElement('button');
    b.type = 'button';
    b.className = 'trs-debrief';
    b.textContent = 'Visitor debriefing';
    b.addEventListener('click', function () {
      var dlg = D.querySelector('.trs-dlg');
      if (dlg && dlg.open && W.trdSuggest && W.trdSuggest.close) W.trdSuggest.close();
      else if (dlg && dlg.open) dlg.close();
      openedBy = 'button';
      show(true);
    });
    form.appendChild(b);
  }

  function onExit(e) {
    if (e.clientY > 8) return;
    if (e.relatedTarget || e.toElement) return;
    show(false);
  }

  function boot() {
    addTrigger();
    if (forced) { openedBy = 'debrief-query'; show(true); return; }
    if (seen()) return;
    D.addEventListener('mouseout', function (e) { openedBy = openedBy || 'exit-intent'; onExit(e); });
    var lastY = W.scrollY || 0;
    var up = 0;
    W.addEventListener('scroll', function () {
      var y = W.scrollY || 0;
      if (y < lastY) up += lastY - y; else up = 0;
      lastY = y;
      if (W.matchMedia && W.matchMedia('(pointer:coarse)').matches && y < 40 && up > 280 && Date.now() - started > 15000) { openedBy = 'scroll'; show(false); }
    }, { passive: true });
  }

  W.trdExitInterview = { show: function () { openedBy = openedBy || 'api'; show(true); }, hide: hide };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
  var mo = new MutationObserver(function () { addTrigger(); });
  mo.observe(D.documentElement, { childList: true, subtree: true });
})();
