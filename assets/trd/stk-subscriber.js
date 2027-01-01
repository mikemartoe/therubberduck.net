/* Subscriber-only cassette ordering (preview). Orders live in the vault settings. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.trdTapeAccess) return;
  var KEY = 'trd-vault-v1';
  var lang = (D.documentElement.lang || 'en').toLowerCase().split('-')[0];
  var words = {
    en: ['Subscribers can stack their tapes their way.', 'Start your free 30 days.', 'Close', 'Tape stacking is turned off in your vault.'],
    es: ['Los suscriptores pueden ordenar sus cintas a su manera.', 'Empieza tus 30 días gratis.', 'Cerrar', 'La organización de cintas está desactivada en tu bóveda.'],
    fr: ['Les abonnés peuvent ranger leurs cassettes à leur façon.', 'Commencez vos 30 jours gratuits.', 'Fermer', 'Le classement des cassettes est désactivé dans votre coffre.'],
    de: ['Abonnenten können ihre Kassetten selbst anordnen.', 'Starte deine 30 kostenlosen Tage.', 'Schließen', 'Das Anordnen ist in deinem Tresor deaktiviert.'],
    nl: ['Abonnees kunnen hun bandjes zelf ordenen.', 'Start je gratis 30 dagen.', 'Sluiten', 'Het ordenen is uitgeschakeld in je kluis.'],
    'pt': ['Assinantes podem organizar suas fitas do seu jeito.', 'Comece seus 30 dias grátis.', 'Fechar', 'A organização das fitas está desativada no seu cofre.'],
    ja: ['有料会員はテープを好きな順に並べ替えられます。', '30日間の無料体験を始める。', '閉じる', 'テープの並べ替えは保管庫でオフになっています。'],
    ar: ['يمكن للمشتركين ترتيب أشرطتهم بالطريقة التي يريدونها.', 'ابدأ فترة الـ30 يومًا المجانية.', 'إغلاق', 'ترتيب الأشرطة متوقف في خزنتك.']
  };
  var T = words[lang] || words.en;

  function read() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; }
  }
  function subscriber() {
    var a = read().account;
    return !!(a && (a.tierId === 'vault-999' || a.tierId === 'vault-1999'));
  }
  function canEdit() {
    var s = read().settings || {};
    return subscriber() && s.stackTapes !== false;
  }
  function get(kind) {
    if (!canEdit()) return null;
    var o = (read().settings || {}).tapeOrder;
    return o && Array.isArray(o[kind]) ? o[kind].slice() : null;
  }
  function save(kind, order, defaults) {
    if (!canEdit()) return false;
    var latest = read();
    latest.settings = latest.settings || {};
    var orders = Object.assign({}, latest.settings.tapeOrder || {});
    if (order.join() === defaults.join()) orders[kind] = null;
    else {
      /* Keep tapes that exist on another homepage (for example, English has one more tape). */
      var next = order.slice(), previous = orders[kind];
      if (Array.isArray(previous)) {
        previous.forEach(function (k, i) {
          if (defaults.indexOf(k) >= 0) return;
          var before = null;
          for (var j = i + 1; j < previous.length; j++) {
            if (next.indexOf(previous[j]) >= 0) { before = previous[j]; break; }
          }
          if (before) next.splice(next.indexOf(before), 0, k);
          else next.push(k);
        });
      }
      orders[kind] = next;
    }
    try {
      if (W.trdVault && W.trdVault.saveTapeSettings) {
        return W.trdVault.saveTapeSettings({ tapeOrder: orders });
      }
      latest.settings.tapeOrder = orders;
      localStorage.setItem(KEY, JSON.stringify(latest));
      return true;
    } catch (e) { return false; }
  }
  function arrange(order, defaults) {
    var out = [];
    (order || defaults).forEach(function (k) { if (defaults.indexOf(k) >= 0 && out.indexOf(k) < 0) out.push(k); });
    defaults.forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
    return out;
  }

  var css = D.createElement('style');
  css.textContent =
    '.trd-tape-hide{display:none!important}' +
    '.trd-tape-lock,.trd-tape-lock:visited{box-sizing:border-box;display:flex;align-items:center;justify-content:center;gap:4px;flex-wrap:wrap;width:100%;margin:6px 0 0;padding:6px 10px;border:1px solid rgba(227,168,43,.48);border-radius:5px;background:#0c1020;color:#fbf3e0;flex:none;font:500 12px/1.35 system-ui,-apple-system,sans-serif;letter-spacing:0;text-align:center;text-decoration:none;text-transform:none;position:relative;z-index:3;pointer-events:auto}' +
    '.trd-tape-lock b{color:#ffd97d;font-weight:700;text-decoration:underline}' +
    '.trd-tape-lock:hover,.trd-tape-lock:focus-visible{border-color:#ffd97d}' +
    '.trd-tape-lock:focus-visible{outline:2px solid #ffd97d;outline-offset:2px}' +
    '.tcase.trd-tape-free .spine,.tcase.trd-tape-free .spine *,#tower.trd-tape-free .tape a{cursor:pointer!important}' +
    '#trd-tape-prompt{box-sizing:border-box;position:fixed;z-index:9600;left:50%;top:104px;transform:translateX(-50%);width:min(410px,calc(100vw - 24px));display:flex;align-items:center;gap:10px;padding:10px 10px 10px 14px;border:1px solid #e3a82b;border-radius:10px;background:#0c1020;color:#fbf3e0;box-shadow:0 10px 30px rgba(0,0,0,.5);font:500 13px/1.4 system-ui,-apple-system,sans-serif}' +
    '#trd-tape-prompt a,#trd-tape-prompt a:visited{color:#ffd97d;font-weight:700;text-decoration:underline}' +
    '#trd-tape-prompt button{flex:none;width:30px;height:30px;border:1px solid rgba(227,168,43,.5);border-radius:50%;background:transparent;color:#ffd97d;font-size:19px;line-height:1;cursor:pointer}' +
    '@media(max-width:899px){#trd-tape-prompt{top:calc(64px + env(safe-area-inset-top,0px))}}';
  (D.head || D.documentElement).appendChild(css);

  var promptEl = null, timer = 0, watcher = 0;
  var views = [];

  function blocked() {
    try { if (W.trdFloat && W.trdFloat.active && W.trdFloat.active()) return true; } catch (e) {}
    if (W.trdVault && W.trdVault.isWelcomeOpen && W.trdVault.isWelcomeOpen()) return true;
    var found = D.querySelectorAll('dialog[open],[role="dialog"]:not([hidden]),[aria-modal="true"]');
    for (var i = 0; i < found.length; i++) {
      var el = found[i], cs = getComputedStyle(el);
      if (cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length) return true;
    }
    return false;
  }
  function hide() {
    clearTimeout(timer); clearInterval(watcher);
    timer = 0; watcher = 0;
    if (promptEl && promptEl.parentNode) promptEl.parentNode.removeChild(promptEl);
    promptEl = null;
  }
  function prompt() {
    if (subscriber() || !D.body || blocked()) { hide(); return; }
    if (!promptEl) {
      promptEl = D.createElement('div');
      promptEl.id = 'trd-tape-prompt';
      promptEl.setAttribute('role', 'status');
      promptEl.setAttribute('aria-live', 'polite');
      var p = D.createElement('div');
      p.textContent = '🔒 ' + T[0] + ' ';
      var a = D.createElement('a'); a.href = '/plans/'; a.textContent = T[1]; p.appendChild(a);
      var x = D.createElement('button'); x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', T[2]);
      x.addEventListener('click', hide);
      promptEl.appendChild(p); promptEl.appendChild(x);
      D.body.appendChild(promptEl);
      watcher = setInterval(function () { if (blocked() || subscriber()) hide(); }, 150);
    }
    clearTimeout(timer);
    timer = setTimeout(hide, 5500);
  }

  /* A rejected drag must not open the room when the pointer is released. */
  var denied = false;
  function deny() {
    denied = true;
    prompt();
  }
  W.addEventListener('click', function (e) {
    if (!denied) return;
    var el = e.target;
    if (el && el.closest && el.closest('.tc-tapes .spine,#rack .tape')) {
      e.preventDefault(); e.stopImmediatePropagation();
    }
    denied = false;
  }, true);
  W.addEventListener('pointerdown', function () { denied = false; }, true);

  function register(v) {
    /* v: {cases, bar, tab, reset, blockedCases, lockParent, lockBefore, apply, resetUi} */
    var link = D.createElement('a');
    link.className = 'trd-tape-lock';
    link.href = '/plans/';
    if (v.before) v.before.parentNode.insertBefore(link, v.before);
    else v.parent.appendChild(link);

    function placeLink() {
      if (!v.homeCases) return;
      var cs = v.cases, target = cs[0].parentNode, cap = target.querySelector(':scope > .tc-cap');
      if (cs.length > 1 && cs[1].getClientRects().length && cs[1].parentNode.getClientRects().length) {
        target = cs[1].parentNode;
        cap = target.querySelector(':scope > .tc-cap');
        if (!cap && cs[1].nextElementSibling === link) return;
        if (!cap) { cs[1].insertAdjacentElement('afterend', link); return; }
      }
      if (cap) {
        if (link.nextElementSibling !== cap || link.parentNode !== target) target.insertBefore(link, cap);
      } else if (cs[0].nextElementSibling !== link) {
        cs[0].insertAdjacentElement('afterend', link);
      }
    }
    function ui() {
      placeLink();
      var sub = subscriber(), edit = canEdit();
      v.cases.forEach(function (c) { if (c) c.classList.toggle('trd-tape-free', !edit); });
      link.hidden = edit;
      link.style.display = edit ? 'none' : '';
      if (v.bar) v.bar.classList.toggle('trd-tape-hide', !edit);
      else {
        if (v.tab) v.tab.classList.toggle('trd-tape-hide', !edit);
        if (v.reset && !edit) v.reset.hidden = true;
      }
      if (!edit) {
        link.textContent = '';
        if (sub) {
          link.href = '/vault/#stack-my-tapes';
          link.textContent = T[3];
        } else {
          link.href = '/plans/';
          link.appendChild(D.createTextNode('🔒 ' + T[0]));
          var b = D.createElement('b'); b.textContent = T[1]; link.appendChild(b);
        }
        if (v.resetUi) v.resetUi();
      }
    }
    W.addEventListener('resize', placeLink);
    var last = signature();
    function sync() {
      var now = signature();
      if (now === last) return;
      last = now;
      ui();
      if (v.apply) v.apply();
      if (subscriber()) hide();
    }
    views.push({ ui: ui, sync: sync });
    ui();
    try {
      if (canEdit() && new URLSearchParams(location.search).get('stack') === '1') {
        v.tab.click();
        var first = v.cases[0];
        if (first) setTimeout(function () { first.scrollIntoView({ block: 'start' }); }, 300);
      }
    } catch (e) {}
  }
  function signature() {
    var s = read();
    return JSON.stringify([subscriber(), (s.settings || {}).stackTapes !== false, (s.settings || {}).tapeOrder || null]);
  }
  function syncAll() { views.forEach(function (v) { v.sync(); }); }
  W.addEventListener('storage', function (e) { if (!e.key || e.key === KEY) syncAll(); });
  W.addEventListener('pageshow', function (e) { if (e.persisted) syncAll(); });
  D.addEventListener('trd:vault-change', syncAll);

  W.trdTapeAccess = {
    subscriber: subscriber, canEdit: canEdit, get: get, save: save, arrange: arrange,
    register: register, prompt: prompt, deny: deny, hide: hide,
    promptOpen: function () { return !!promptEl; }
  };
})();
