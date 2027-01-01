/* The Rubber Duck — Subscriber Vault, Welcome Pop-up, Skins & SI-Powered Stored Search (Preview)
   Runs locally on this device while the real subscriber backend is built.
   Coordinates with signup-pop.js and DC Watch floating player so pop-ups never stack. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.trdVault) return;

  var path = location.pathname || '/';
  var isSwap = /^\/swap-shop(\/|$)/.test(path);
  var LS_STATE = 'trd-vault-v1';
  var LS_WELCOME = 'trd-welcome-choice';
  var CSS_HREF = '/assets/trd/vault.css?v=20270101declutter';

  if (!isSwap && !D.querySelector('link[href*="/assets/trd/vault.css"]')) {
    var lk = D.createElement('link');
    lk.rel = 'stylesheet';
    lk.href = CSS_HREF;
    (D.head || D.documentElement).appendChild(lk);
  }

  function defaultState() {
    return {
      account: null,
      folders: ['Inbox', 'Q Drop Research', 'Executive Orders', 'Memes & Clips', 'JFK & History'],
      items: [],
      savedSearches: [],
      searchHistory: [],
      learningQueue: [],
      settings: { skin: 'classic', textSize: 'std', reduceMotion: false }
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(LS_STATE);
      if (!raw) return defaultState();
      var s = JSON.parse(raw);
      var def = defaultState();
      return {
        account: s.account || null,
        folders: Array.isArray(s.folders) && s.folders.length ? s.folders : def.folders,
        items: Array.isArray(s.items) ? s.items : [],
        savedSearches: Array.isArray(s.savedSearches) ? s.savedSearches : [],
        searchHistory: Array.isArray(s.searchHistory) ? s.searchHistory : [],
        learningQueue: Array.isArray(s.learningQueue) ? s.learningQueue : [],
        settings: Object.assign({}, def.settings, s.settings || {})
      };
    } catch (e) { return defaultState(); }
  }

  var state = loadState();

  var writingTapes = false;
  function persist() {
    try {
      /* Keep tape settings written by another page or before this script loaded. */
      if (!writingTapes) {
        var latest = JSON.parse(localStorage.getItem(LS_STATE) || 'null');
        if (latest && latest.settings) {
          ['tapeOrder', 'stackTapes'].forEach(function (k) {
            if (Object.prototype.hasOwnProperty.call(latest.settings, k)) state.settings[k] = latest.settings[k];
          });
        }
      }
      localStorage.setItem(LS_STATE, JSON.stringify(state));
    } catch (e) {}
    try { D.dispatchEvent(new CustomEvent('trd:vault-change', { detail: state })); } catch (e) {}
    syncButtons();
    updatePillCount();
  }

  function applySettings() {
    if (isSwap) return;
    var root = D.documentElement;
    var st = state.settings || {};
    if (st.skin && st.skin !== 'classic') root.setAttribute('data-trd-skin', st.skin);
    else root.removeAttribute('data-trd-skin');
    if (st.textSize && st.textSize !== 'std') root.setAttribute('data-trd-text', st.textSize);
    else root.removeAttribute('data-trd-text');
    if (st.reduceMotion) root.setAttribute('data-trd-motion', 'reduce');
    else root.removeAttribute('data-trd-motion');
  }
  applySettings();

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function toast(msg) {
    var old = D.querySelector('.trd-vault-toast');
    if (old) old.remove();
    var t = D.createElement('div');
    t.className = 'trd-vault-toast';
    t.setAttribute('role', 'status');
    t.textContent = msg;
    D.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2600);
  }

  function hashPassword(pw) {
    var str = 'trd-vault-preview::' + String(pw || '');
    if (W.crypto && W.crypto.subtle && W.TextEncoder) {
      return W.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
        return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      });
    }
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Promise.resolve('fnv-' + (h >>> 0).toString(16));
  }

  function tierMeta(tierId, billing) {
    var cfg = W.TRD_PLANS_CONFIG && W.TRD_PLANS_CONFIG.tiers;
    var found = null;
    if (cfg) {
      for (var i = 0; i < cfg.length; i++) if (cfg[i].id === tierId) { found = cfg[i]; break; }
    }
    if (!found) {
      var fb = {
        'vault-999': { id: 'vault-999', name: 'Vault + Exchange', monthlyPrice: '$9.99', annualPrice: '$99', siUnlimited: false, featuredListings: false },
        'vault-1999': { id: 'vault-1999', name: 'Patriot Pro', monthlyPrice: '$19.99', annualPrice: '$199', siUnlimited: true, featuredListings: true }
      };
      found = fb[tierId] || fb['vault-999'];
    }
    var isAnnual = billing === 'annual';
    return Object.assign({}, found, {
      priceLabel: isAnnual ? (found.annualPrice + '/yr') : (found.monthlyPrice + '/mo')
    });
  }

  function defaultFolderForKind(kind) {
    if (kind === 'drop') return 'Q Drop Research';
    if (kind === 'eo') return 'Executive Orders';
    if (kind === 'meme' || kind === 'video') return 'Memes & Clips';
    return 'Inbox';
  }

  function itemKey(kind, id, url) {
    return String(kind || 'page') + ':' + String(id || url || location.pathname);
  }
  function hasItem(key) {
    return state.items.some(function (it) { return it.key === key; });
  }

  function subscribed() {
    if (W.trdPopupGuard) return W.trdPopupGuard.subscriber();
    try {
      var current = JSON.parse(localStorage.getItem(LS_STATE) || 'null');
      return !!(state.account || (current && current.account));
    } catch (e) { return !!state.account; }
  }
  function lockHtml(kind) {
    return '<span aria-hidden="true">🔒 </span>' + (kind === 'search' ? 'Search history is for subscribers.' : 'Vault is for subscribers.') +
      ' <a href="/plans/">Start your free 30 days.</a>';
  }
  function inlineLock(button) {
    var next = button.nextElementSibling;
    if (!next || !next.classList.contains('trd-inline-lock')) {
      var note = D.createElement('span');
      note.className = 'trd-inline-lock trd-save-lock';
      note.setAttribute('role', 'status');
      note.innerHTML = lockHtml('vault');
      note.addEventListener('click', function (e) { e.stopPropagation(); });
      button.insertAdjacentElement('afterend', note);
    }
    button.setAttribute('aria-expanded', 'true');
  }

  function saveItem(opts) {
    if (!subscribed()) return false;
    var kind = opts.kind || 'page';
    var url = opts.url || opts.page || location.href;
    var id = opts.id || url;
    var key = itemKey(kind, id, url);
    if (hasItem(key)) return false;
    var folder = opts.folder || defaultFolderForKind(kind);
    if (state.folders.indexOf(folder) === -1) state.folders.push(folder);
    state.items.unshift({
      id: String(id),
      key: key,
      kind: kind,
      title: String(opts.title || opts.text || opts.label || D.title || 'Saved item').slice(0, 180),
      url: url,
      thumb: opts.thumb || '',
      folder: folder,
      tags: Array.isArray(opts.tags) ? opts.tags : [kind === 'drop' ? 'q-drop' : kind],
      note: opts.note || '',
      savedAt: Date.now()
    });
    persist();
    toast('Saved to your Vault (' + folder + ')');
    return true;
  }

  function removeItem(key) {
    var before = state.items.length;
    state.items = state.items.filter(function (it) { return it.key !== key; });
    if (state.items.length !== before) {
      persist();
      toast('Removed from Vault');
      return true;
    }
    return false;
  }

  function updateItem(key, patch) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].key === key) { Object.assign(state.items[i], patch); persist(); return state.items[i]; }
    }
    return null;
  }

  function addFolder(name) {
    var clean = String(name || '').trim().slice(0, 40);
    if (!clean) return false;
    if (state.folders.indexOf(clean) === -1) { state.folders.push(clean); persist(); }
    return true;
  }

  function recordSearch(q, total) {
    if (!subscribed()) return;
    var clean = String(q || '').trim();
    if (clean.length < 2) return;
    var now = Date.now();
    state.searchHistory = state.searchHistory.filter(function (x) { return x.q.toLowerCase() !== clean.toLowerCase(); });
    state.searchHistory.unshift({ q: clean, total: typeof total === 'number' ? total : null, at: now });
    if (state.searchHistory.length > 50) state.searchHistory.length = 50;
    if (state.account && total === 0) {
      flagLearning(clean, 'Zero archive hits — queued for SI-Powered Stored Search to learn & add', true);
    } else {
      persist();
    }
  }

  function togglePinSearch(q) {
    if (!subscribed()) return false;
    var clean = String(q || '').trim();
    if (!clean) return false;
    var idx = -1;
    for (var i = 0; i < state.savedSearches.length; i++) {
      if (state.savedSearches[i].q.toLowerCase() === clean.toLowerCase()) { idx = i; break; }
    }
    if (idx >= 0) { state.savedSearches.splice(idx, 1); persist(); toast('Removed stored search'); return false; }
    state.savedSearches.unshift({ q: clean, pinned: true, lastRun: Date.now() });
    persist();
    toast('Saved to SI-Powered Stored Search');
    return true;
  }

  function isPinnedSearch(q) {
    var low = String(q || '').trim().toLowerCase();
    return state.savedSearches.some(function (x) { return x.q.toLowerCase() === low; });
  }

  function flagLearning(q, reason, silent) {
    if (!subscribed()) return;
    var clean = String(q || '').trim();
    if (!clean) return;
    var exists = state.learningQueue.some(function (x) { return x.q.toLowerCase() === clean.toLowerCase(); });
    if (!exists) {
      state.learningQueue.unshift({
        q: clean,
        reason: reason || 'Queued for Superintelligence to learn & add sources',
        at: Date.now(),
        status: 'Queued (Preview)'
      });
      if (state.learningQueue.length > 30) state.learningQueue.length = 30;
    }
    persist();
    if (!silent) toast('Queued for SI to learn: "' + clean + '"');
  }

  var VAULT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="12" cy="12" r="3.2"/><path d="M12 8.8V7M12 17v-1.8M8.8 12H7M17 12h-1.8"/></svg>';
  var BOOKMARK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>';

  function makeSaveBtn(opts) {
    var key = itemKey(opts.kind, opts.id, opts.url || opts.page);
    var b = D.createElement('button');
    b.type = 'button';
    b.className = 'trd-save-vault-btn';
    b.setAttribute('data-trd-vault-key', key);
    function paint() {
      var saved = hasItem(key);
      b.classList.toggle('is-saved', saved);
      b.setAttribute('aria-pressed', saved ? 'true' : 'false');
      b.innerHTML = BOOKMARK_ICON + '<span>' + (saved ? 'Saved in Vault' : 'Save to Vault') + '</span>';
    }
    paint();
    b.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      if (!subscribed()) { inlineLock(b); return; }
      if (hasItem(key)) removeItem(key);
      else saveItem(opts);
      paint();
    });
    return b;
  }

  function syncButtons() {
    var btns = D.querySelectorAll('.trd-save-vault-btn[data-trd-vault-key]');
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var key = b.getAttribute('data-trd-vault-key');
      var saved = hasItem(key);
      b.classList.toggle('is-saved', saved);
      b.setAttribute('aria-pressed', saved ? 'true' : 'false');
      var sp = b.querySelector('span');
      if (sp) sp.textContent = saved ? 'Saved in Vault' : 'Save to Vault';
    }
  }

  /* ---- Welcome Pop-up (first-time visitors, never stacks with newsletter or DC Watch float) ---- */
  function sharedGuard() { return W.trdPopupGuard || null; }
  (function loadGuard() {
    if (W.trdPopupGuard || D.querySelector('script[data-trd-popup-guard]')) return;
    var g = D.createElement('script');
    g.src = '/assets/trd/popup-guard.js?v=20270101quiet';
    g.setAttribute('data-trd-popup-guard', '');
    g.setAttribute('data-trd-keep', '');
    (D.head || D.documentElement).appendChild(g);
  })();

  var welcomeDlg = null;
  var welcomeOpen = false;

  function floatActive() {
    try { return !!(W.trdFloat && W.trdFloat.active && W.trdFloat.active()); } catch (e) { return false; }
  }
  function otherDlgOpen() {
    var m = D.getElementById('mission-dlg');
    if (m && (m.open || m.hasAttribute('open'))) return true;
    var s = D.getElementById('trd-signup') || D.getElementById('trd-signup-dlg');
    if (s && (s.open || s.hasAttribute('open'))) return true;
    return false;
  }
  function forcedWelcome() {
    try { return new URLSearchParams(location.search).get('trd_welcome') === '1'; } catch (e) { return false; }
  }
  function welcomeRemembered() {
    if (forcedWelcome()) return false;
    try { return !!localStorage.getItem(LS_WELCOME); } catch (e) { return false; }
  }
  function rememberWelcome(choice) {
    if (forcedWelcome()) return;
    try { localStorage.setItem(LS_WELCOME, choice); } catch (e) {}
  }

  function buildWelcome() {
    if (welcomeDlg) return welcomeDlg;
    welcomeDlg = D.createElement('dialog');
    welcomeDlg.id = 'trd-welcome-dlg';
    welcomeDlg.setAttribute('aria-labelledby', 'trd-wlc-h');
    welcomeDlg.innerHTML =
      '<div class="trd-wlc-card">' +
        '<button type="button" class="trd-wlc-x" aria-label="Close">&times;</button>' +
        '<div class="trd-wlc-grid">' +
          '<div class="trd-wlc-visual">' +
            '<img class="trd-wlc-duck" src="/assets/trd/img/signup-duck.webp" alt="The Rubber Duck">' +
            '<div class="trd-wlc-thumbs" aria-hidden="true">' +
              '<img src="/images/brand/room-q-drop-ledger-20261219.jpg" alt="">' +
              '<img src="/images/brand/room-memes-20261219.jpg" alt="">' +
              '<img src="/assets/trd/img/share-videos.jpg" alt="">' +
              '<img src="/images/brand/room-pdfs-20261219.jpg" alt="">' +
            '</div>' +
          '</div>' +
          '<div class="trd-wlc-body">' +
            '<span class="trd-si-badge"><span class="trd-si-dot"></span>SI-Powered Stored Search &middot; Preview</span>' +
            '<h2 class="trd-wlc-title" id="trd-wlc-h">How would you like to explore?</h2>' +
            '<p class="trd-wlc-lead">Every room stays free to browse. Or ' +
            (W.TRD_PLANS_CONFIG && W.TRD_PLANS_CONFIG.foundingOpen && W.TRD_PLANS_CONFIG.foundingOpen() ? 'claim 12 free months as a Founding Member' : 'try a subscriber account free for 30 days') + ' &mdash; no invite code needed.</p>' +
            (W.TRD_PLANS_CONFIG && W.TRD_PLANS_CONFIG.foundingHtml ? W.TRD_PLANS_CONFIG.foundingHtml(true) : '') +
            '<ul class="trd-wlc-perks">' +
            '<li class="trd-wlc-download"><span>Watermark-free downloads of every document, video and meme</span></li>' +
              '<li>Personal password-protected Vault for Q Drop Ledger drops, memes, videos &amp; Executive Orders</li>' +
              '<li>Full Exchange access (buy, sell &amp; private messages) plus custom Navy &amp; Gold skins</li>' +
              '<li><span><b>SI-Powered Stored Search</b> remembers your history &mdash; reminder before your first charge</span></li>' +
            '</ul>' +
            '<div class="trd-wlc-actions">' +
              '<a class="trd-wlc-btn trd-wlc-btn-primary" href="/plans/" data-wlc="trial">' +
                '<span>' + (W.TRD_PLANS_CONFIG && W.TRD_PLANS_CONFIG.foundingOpen && W.TRD_PLANS_CONFIG.foundingOpen() ? 'Claim my 12 free months' : 'Start my free 30 days') + '</span>' +
                '<small>Personal Vault, Exchange access &amp; SI-Powered Stored Search</small>' +
              '</a>' +
              '<button type="button" class="trd-wlc-btn trd-wlc-btn-free" data-wlc="free">' +
                '<span>Browse free</span>' +
                '<small>Jump straight in &mdash; Support the site, keep it free</small>' +
              '</button>' +
              "<div class=\"trd-wlc-mail\"><form id=\"trd-welcome-email-form\" novalidate><label for=\"trd-welcome-email\">Get THE SIGNAL free by email. <small>(optional)</small></label><div class=\"trd-wlc-mail-row\"><input id=\"trd-welcome-email\" type=\"email\" name=\"email\" autocomplete=\"email\" inputmode=\"email\" placeholder=\"Your email address\" required><button type=\"submit\">Send me emails</button></div><p class=\"trd-wlc-mail-err\" role=\"status\" hidden></p></form><div class=\"trd-wlc-mail-ok\" role=\"status\" hidden></div></div>" +
            '</div>' +
            '<div class="trd-wlc-foot">' +
              '<span>We remember your choice and won\'t nag you again.</span>' +
              '<a href="/plans/" data-wlc="plans">See plans ($9.99 &middot; $19.99/mo or save yearly)</a>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    D.body.appendChild(welcomeDlg);

    welcomeDlg.querySelector('.trd-wlc-x').addEventListener('click', function () { rememberWelcome('free'); closeWelcome(); });
    welcomeDlg.querySelector('[data-wlc="free"]').addEventListener('click', function () {
      rememberWelcome('free');
      closeWelcome();
      toast('Browsing free.');
    });
    welcomeDlg.querySelector('[data-wlc="trial"]').addEventListener('click', function () { rememberWelcome('trial'); });
    welcomeDlg.querySelector('[data-wlc="plans"]').addEventListener('click', function () { rememberWelcome('plans'); });
    welcomeDlg.addEventListener('click', function (e) { if (e.target === welcomeDlg) { rememberWelcome('free'); closeWelcome(); } });
    var mail = welcomeDlg.querySelector('#trd-welcome-email-form');
    mail.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = mail.querySelector('#trd-welcome-email');
      var err = mail.querySelector('.trd-wlc-mail-err');
      var g = sharedGuard();
      if (!g) {
        err.textContent = 'Email signup is still loading. Please try again.';
        err.hidden = false;
        return;
      }
      var result = g.signup(input.value);
      if (!result.valid) {
        err.textContent = 'That email doesn\'t look right. Check it and try again.';
        err.hidden = false;
        input.focus();
        return;
      }
      err.hidden = true;
      mail.hidden = true;
      rememberWelcome('free');
      var ok = welcomeDlg.querySelector('.trd-wlc-mail-ok');
      ok.innerHTML = '<strong>Almost there.</strong> Press Subscribe ' +
        (result.opened ? 'on the Substack tab that just opened.' : 'on Substack.') +
        ' <a target="_blank" rel="noopener">Finish on Substack</a>';
      ok.querySelector('a').href = result.url;
      ok.hidden = false;
    });
    welcomeDlg.addEventListener('close', function () {
      welcomeOpen = false;
      barReady = true;
      refreshPromotions();
    });
    welcomeDlg.addEventListener('cancel', function () { rememberWelcome('free'); welcomeOpen = false; });
    return welcomeDlg;
  }

  function openWelcome() {
    var g = sharedGuard();
    if (isSwap || welcomeOpen || subscribed() || !g || floatActive() || otherDlgOpen()) return false;
    if (!g.claim('welcome')) return false;
    buildWelcome();
    if (typeof welcomeDlg.showModal === 'function') welcomeDlg.showModal();
    else welcomeDlg.setAttribute('open', '');
    welcomeOpen = true;
    W.trdWelcomeShownThisVisit = true;
    refreshPromotions();
    return true;
  }

  function closeWelcome() {
    if (!welcomeDlg) return;
    if (typeof welcomeDlg.close === 'function' && welcomeDlg.open) welcomeDlg.close();
    else { welcomeDlg.removeAttribute('open'); welcomeOpen = false; }
  }


  /* ---- Watermark-free downloads: preview interface gate ---- */
  function siteDownloadLink(el) {
    if (!el || el.tagName !== 'A') return true;
    var raw = el.getAttribute('href');
    if (!raw || raw === '#') return true;
    try {
      var u = new URL(raw, location.href);
      if (u.protocol === 'blob:' || u.protocol === 'data:') return true;
      return u.host === location.host || u.hostname === 'therubberduck.net' ||
        /\.therubberduck\.net$/i.test(u.hostname) || /\.r2\.dev$/i.test(u.hostname);
    } catch (e) { return false; }
  }

  function isDownloadControl(el) {
    if (!el || !siteDownloadLink(el)) return false;
    if (el.tagName === 'A' && el.hasAttribute('download')) return true;
    if (el.hasAttribute('data-trd-download')) return true;
    var action = el.getAttribute('data-a');
    if (action === 'dl' || action === 'dl2') return true;
    var labels = [(el.textContent || ''), el.getAttribute('aria-label') || '', el.getAttribute('title') || ''];
    for (var i = 0; i < labels.length; i++) {
      var t = labels[i].replace(/\s+/g, ' ').trim();
      if (!t || t.length > 120 || /^https?:/i.test(t)) continue;
      t = t.replace(/^[^\p{L}\p{N}]+/u, '');
      if (/^read or download\b/i.test(t)) continue;
      if (/^(download|descargar|descargar el|télécharger|telecharger|herunterladen|downloaden|scarica|baixar|fazer download)\b/i.test(t) ||
          /^(ダウンロード|تنزيل|تحميل)/.test(t) ||
          /^save (the )?(image|meme|pdf|video|audio|file|document|transcript|mp3|original|to (device|phone|photos|computer))\b/i.test(t) ||
          /^export (markdown|json|csv|transcript|text|data|pdf)\b/i.test(t) ||
          /^free download\b/i.test(t)) return true;
    }
    return false;
  }

  function downloadLockHtml() {
    return '<span aria-hidden="true">🔒 </span>Watermark-free downloads are for subscribers. <a href="/plans/">Start your free 30 days.</a>';
  }

  function showDownloadLock(el) {
    if (!el || !el.isConnected || el === D.body || !el.getClientRects().length) {
      var main = D.querySelector('#hxv [data-a="dl"], [data-a="dl"]');
      if (el && el.getAttribute && el.getAttribute('data-a') === 'dl2' && main) el = main;
    }
    if (el && el.getAttribute && el.getAttribute('data-a') === 'dl2') {
      var visible = D.querySelector('[data-a="dl"]');
      if (visible && visible.getClientRects().length) {
        el = visible;
      }
    }
    if (el && el.isConnected && (el === D.body || !el.parentNode)) el = null;
    if (!el || !el.isConnected) return;
    var next = el.nextElementSibling;
    if (next && next.classList.contains('trd-download-lock')) return;
    var note = D.createElement('span');
    note.className = 'trd-inline-lock trd-download-lock';
    note.setAttribute('role', 'status');
    note.innerHTML = downloadLockHtml();
    note.addEventListener('click', function (e) { e.stopPropagation(); });
    el.insertAdjacentElement('afterend', note);
  }

  function allowDownload(el) {
    if (subscribed()) return true;
    showDownloadLock(el);
    return false;
  }

  W.addEventListener('click', guardDownload, true);
  W.addEventListener('auxclick', function (e) {
    if (e.button === 1) guardDownload(e);
  }, true);

  function guardDownload(e) {
    if (subscribed()) return;
    var events = e.composedPath ? e.composedPath() : [];
    var el = null;
    for (var i = 0; i < events.length; i++) {
      var n = events[i];
      if (n && n.nodeType === 1 && n.matches && n.matches('a,button,[role="button"],[role="menuitem"],#vl-export-btn')) {
        el = n; break;
      }
    }
    if (!el && e.target && e.target.closest) el = e.target.closest('a,button,[role="button"],[role="menuitem"]');
    if (!el || el.closest('.trd-inline-lock') || !isDownloadControl(el)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!el.isConnected || el === D.body) return;
    showDownloadLock(el);
  }

  function decorateDownloadArea(root) {
    if (!root || !root.querySelectorAll) return;
    var links = [];
    if (root.matches && root.matches('a')) links.push(root);
    root.querySelectorAll('a.btn, a.ticketbtn, p.cta a').forEach(function (a) { links.push(a); });
    links.forEach(function (a) {
      var t = (a.textContent || '').trim();
      if (!/^Read or download this PDF/i.test(t) && !/^Open \/ download media file$/i.test(t)) return;
      if (a.hasAttribute('data-trd-reading')) return;
      a.setAttribute('data-trd-reading', '');
      var dl = a.cloneNode(true);
      dl.removeAttribute('data-trd-reading');
      dl.removeAttribute('id');
      dl.removeAttribute('aria-label');
      dl.removeAttribute('target');
      dl.setAttribute('data-trd-download', '');
      var filename = 'download';
      try { filename = decodeURIComponent(new URL(a.href, location.href).pathname.split('/').pop()) || filename; } catch (e) {}
      dl.setAttribute('download', filename);
      dl.textContent = /PDF/i.test(t) ? 'Download PDF' : 'Download media file';
      if (/PDF/i.test(t)) a.textContent = t.replace(/^Read or download this PDF/i, 'Read this PDF');
      else a.textContent = 'Open media file';
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener');
      a.insertAdjacentText('afterend', ' ');
      a.nextSibling.parentNode.insertBefore(dl, a.nextSibling.nextSibling);
    });
    var media = [];
    if (root.matches && root.matches('audio,video')) media.push(root);
    root.querySelectorAll('audio,video').forEach(function (m) { media.push(m); });
    media.forEach(function (m) {
      var list = (m.getAttribute('controlslist') || '').split(/\s+/).filter(Boolean);
      if (!subscribed()) {
        if (list.indexOf('nodownload') < 0) {
          list.push('nodownload');
          m.setAttribute('controlslist', list.join(' '));
          m.setAttribute('data-trd-added-nodownload', '');
        }
      } else if (m.hasAttribute('data-trd-added-nodownload')) {
        list = list.filter(function (x) { return x !== 'nodownload'; });
        if (list.length) m.setAttribute('controlslist', list.join(' '));
        else m.removeAttribute('controlslist');
        m.removeAttribute('data-trd-added-nodownload');
      }
    });
    var frames = [];
    if (root.matches && root.matches('iframe')) frames.push(root);
    root.querySelectorAll('iframe#vframe,iframe[src*=".pdf"]').forEach(function (f) { if (frames.indexOf(f) < 0) frames.push(f); });
    frames.forEach(function (f) {
      var src = f.getAttribute('src') || '';
      if (f.id !== 'vframe' && !/\.pdf(?:[?#]|$)/i.test(src)) return;
      if (!src || src === 'about:blank') return;
      if (!subscribed()) {
        var parts = src.split('#');
        var hash = parts.slice(1).join('#');
        if (/(^|&)toolbar=0(&|$)/.test(hash) && f.hasAttribute('data-trd-pdf-toolbar')) return;
        if (/(^|&)toolbar=/.test(hash)) return;
        f.setAttribute('data-trd-pdf-toolbar', '1');
        f.setAttribute('src', parts[0] + '#' + (hash ? hash + '&' : '') + 'toolbar=0');
      } else if (f.hasAttribute('data-trd-pdf-toolbar')) {
        f.removeAttribute('data-trd-pdf-toolbar');
        var restored = src.replace(/&toolbar=0$/, '').replace(/#toolbar=0$/, '');
        if (restored !== src) f.setAttribute('src', restored);
      }
    });
  }

  function initDownloadGate() {
    if (!D.body || isSwap) return;
    decorateDownloadArea(D.body);
    var observer = new MutationObserver(function (changes) {
      var seen = [];
      changes.forEach(function (ch) {
        if (ch.type === 'attributes') {
          if (seen.indexOf(ch.target) < 0) { seen.push(ch.target); decorateDownloadArea(ch.target); }
        } else {
          ch.addedNodes.forEach(function (n) {
            if (n.nodeType === 1 && n.isConnected) decorateDownloadArea(n);
          });
        }
      });
    });
    observer.observe(D.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', initDownloadGate);
  else initDownloadGate();

  /* ---- Sitewide Vault Pill & Quick Drawer ---- */
  var pillEl = null, drawerEl = null;

  function updatePillCount() {
    if (!pillEl) return;
    var c = pillEl.querySelector('.trd-vp-count');
    if (c) c.textContent = String(state.items.length);
  }

  function mountPill() {
    if (isSwap || pillEl || !D.body) return;
    pillEl = D.createElement('button');
    pillEl.type = 'button';
    pillEl.className = 'trd-vault-pill';
    pillEl.hidden = !subscribed();
    pillEl.setAttribute('aria-expanded', 'false');
    pillEl.innerHTML = VAULT_ICON + '<span>Vault</span><span class="trd-vp-count">' + state.items.length + '</span>';

    drawerEl = D.createElement('div');
    drawerEl.className = 'trd-vdrawer';
    drawerEl.hidden = true;
    drawerEl.setAttribute('role', 'dialog');
    drawerEl.setAttribute('aria-label', 'Subscriber Vault quick menu');

    function renderDrawer() {
      var acc = state.account;
      var t = acc ? tierMeta(acc.tierId, acc.billing) : null;
      var badge = acc ? (esc(acc.handle) + ' · ' + esc(t.priceLabel)) : 'Preview · Free';
      var curSkin = (state.settings && state.settings.skin) || 'classic';
      var pageKey = itemKey('page', location.pathname, location.href);
      var pageSaved = hasItem(pageKey);
      drawerEl.innerHTML =
        '<div class="trd-vd-head">' +
          '<strong>Research Vault</strong>' +
          '<span class="trd-vd-badge">' + badge + '</span>' +
        '</div>' +
        '<div class="trd-vd-row">' +
          '<a class="trd-vd-btn trd-vd-btn-gold" href="/vault/"><span>Open My Vault (' + state.items.length + ' saved)</span><span>&rarr;</span></a>' +
          '<button type="button" class="trd-vd-btn" data-vd-save-page>' +
            '<span>' + (pageSaved ? 'Saved this page in Vault' : 'Save this page to Vault') + '</span>' +
            '<span>' + (pageSaved ? '&#10003;' : '+') + '</span>' +
          '</button>' +
          '<a class="trd-vd-btn" href="/plans/"><span>Plans &amp; 30-Day Free Trial ($9.99 &middot; $19.99)</span><span>&rarr;</span></a>' +
        '</div>' +
        '<p class="trd-vd-skins-label">Quick Site Skin</p>' +
        '<div class="trd-vd-skins">' +
          '<button type="button" class="trd-vd-skin" data-vd-skin="classic" aria-pressed="' + (curSkin === 'classic') + '">Classic Navy</button>' +
          '<button type="button" class="trd-vd-skin" data-vd-skin="midnight-scif" aria-pressed="' + (curSkin === 'midnight-scif') + '">Midnight SCIF</button>' +
          '<button type="button" class="trd-vd-skin" data-vd-skin="oval-navy" aria-pressed="' + (curSkin === 'oval-navy') + '">Oval Desk</button>' +
          '<button type="button" class="trd-vd-skin" data-vd-skin="high-contrast" aria-pressed="' + (curSkin === 'high-contrast') + '">High Contrast</button>' +
        '</div>';

      drawerEl.querySelector('[data-vd-save-page]').addEventListener('click', function () {
        if (!subscribed()) { inlineLock(this); return; }
        if (hasItem(pageKey)) removeItem(pageKey);
        else saveItem({ kind: 'page', id: location.pathname, title: D.title, url: location.href });
        renderDrawer();
      });
      var skinBtns = drawerEl.querySelectorAll('[data-vd-skin]');
      for (var i = 0; i < skinBtns.length; i++) {
        skinBtns[i].addEventListener('click', function () {
          state.settings.skin = this.getAttribute('data-vd-skin');
          applySettings();
          persist();
          renderDrawer();
          toast('Skin switched to ' + this.textContent);
        });
      }
    }

    pillEl.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!subscribed()) return;
      var open = drawerEl.hidden;
      if (open) renderDrawer();
      drawerEl.hidden = !open;
      pillEl.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    D.addEventListener('click', function (e) {
      if (!drawerEl.hidden && !drawerEl.contains(e.target) && e.target !== pillEl && !pillEl.contains(e.target)) {
        drawerEl.hidden = true;
        pillEl.setAttribute('aria-expanded', 'false');
      }
    });

    D.body.appendChild(pillEl);
    D.body.appendChild(drawerEl);
  }

  /* ---- SI-Powered Stored Search bar in Header Search & Search Page ---- */
  function renderSearchMemory(container, query, total, onPick) {
    if (!container || isSwap) return;
    var bar = container.querySelector('.trd-srch-mem');
    if (!bar) {
      bar = D.createElement('div');
      bar.className = 'trd-srch-mem';
      container.insertBefore(bar, container.firstChild);
    }
    if (!subscribed()) {
      bar.innerHTML = '<div class="trd-srch-mem-top">' +
        '<span class="trd-si-badge"><span class="trd-si-dot"></span>SI-Powered Stored Search</span>' +
        '</div><div class="trd-inline-lock trd-search-lock">' + lockHtml('search') + '</div>';
      return;
    }
    var cleanQ = String(query || '').trim();
    var pinned = cleanQ ? isPinnedSearch(cleanQ) : false;

    var chips = [];
    state.savedSearches.slice(0, 4).forEach(function (x) { chips.push({ q: x.q, pinned: true }); });
    state.searchHistory.slice(0, 4).forEach(function (x) {
      if (!chips.some(function (c) { return c.q.toLowerCase() === x.q.toLowerCase(); })) {
        chips.push({ q: x.q, pinned: false });
      }
    });

    var html = '<div class="trd-srch-mem-top">' +
      '<span class="trd-si-badge"><span class="trd-si-dot"></span>SI-Powered Stored Search</span>';
    if (cleanQ.length >= 2) {
      html += '<button type="button" class="trd-srch-mem-btn" data-trd-pin-q>' + (pinned ? '&#9733; Stored' : '+ Store search') + '</button>';
    }
    html += '</div>';

    if (chips.length) {
      html += '<div class="trd-srch-chips">';
      chips.forEach(function (c) {
        html += '<button type="button" class="trd-srch-chip' + (c.pinned ? ' is-pinned' : '') + '" data-trd-pick-q="' + esc(c.q) + '">' +
          (c.pinned ? '&#9733; ' : '&#8634; ') + esc(c.q) + '</button>';
      });
      html += '</div>';
    } else {
      html += '<div style="font-size:12px;color:#C9B996">SI-Powered Stored Search remembers your prior queries here while logged in.</div>';
    }

    if (cleanQ.length >= 2 && total === 0) {
      html += '<div class="trd-srch-learn">' +
        '<span>SI couldn\'t find "' + esc(cleanQ) + '" &mdash; queued to learn what to add next.</span>' +
        '<button type="button" class="trd-srch-mem-btn" data-trd-learn-q>Flag for SI</button>' +
      '</div>';
    }

    bar.innerHTML = html;
    var pinBtn = bar.querySelector('[data-trd-pin-q]');
    if (pinBtn) {
      pinBtn.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        togglePinSearch(cleanQ);
        renderSearchMemory(container, cleanQ, total, onPick);
      });
    }
    var learnBtn = bar.querySelector('[data-trd-learn-q]');
    if (learnBtn) {
      learnBtn.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        flagLearning(cleanQ, 'User flagged unanswered search in SI-Powered Stored Search');
      });
    }
    var chipBtns = bar.querySelectorAll('[data-trd-pick-q]');
    for (var i = 0; i < chipBtns.length; i++) {
      chipBtns[i].addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (onPick) onPick(this.getAttribute('data-trd-pick-q'));
      });
    }
  }

  function wireHeaderSearch() {
    if (isSwap) return;
    var lastRecorded = '';
    var recTimer = 0;
    D.addEventListener('focusin', function (e) {
      if (e.target && e.target.id === 'tn-q') {
        var box = D.getElementById('tn-res');
        if (box && !e.target.value.trim()) {
          box.hidden = false;
          renderSearchMemory(box, '', null, function (q) {
            e.target.value = q;
            e.target.dispatchEvent(new Event('input', { bubbles: true }));
          });
        }
      }
    });
    D.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'tn-q') {
        var q = e.target.value.trim();
        clearTimeout(recTimer);
        recTimer = setTimeout(function () {
          var box = D.getElementById('tn-res');
          if (!box) return;
          var count = box.querySelectorAll('a.tn-hit, a.tn-row').length;
          if (q.length >= 2 && q !== lastRecorded) {
            lastRecorded = q;
            recordSearch(q, count);
          }
          renderSearchMemory(box, q, count, function (picked) {
            e.target.value = picked;
            e.target.dispatchEvent(new Event('input', { bubbles: true }));
          });
        }, 420);
      }
    });
  }

  var barReady = false, supportBar = null, supportSpacer = null;
  var BAR_KEY = 'trd-support-bar-dismissed';
  var BAR_HOLD = 7 * 864e5;
  var barDismissedMemory = 0;

  function barDismissed() {
    var at = barDismissedMemory;
    try { at = Math.max(at, parseInt(localStorage.getItem(BAR_KEY), 10) || 0); } catch (e) {}
    return !!(at && Date.now() - at < BAR_HOLD);
  }

  function refreshPromotions() {
    if (!D.body || isSwap) return;
    if (subscribed()) {
      D.querySelectorAll('.trd-inline-lock').forEach(function (n) { n.remove(); });
      D.querySelectorAll('[aria-expanded="true"].trd-save-vault-btn').forEach(function (n) { n.removeAttribute('aria-expanded'); });
      if (welcomeDlg && welcomeDlg.open) closeWelcome();
    }
    var isSubscriber = subscribed();
    D.body.classList.toggle('trd-vault-subscriber', isSubscriber);
    if (pillEl) pillEl.hidden = !isSubscriber;
    if (!isSubscriber && drawerEl && !drawerEl.hidden) {
      drawerEl.hidden = true;
      if (pillEl) pillEl.setAttribute('aria-expanded', 'false');
    }

    function liftFloatingControls(visible) {
      var barTop = visible && supportBar ? supportBar.getBoundingClientRect().top : W.innerHeight;
      var placed = D.querySelectorAll('.tp-dock.tp-placed, .trd-oap');
      D.querySelectorAll('[data-trd-lifted]').forEach(function (el) {
        if (!visible || Array.prototype.indexOf.call(placed, el) < 0) {
          el.style.removeProperty('translate');
          el.removeAttribute('data-trd-lifted');
        }
      });
      if (visible) placed.forEach(function (el) {
        var previous = parseFloat(el.getAttribute('data-trd-lifted') || '0') || 0;
        var r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        var originalBottom = r.bottom + previous;
        var lift = Math.max(0, Math.ceil(originalBottom - barTop + 8));
        if (originalBottom <= barTop - 8) lift = 0;
        if (lift) {
          el.style.setProperty('translate', '0 -' + lift + 'px');
          el.setAttribute('data-trd-lifted', String(lift));
        } else if (el.hasAttribute('data-trd-lifted')) {
          el.style.removeProperty('translate');
          el.removeAttribute('data-trd-lifted');
        }
      });

      /* Keep a subscriber's Vault button clear of the existing floating icons. */
      if (pillEl && isSubscriber) {
        var pr = pillEl.getBoundingClientRect();
        var old = parseFloat(pillEl.getAttribute('data-trd-spacing') || '0') || 0;
        var top = pr.top + old, height = pr.height;
        var obstacles = [];
        D.querySelectorAll('#trdSup .trd-sup-duck, .trs-tab, .tp-dock, .tp-hint, .trd-oap').forEach(function (el) {
          var cs = getComputedStyle(el), r = el.getBoundingClientRect();
          if (!r.width || !r.height || cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return;
          obstacles.push(r);
        });
        for (var pass = 0; pass < 8; pass++) {
          var moved = false;
          obstacles.forEach(function (r) {
            if (pr.right + 6 <= r.left || pr.left - 6 >= r.right) return;
            if (top + height + 6 > r.top && top - 6 < r.bottom) {
              top = r.top - height - 10;
              moved = true;
            }
          });
          if (!moved) break;
        }
        var shift = Math.max(0, Math.round(pr.top + old - top));
        if (Math.abs(shift - old) > 2 || (!shift && old)) {
          if (shift) {
            pillEl.style.setProperty('translate', '0 -' + shift + 'px');
            pillEl.setAttribute('data-trd-spacing', String(shift));
          } else {
            pillEl.style.removeProperty('translate');
            pillEl.removeAttribute('data-trd-spacing');
          }
        }
      }
    }

    var signupDlg = D.getElementById('trd-signup');
    var show = !/^\/plans(\/|$)/.test(path) && barReady && !subscribed() && !barDismissed() && !floatActive() &&
      !(welcomeDlg && welcomeDlg.open) && !(drawerEl && !drawerEl.hidden) && !(signupDlg && signupDlg.open);
    if (show && !supportBar) {
      supportBar = D.createElement('aside');
      supportBar.id = 'trd-support-bar';
      supportBar.setAttribute('aria-label', 'Support the site');
      supportBar.innerHTML = '<p><span>Supporting the site keeps it free.</span> <a href="/plans/">Try the Vault free for 30 days.</a></p>' +
        '<button type="button" aria-label="Dismiss for 7 days" title="Dismiss for 7 days">&times;</button>';
      supportBar.querySelector('button').addEventListener('click', function () {
        barDismissedMemory = Date.now();
        try { localStorage.setItem(BAR_KEY, String(barDismissedMemory)); } catch (e) {}
        refreshPromotions();
      });
      supportSpacer = D.createElement('div');
      supportSpacer.className = 'trd-support-spacer';
      supportSpacer.setAttribute('aria-hidden', 'true');
      D.body.appendChild(supportSpacer);
      D.body.appendChild(supportBar);
    }
    if (supportBar) {
      supportBar.hidden = !show;
      supportSpacer.hidden = !show;
      D.body.classList.toggle('trd-support-visible', !!show);
      if (show) {
        var h = Math.ceil(supportBar.getBoundingClientRect().height);
        D.body.style.setProperty('--trd-support-height', h + 'px');
      }
    }
    liftFloatingControls(show);
  }

  function boot() {
    mountPill();
    wireHeaderSearch();
    var started = Date.now();
    var skipWelcome = isSwap || /^\/(plans|vault)(\/|$)/.test(path);
    var due = false, done = skipWelcome;
    var initialY = W.scrollY || 0;

    function attempt() {
      if (done) return;
      var g = sharedGuard();
      if (!g) return;
      if (subscribed() || g.used() || !g.welcomeAllowed()) { done = true; return; }
      if (due && openWelcome()) done = true;
    }
    function trigger() { due = true; attempt(); }
    if (!skipWelcome) {
      setTimeout(trigger, 7000);
      W.addEventListener('scroll', function () {
        if (!done && Math.abs((W.scrollY || 0) - initialY) >= 12) trigger();
      }, { passive: true });
      W.addEventListener('wheel', function (e) {
        if (!done && Math.abs(e.deltaY) > 0) trigger();
      }, { passive: true });
      var touchY = null;
      W.addEventListener('touchstart', function (e) {
        touchY = e.touches && e.touches.length ? e.touches[0].clientY : null;
      }, { passive: true });
      W.addEventListener('touchmove', function (e) {
        if (!done && touchY !== null && e.touches && e.touches.length && Math.abs(e.touches[0].clientY - touchY) > 20) trigger();
      }, { passive: true });
    }

    function floatOpened() {
      if (welcomeDlg && welcomeDlg.open) { closeWelcome(); welcomeOpen = false; }
      refreshPromotions();
    }
    function tick() {
      attempt();
      var g = sharedGuard();
      if (!g) return;
      if (welcomeDlg && welcomeDlg.open && floatActive()) floatOpened();
      if (!barReady) {
        var waitingForWelcome = !skipWelcome && !subscribed() && g.welcomeAllowed() && !g.used();
        if (!waitingForWelcome && Date.now() - started >= 1500 && !(welcomeDlg && welcomeDlg.open)) barReady = true;
      }
      refreshPromotions();
    }
    D.addEventListener('trd:popup-guard-ready', tick);
    D.addEventListener('trd:popup-change', refreshPromotions);
    D.addEventListener('trd:vault-change', refreshPromotions);
    D.addEventListener('trdfloat:open', floatOpened);
    D.addEventListener('trdfloat:close', function () { setTimeout(tick, 600); });
    D.addEventListener('close', function (e) {
      if (e.target && e.target.tagName === 'DIALOG') setTimeout(tick, 0);
    }, true);
    D.addEventListener('click', function () { setTimeout(refreshPromotions, 0); });
    W.addEventListener('resize', refreshPromotions);
    W.addEventListener('storage', function (e) {
      if (e.key === LS_STATE) {
        state.account = loadState().account;
        D.querySelectorAll('.trd-srch-mem').forEach(function (m) {
          if (m.parentElement) renderSearchMemory(m.parentElement, '', null, null);
        });
      }
      refreshPromotions();
    });
    setInterval(tick, 500);
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot);
  else boot();

  W.trdVault = {
    saveTapeSettings: function (patch) {
      var a = state.account;
      if (!a || (a.tierId !== 'vault-999' && a.tierId !== 'vault-1999')) return false;
      var previous = {};
      ['tapeOrder', 'stackTapes'].forEach(function (k) { previous[k] = state.settings[k]; });
      if (patch.tapeOrder !== undefined) state.settings.tapeOrder = patch.tapeOrder;
      if (patch.stackTapes !== undefined) state.settings.stackTapes = patch.stackTapes;
      try {
        localStorage.setItem(LS_STATE, JSON.stringify(state));
      } catch (e) {
        state.settings.tapeOrder = previous.tapeOrder;
        state.settings.stackTapes = previous.stackTapes;
        return false;
      }
      writingTapes = true;
      try { persist(); } finally { writingTapes = false; }
      return true;
    },
    getState: function () { return state; },
    tierMeta: tierMeta,
    hashPassword: hashPassword,
    createAccount: function (opts) {
      return hashPassword(opts.password || '').then(function (passHash) {
        var now = Date.now();
        if (opts.foundingMember && W.TRD_PLANS_CONFIG && W.TRD_PLANS_CONFIG.foundingOpen && !W.TRD_PLANS_CONFIG.foundingOpen()) {
          throw new Error('Founding Member spots have closed.');
        }
        state.account = {
          handle: String(opts.handle || 'Researcher').trim().slice(0, 32) || 'Researcher',
          email: String(opts.email || '').trim().slice(0, 120),
          tierId: opts.tierId || 'vault-999',
          billing: opts.billing === 'annual' ? 'annual' : 'monthly',
          trialStartedAt: now,
          day25ReminderAt: now + 25 * 864e5,
          day30BillingAt: now + 30 * 864e5,
          cardLast4: String(opts.cardLast4 || '4242').slice(-4),
          passHash: passHash,
          locked: false,
          createdAt: now
        };
        if (opts.foundingMember) {
          var end = new Date(now), day = end.getDate();
          end.setDate(1);
          end.setFullYear(end.getFullYear() + 1);
          end.setDate(Math.min(day, new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate()));
          Object.assign(state.account, {
            foundingMember: true,
            offer: 'founding-12-months',
            reminderAt: end.getTime() - 5 * 864e5,
            firstChargeAt: end.getTime(),
            day25ReminderAt: null,
            day30BillingAt: null,
            cancelAtPeriodEnd: false
          });
        }
        rememberWelcome('trial');
        persist();
        return state.account;
      });
    },
    cancelFoundingRenewal: function () {
      if (!state.account || !state.account.foundingMember || Date.now() >= state.account.firstChargeAt) return false;
      state.account.cancelAtPeriodEnd = true;
      persist();
      return true;
    },
    lock: function () { if (!state.account) return; state.account.locked = true; persist(); },
    unlock: function (password) {
      if (!state.account) return Promise.resolve(true);
      return hashPassword(password || '').then(function (h) {
        if (h === state.account.passHash) { state.account.locked = false; persist(); return true; }
        return false;
      });
    },
    setTier: function (tierId, billing) {
      if (!state.account) {
        return W.trdVault.createAccount({ handle: 'Preview Member', tierId: tierId, billing: billing || 'monthly', password: '' });
      }
      state.account.tierId = tierId;
      if (billing) state.account.billing = billing;
      persist();
      return Promise.resolve(state.account);
    },
    setSetting: function (k, v) { state.settings[k] = v; applySettings(); persist(); },
    saveItem: saveItem,
    removeItem: removeItem,
    hasItem: hasItem,
    updateItem: updateItem,
    addFolder: addFolder,
    itemKey: itemKey,
    makeSaveBtn: makeSaveBtn,
    recordSearch: recordSearch,
    togglePinSearch: togglePinSearch,
    isPinnedSearch: isPinnedSearch,
    flagLearning: flagLearning,
    renderSearchMemory: renderSearchMemory,
    allowDownload: allowDownload,
    lockHtml: lockHtml,
    isWelcomeOpen: function () { return !!(welcomeDlg && welcomeDlg.open); },
    openWelcome: openWelcome,
    resetWelcome: function () {
      if (sharedGuard()) sharedGuard().resetWelcome();
      else { try { localStorage.removeItem(LS_WELCOME); } catch (e) {} }
      toast('Welcome pop-up reset — reload any room to preview it.');
    },
    toast: toast
  };
})();

