/* Shared visitor and pop-up guard for the subscriber Vault preview. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.trdPopupGuard) return;
  var VISITS = 'trd-popup-visits-v1';
  var NEWS = 'trd-newsletter-v1';
  var IDLE = 30 * 60 * 1000;
  var SUB = 'https://therubberduck78.substack.com/subscribe';
  var memory = {};

  function get(k, fallback) {
    try {
      if (Object.prototype.hasOwnProperty.call(memory, k)) return memory[k];
      var raw = localStorage.getItem(k);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { memory[k] = v; }
  }
  function subscriber() {
    var s = get('trd-vault-v1', null);
    if (s && s.account) return true;
    try { return !!(W.trdVault && W.trdVault.getState().account); } catch (e) { return false; }
  }
  function floating() {
    try { return !!(W.trdFloat && W.trdFloat.active && W.trdFloat.active()); } catch (e) { return false; }
  }
  function blocked() {
    if (floating()) return true;
    try { if (W.trdTapeAccess && W.trdTapeAccess.promptOpen()) return true; } catch (e) {}
    if (D.querySelector('dialog[open]')) return true;
    var drawers = D.querySelectorAll('.trd-vdrawer:not([hidden]),[aria-modal="true"]');
    for (var i = 0; i < drawers.length; i++) {
      var el = drawers[i], cs = getComputedStyle(el);
      if (!el.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length) return true;
    }
    return false;
  }

  /* One visit spans page reloads, navigation and tabs; it ends after 30 minutes of inactivity. */
  var initial = get(VISITS, null);
  var now = Date.now();
  if (!initial || !initial.count || !initial.last || now - initial.last >= IDLE) {
    initial = {
      count: (initial && Number(initial.count) || 0) + 1,
      id: String(now) + '-' + Math.random().toString(36).slice(2),
      started: now,
      last: now,
      popup: null
    };
  } else {
    initial.last = now;
  }
  set(VISITS, initial);

  function visit() { return get(VISITS, null) || initial; }
  var lastTouch = now;
  function touch() {
    var t = Date.now();
    if (t - lastTouch < 1000) return;
    lastTouch = t;
    var v = visit();
    if (t - v.last >= IDLE) return;
    v.last = t;
    set(VISITS, v);
  }
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (name) {
    W.addEventListener(name, touch, { passive: true, capture: true });
  });
  W.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    var v = visit(), t = Date.now();
    if (t - v.last >= IDLE) {
      v = { count: (Number(v.count) || 0) + 1, id: String(t) + '-' + Math.random().toString(36).slice(2), started: t, last: t, popup: null };
      set(VISITS, v);
      location.reload();
    } else touch();
  });

  var news = get(NEWS, null);
  if (!news) {
    var legacy = '';
    try { legacy = localStorage.getItem('trd-signup-pop') || ''; } catch (e) {}
    news = { signedUp: false, dismissals: legacy ? 1 : 0, legacyUntil: legacy ? (parseInt(legacy, 10) || 0) + 14 * 864e5 : 0 };
    set(NEWS, news);
  }
  function newsletter() { return get(NEWS, null) || news; }
  function newsletterAllowed() {
    var n = newsletter();
    return !subscriber() && visit().count >= 3 && !n.signedUp && (Number(n.dismissals) || 0) < 2;
  }
  function welcomeRemembered() {
    try { return !!(localStorage.getItem('trd-welcome-choice') || localStorage.getItem('trd-welcome-shown')); } catch (e) { return false; }
  }
  var memoryWelcome = false;
  function welcomeAllowed() {
    var v = visit();
    var reset = false;
    try { reset = localStorage.getItem('trd-welcome-reset') === '1'; } catch (e) {}
    return !subscriber() && !memoryWelcome && !welcomeRemembered() && (v.count === 1 || reset);
  }
  function claim(kind) {
    if (subscriber()) return false;
    var v = visit();
    if (v.popup || blocked()) return false;
    if (kind === 'welcome') {
      if (!welcomeAllowed()) return false;
    } else if (kind === 'newsletter') {
      if (!newsletterAllowed()) return false;
    } else return false;
    v.popup = kind;
    v.last = Date.now();
    set(VISITS, v);
    if (kind === 'welcome') {
      memoryWelcome = true;
      try {
        localStorage.setItem('trd-welcome-shown', '1');
        localStorage.removeItem('trd-welcome-reset');
      } catch (e) {}
    }
    D.dispatchEvent(new CustomEvent('trd:popup-change'));
    return true;
  }
  function used() { return !!visit().popup; }

  function dismissNewsletter() {
    var n = newsletter();
    if (n.signedUp || subscriber()) return;
    n.dismissals = (Number(n.dismissals) || 0) + 1;
    set(NEWS, n);
  }
  function markNewsletter() {
    var n = newsletter();
    n.signedUp = true;
    set(NEWS, n);
    D.dispatchEvent(new CustomEvent('trd:newsletter-change'));
  }
  function validEmail(addr) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(addr); }
  function subUrl(addr) {
    return SUB + '?email=' + encodeURIComponent(addr) + '&utm_source=therubberduck.net&utm_medium=popup';
  }
  function signup(addr) {
    addr = String(addr || '').trim();
    if (!validEmail(addr)) return { valid: false, opened: false };
    var url = subUrl(addr), win = null;
    try { win = W.open(url, '_blank'); if (win) win.opener = null; } catch (e) { win = null; }
    try {
      var title = 'Form: Substack signup handed off (' + location.pathname + ')';
      if (W.trdTrack) W.trdTrack('event/form/substack-handoff', title, 0);
      else if (W.goatcounter && W.goatcounter.count) W.goatcounter.count({ path: 'event/form/substack-handoff', title: title, event: true });
    } catch (e) {}
    markNewsletter();
    return { valid: true, opened: !!win, url: url };
  }

  /* Remember newsletter signups made through other forms on the site. */
  W.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || f.tagName !== 'FORM' || f.id === 'trd-welcome-email-form' || (f.closest && f.closest('#trd-signup'))) return;
    var action = f.getAttribute('action') || '';
    var newsletterForm = /therubberduck78\.substack\.com\/subscribe/.test(action);
    var scripture = f.closest && f.closest('.es-form-col');
    if (scripture) {
      var cb = D.getElementById('es-opt-sauce') || D.getElementById('join-opt-sauce');
      newsletterForm = !!(cb && cb.checked);
    }
    if (!newsletterForm) return;
    var input = f.querySelector('input[type="email"],input[name="email"],input[name="fields[email]"]');
    var addr = input ? String(input.value || '').trim() : '';
    if (validEmail(addr)) markNewsletter();
  }, true);

  W.trdPopupGuard = {
    visit: visit,
    subscriber: subscriber,
    floating: floating,
    blocked: blocked,
    claim: claim,
    used: used,
    welcomeAllowed: welcomeAllowed,
    newsletterAllowed: newsletterAllowed,
    newsletter: newsletter,
    dismissNewsletter: dismissNewsletter,
    signup: signup,
    subUrl: subUrl,
    resetWelcome: function () {
      memoryWelcome = false;
      try {
        localStorage.removeItem('trd-welcome-choice');
        localStorage.removeItem('trd-welcome-shown');
        localStorage.setItem('trd-welcome-reset', '1');
      } catch (e) {}
    }
  };
  D.dispatchEvent(new CustomEvent('trd:popup-guard-ready'));
})();
