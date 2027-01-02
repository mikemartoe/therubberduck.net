/* The Rubber Duck: manual app updates (Jan 2, 2027). */
(function () {
  'use strict';
  var W = window, D = document, N = W.navigator;
  if (W.trdAppUpdate) return;
  W.trdAppUpdate = true;
  try { if (W.top !== W.self) return; } catch (e) { return; }

  var STATUS_KEY = 'trd-app-update-status';
  var busy = false, statusText = '', initialVersion = '', changed = false;
  var available = false, dismissed = false, toastTimer = null;
  var roots = [], watched = [], toast = null;
  var sw = null;
  try { sw = N.serviceWorker || null; } catch (e) {}
  var hadController = !!(sw && sw.controller);

  function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function limit(p, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error('timeout')); }, ms);
      Promise.resolve(p).then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }
  function safe(p, ms) { return limit(p, ms || 8000).catch(function () { return null; }); }
  function excluded() {
    return /^\/(swap-shop\/barter|intel|studio|api\/studio)(\/|$)/.test(location.pathname);
  }
  function isAppHome() { return /^\/app(\/|\/index\.html)?$/.test(location.pathname); }
  function installed() {
    try {
      return !!(N.standalone === true || (W.matchMedia && (
        W.matchMedia('(display-mode: standalone)').matches ||
        W.matchMedia('(display-mode: minimal-ui)').matches ||
        W.matchMedia('(display-mode: window-controls-overlay)').matches)));
    } catch (e) { return false; }
  }
  function inApp() {
    if (isAppHome() || installed()) return true;
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('app') === '1' || q.get('source') === 'pwa' || sessionStorage.getItem('trd-app-nav') === '1') return true;
    } catch (e) {}
    return false;
  }

  var css =
    ':host{all:initial!important;display:block!important;position:relative;z-index:100;box-sizing:border-box!important;width:100%;margin:0;padding:0;direction:ltr}' +
    '*{box-sizing:border-box}' +
    '.row{display:flex;align-items:center;justify-content:flex-start;gap:8px 16px;max-width:1200px;margin:0 auto;padding:7px 12px;background:#0C1020;color:#F3E6C4;font:400 14px/1.35 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;text-transform:none;letter-spacing:normal;text-align:left}' +
    '.shell{background:#0C1020;border-bottom:1px solid #6F5A33}' +
    'button{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;max-width:100%;margin:0;padding:8px 16px;border:1.5px solid #E4C98A;border-radius:8px;background:#E4C98A;color:#0C1020;font:700 14px/1.2 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;text-transform:none;letter-spacing:normal;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}' +
    'button:hover{background:#F3E0AE;color:#0C1020}' +
    'button:focus-visible{outline:3px solid #FFF3CF;outline-offset:2px}' +
    'button:disabled{opacity:.78;cursor:wait}' +
    'svg{width:18px;height:18px;flex:none;fill:none;stroke:#0C1020;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}' +
    '.status{margin:0;color:#F3E6C4;font:inherit;overflow-wrap:anywhere}' +
    '.status.active{font-weight:600;color:#FFF3CF}' +
    '.busy svg{animation:spin 1s linear infinite}' +
    '@keyframes spin{to{transform:rotate(360deg)}}' +
    '.menu{padding:8px 4px;background:#0C1020;flex-direction:column;align-items:stretch;gap:7px}' +
    '.menu button{width:100%;background:#E4C98A;color:#0C1020}' +
    '.menu button svg{stroke:#0C1020}' +
    '.menu button:hover{background:#F3E0AE;color:#0C1020}' +
    '.menu .status:empty{display:none}' +
    '.float{padding:12px;border:1.5px solid #E4C98A;border-radius:12px;background:#0C1020;box-shadow:0 6px 24px rgba(0,0,0,.45);gap:8px}' +
    '.float .status{flex:1 1 160px}' +
    '.float .primary{background:#E4C98A;color:#0C1020;width:100%}' +
    '.prompt-status:empty{display:none}.prompt-status{order:3;flex:1 1 100%}' +
    '.update-prompt{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}.update-prompt .primary{padding:8px 6px;width:100%;font-size:13px}.update-prompt .primary svg{display:none}.update-prompt .close{grid-column:2;grid-row:1}.update-prompt .primary{grid-column:1;grid-row:1}.prompt-status{grid-column:1 / -1}' +
    '.close{min-width:44px;padding:6px 12px;background:#1C2444;color:#F3E6C4}' +
    '@media(max-width:600px){.row{flex-wrap:wrap;padding:7px 12px}.row{justify-content:space-between;gap:6px 12px}.row>button.main{flex:0 0 auto}.row>.status{flex:1 1 125px;font-size:13px}.menu{padding:8px 4px}.float{flex-wrap:wrap}.float>.status{flex:1 1 100%}.float .primary{flex:1 1 100%}.toast .close{flex:none}.toast .status{flex:1 1 0;}}' +
    ':host([data-placement="float"]){position:fixed!important;z-index:2147483600!important;top:auto!important;bottom:calc(12px + env(safe-area-inset-bottom,0px))!important;left:12px!important;right:12px!important;width:auto!important;max-width:440px!important;margin:0 auto!important}' +
    ':host([data-app-header]) .row{padding-top:14px}' +
    ':host([data-placement="icon"]){display:inline-flex!important;align-items:center;justify-content:center;flex:0 0 44px;width:44px;height:44px;min-width:44px;max-width:44px;margin:0;padding:0;position:relative;z-index:2;align-self:center;vertical-align:middle}' +
    ':host([data-placement="icon"][data-right]){margin-left:auto;order:100!important}' +
    ':host([data-placement="icon"][data-last]){order:100!important}' +
    '.icon{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;min-width:44px;min-height:44px;max-width:44px;padding:0;border:1px solid rgba(208,175,108,.55);border-radius:50%;background:rgba(28,36,68,.95);color:#E4C98A;cursor:pointer}' +
    '.icon svg{width:19px;height:19px;stroke:#E4C98A;stroke-width:2}' +
    '.icon:hover{background:#29345C;border-color:#E4C98A;color:#FFF3CF}' +
    '.icon.available{border-color:#E4C98A;animation:updatePulse 1.4s ease-in-out infinite}' +
    '.menu .available{animation:updatePulseMenu 1.4s ease-in-out infinite}' +
    '@keyframes updatePulse{0%,100%{background-color:#1C2444;border-color:rgba(228,201,138,.65);box-shadow:0 0 0 0 rgba(228,201,138,0)}50%{background-color:#5B4B2B;border-color:#FFF3CF;box-shadow:0 0 0 2px rgba(228,201,138,.65),0 0 12px 3px rgba(228,201,138,.65)}}' +
    '@keyframes updatePulseMenu{0%,100%{box-shadow:0 0 0 0 rgba(228,201,138,0)}50%{box-shadow:0 0 0 2px #FFF3CF,0 0 12px 3px rgba(228,201,138,.75)}}' +
    ':host([data-placement="status"]){position:fixed!important;z-index:2147483600!important;top:var(--trd-tip-top,calc(12px + env(safe-area-inset-top,0px)))!important;bottom:auto!important;left:auto!important;right:var(--trd-tip-right,12px)!important;width:max-content!important;max-width:calc(100% - 24px)!important;margin:0!important;pointer-events:none!important}' +
    '.tip{display:block;padding:8px 12px;border:1px solid #E4C98A;border-radius:8px;background:#0C1020;color:#FFF3CF;box-shadow:0 4px 16px rgba(12,16,32,.45);font:600 13px/1.35 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;text-align:left;text-transform:none;letter-spacing:normal;overflow-wrap:anywhere}' +
    '@media(prefers-reduced-motion:reduce){.icon.available{animation:none;background:#1C2444;border-color:#FFF3CF;box-shadow:0 0 0 2px #E4C98A,0 0 12px 3px rgba(228,201,138,.8)}.menu .available{animation:none;box-shadow:0 0 0 2px #FFF3CF,0 0 12px 3px rgba(228,201,138,.8)}}' +
    ':host([data-placement="icon"][data-fallback]){position:fixed!important;z-index:2147483000!important;top:calc(8px + env(safe-area-inset-top,0px))!important;right:12px!important}' +
    '@media(prefers-reduced-motion:reduce){.busy svg{animation:none}}';

  function shadow(tag) {
    var host = D.createElement(tag || 'div');
    host.className = 'trd-app-update';
    host.setAttribute('data-trd-app-update', '');
    var root = host.attachShadow({ mode: 'open' });
    var style = D.createElement('style');
    style.textContent = css;
    root.appendChild(style);
    return { host: host, root: root };
  }
  function button(label) {
    var b = D.createElement('button');
    b.type = 'button';
    b.className = 'main';
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg>';
    var s = D.createElement('span');
    s.textContent = label;
    b.appendChild(s);
    b.disabled = busy;
    b.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      check();
    });
    return b;
  }
  function control(menu) {
    var c = shadow();
    var outer = D.createElement('div');
    outer.className = 'shell';
    var row = D.createElement('div');
    row.className = 'row' + (menu ? ' menu' : '');
    var p = D.createElement('p');
    p.className = 'status';
    p.setAttribute('role', 'status');
    p.setAttribute('aria-live', 'polite');
    var b = button('Check for updates');
    if (menu) { row.appendChild(b); row.appendChild(p); }
    else { row.appendChild(b); row.appendChild(p); }
    outer.appendChild(row);
    c.root.appendChild(outer);
    c.p = p; c.b = b; c.row = row; c.menu = !!menu;
    if (menu) {
      c.host.setAttribute('data-placement', 'menu');
      c.host.style.setProperty('order', '-1');
      c.host.style.setProperty('flex', '0 0 100%');
    } else c.host.setAttribute('data-placement', 'bar');
    roots.push(c);
    return c;
  }

  function icon() {
    var c = shadow('span');
    var b = button('Check for updates');
    b.querySelector('span').remove();
    b.setAttribute('aria-label', 'Check for updates');
    b.title = 'Check for updates';
    b.className = 'icon';
    c.root.appendChild(b);
    c.host.setAttribute('data-placement', 'icon');
    c.b = b; c.icon = true;
    roots.push(c);
    return c;
  }

  function paint() {
    roots = roots.filter(function (c) { return c.host.isConnected; });
    roots.forEach(function (c) {
      if (c.icon) {
        c.b.disabled = busy;
        var cls = 'icon' + (busy ? ' busy' : '') + (available ? ' available' : '');
        if (c.b.className !== cls) c.b.className = cls;
        var title = available ? 'New version ready, tap to update' : 'Check for updates';
        if (c.b.title !== title) c.b.title = title;
        return;
      }
      var t = '';
      if (c.p.textContent !== t) c.p.textContent = t;
      c.p.className = 'status';
      c.b.disabled = busy;
      c.b.className = 'main' + (busy ? ' busy' : '') + (available ? ' available' : '');
    });
  }

  function showTip(t) {
    if (!D.body || !t) return;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    if (!toast || !toast.host.isConnected || toast.host.getAttribute('data-placement') !== 'status') {
      if (toast) toast.host.remove();
      var c = shadow();
      c.host.setAttribute('data-placement', 'status');
      var tip = D.createElement('div');
      tip.className = 'tip';
      tip.setAttribute('role', 'status');
      tip.setAttribute('aria-live', 'polite');
      c.root.appendChild(tip);
      c.p = tip;
      toast = c;
    }
    var h = D.querySelector('[data-trd-app-update][data-placement="icon"]');
    var top = 12, right = 12;
    if (h) {
      var r = h.getBoundingClientRect();
      if (r.bottom > 0 && r.bottom < W.innerHeight - 60) {
        top = Math.round(r.bottom + 8);
        right = W.innerWidth <= 600 ? 12 : Math.max(12, Math.min(Math.round(W.innerWidth - r.right), W.innerWidth - 280));
      }
    } else top += 0;
    toast.host.style.setProperty('--trd-tip-top', top + 'px');
    toast.host.style.setProperty('--trd-tip-right', right + 'px');
    toast.p.textContent = t;
    if (!toast.host.isConnected) D.body.appendChild(toast.host);
    if (!busy) {
      var current = toast;
      toastTimer = setTimeout(function () {
        current.host.remove();
        if (toast === current) toast = null;
        toastTimer = null;
      }, 4500);
    }
  }
  function say(t) {
    statusText = t;
    paint();
    if (t) showTip(t);
  }
  function markAvailable() {
    if (busy || dismissed || excluded()) return;
    available = true;
    paint();
  }

  var rendering = false;
  function render() {
    if (!D.body || rendering) return;
    rendering = true;
    try {
      if (excluded() || !inApp()) {
        Array.prototype.forEach.call(D.querySelectorAll('[data-trd-app-update]'), function (n) { n.remove(); });
        paint();
        return;
      }
      function shown(e) { return !!(e && e.getClientRects().length); }
      var bell = D.querySelector('header.bar #alertsBtn') || D.querySelector('#alertsBtn');
      if (!shown(bell)) {
        bell = null;
        var candidates = D.querySelectorAll('header a[href*="alerts"], #trd-nav a[href*="alerts"], .trd-appnav a[href*="alerts"]');
        for (var bi = 0; bi < candidates.length; bi++) {
          var candidate = candidates[bi];
          if (shown(candidate) && /alerts|notifications/i.test((candidate.getAttribute('aria-label') || '') + ' ' + candidate.textContent)) {
            bell = candidate; break;
          }
        }
      }
      var parent = null, beforeNode = null, rightSide = false;
      var site = D.querySelector('#trd-nav .tn-in');
      if (bell && bell.parentNode) {
        parent = bell.parentNode;
        beforeNode = bell;
      } else if (shown(site)) {
        parent = site;
        rightSide = true;
      } else {
        var shared = D.querySelector('.trd-sharebar');
        var existing = D.querySelector('.trd-appnav-in') || (shown(shared) ? shared : null) || D.querySelector('.tab-in');
        if (existing) { parent = existing; rightSide = true; }
      }
      if (!D.querySelector('style[data-trd-update-layout]')) {
        var layout = D.createElement('style');
        layout.setAttribute('data-trd-update-layout', '');
        layout.setAttribute('data-trd-keep', '');
        layout.textContent =
          '@media(max-width:820px){' +
          '#trd-nav .tn-in:has(>[data-placement="icon"]){gap:6px;padding-left:8px;padding-right:8px}' +
          '#trd-nav .tn-in:has(>[data-placement="icon"]) .tn-menu{margin-left:auto}' +
          '#trd-nav .tn-in:has(>[data-placement="icon"]) .tn-wm{font-size:20px}' +
          '}' +
          '@media(max-width:360px){' +
          '#trd-nav .tn-in:has(>[data-placement="icon"]){gap:4px;padding-left:6px;padding-right:6px}' +
          '#trd-nav .tn-in:has(>[data-placement="icon"]) .tn-wm{display:none}' +
          '}' +
          '@media(max-width:700px){' +
          '.trd-appnav-in:has(>[data-placement="icon"]){gap:5px}' +
          '.trd-appnav-in:has(>[data-placement="icon"])>button,.trd-appnav-in:has(>[data-placement="icon"])>a{padding-left:8px;padding-right:8px;gap:5px}' +
          '}' +
          '#trd-nav .tn-in>[data-placement="icon"],.trd-appnav-in>[data-placement="icon"],.tab-in>[data-placement="icon"]{order:100!important}' +
          '.tab-in:has(>[data-placement="icon"]){display:flex;gap:6px;padding-left:10px;padding-right:10px}' +
          '.tab-in:has(>[data-placement="icon"])>.tab-home{flex:0 1 auto;min-width:0}' +
          '@media(max-width:520px){' +
          '.tab-in:has(>[data-placement="icon"])>.tab-home>span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}' +
          '}' +
          '.trd-sharebar{display:flex}';
        (D.head || D.documentElement).appendChild(layout);
      }
      var icons = D.querySelectorAll('[data-trd-app-update][data-placement="icon"]');
      var host = icons[0] || icon().host;
      for (var ii = 1; ii < icons.length; ii++) icons[ii].remove();
      Array.prototype.forEach.call(D.querySelectorAll('[data-trd-app-update][data-placement="bar"]'), function (n) { n.remove(); });
      if (parent) {
        if (host.parentNode !== parent || (beforeNode && host.nextSibling !== beforeNode)) {
          parent.insertBefore(host, beforeNode);
        }
        if (rightSide && !site) host.setAttribute('data-right','');
        else host.removeAttribute('data-right');
        if (rightSide && site && parent !== site) host.setAttribute('data-right','');
        if (parent === site) host.setAttribute('data-last','');
        else host.removeAttribute('data-last');
        host.removeAttribute('data-fallback');
      } else {
        host.setAttribute('data-fallback','');
        if (host.parentNode !== D.body) D.body.appendChild(host);
      }

      var menu = D.querySelector('#tn-links');
      /* Desktop site navigation is a horizontal list; the icon in the header already provides the button.
         On smaller screens this list becomes the menu. */
      var mobileMenu = W.matchMedia ? W.matchMedia('(max-width: 1100px)').matches : true;
      var menuBtn = D.querySelector('#tn-menu');
      if (menuBtn) mobileMenu = !!menuBtn.getClientRects().length;
      if (menu && mobileMenu) {
        if (!menu.querySelector('[data-trd-app-update]')) menu.insertBefore(control(true).host, menu.firstChild);
      } else if (menu) {
        Array.prototype.forEach.call(menu.querySelectorAll('[data-trd-app-update]'), function (n) { n.remove(); });
      }
      var legacy = D.querySelector('.tab-menu nav');
      if (legacy && !legacy.querySelector('[data-trd-app-update]')) legacy.insertBefore(control(true).host, legacy.firstChild);
    } finally { rendering = false; }
    paint();
  }

  function ask(worker, type, ms) {
    return new Promise(function (resolve) {
      if (!worker || !W.MessageChannel) { resolve(null); return; }
      var ch = new MessageChannel(), done = false;
      function end(v) {
        if (done) return;
        done = true;
        try { ch.port1.close(); } catch (e) {}
        resolve(v);
      }
      ch.port1.onmessage = function (e) { end(e.data); };
      setTimeout(function () { end(null); }, ms || 1200);
      try { worker.postMessage({ type: type }, [ch.port2]); } catch (e) { end(null); }
    });
  }
  function readText(url, cache) {
    return limit(fetch(url, { cache: cache || 'no-store', credentials: 'same-origin' }), 10000).then(function (r) {
      if (!r.ok) throw new Error('Request failed');
      return r.text();
    });
  }
  function versionOf(text) {
    var m = /var\s+VERSION\s*=\s*['"]([^'"]+)['"]/.exec(text || '');
    return m ? m[1] : '';
  }
  var initialPromise = Promise.resolve();
  if (sw && sw.controller) {
    initialPromise = ask(sw.controller, 'TRD_VERSION', 1500).then(function (d) {
      if (d && d.version) initialVersion = d.version;
    });
  }

  function reload(message) {
    try { sessionStorage.setItem(STATUS_KEY, JSON.stringify({ message: message, time: Date.now(), path: location.pathname })); } catch (e) {}
    location.reload();
  }

  function waitForWorker(w) {
    if (!w) return Promise.resolve();
    return new Promise(function (resolve) {
      function done() {
        return w.state === 'installed' || w.state === 'activating' || w.state === 'activated' || w.state === 'redundant';
      }
      if (done()) { resolve(); return; }
      var t = setTimeout(finish, 10000);
      function checkState() { if (done()) finish(); }
      function finish() { clearTimeout(t); w.removeEventListener('statechange', checkState); resolve(); }
      w.addEventListener('statechange', checkState);
    });
  }
  function activate(w) {
    if (!w) return Promise.resolve();
    return new Promise(function (resolve) {
      var t = setTimeout(finish, 5000);
      function checkState() { if (w.state === 'activated' || w.state === 'redundant') finish(); }
      function finish() { clearTimeout(t); w.removeEventListener('statechange', checkState); resolve(); }
      w.addEventListener('statechange', checkState);
      try { w.postMessage({ type: 'SKIP_WAITING' }); } catch (e) { finish(); return; }
      checkState();
    });
  }

  /* Refresh the browser's own saved copy of this page and the app's shared files. */
  function refreshHttp() {
    var urls = [location.href.split('#')[0]];
    var nodes = D.querySelectorAll('script[src],link[rel="stylesheet"][href]');
    Array.prototype.forEach.call(nodes, function (n) {
      try {
        var u = new URL(n.src || n.href, location.href);
        if (u.origin === location.origin && /^\/assets\/trd\/(site-chrome|pwa|app-nav|appbar|sitenav|duckpod|floating-player|app-update|app-launch|home-page-v2-20261230|home-page-v2-locale-20261230)\.(js|css)$/.test(u.pathname) && urls.indexOf(u.href) === -1) urls.push(u.href);
      } catch (e) {}
    });
    urls.push('/assets/trd/site-chrome.js?v=20270102up2');
    urls.push('/assets/trd/app-update.js?v=20270102up2');
    urls.push('/assets/trd/pwa.js?v=20261230a');
    urls.push('/assets/trd/pwa.css?v=20261230a');
    var seen = {};
    var jobs = urls.filter(function (u) { if (seen[u]) return false; seen[u] = 1; return true; }).map(function (u) {
      return fetch(u, { cache: 'reload', credentials: 'same-origin' }).then(function (r) { return r.arrayBuffer(); }).catch(function () {});
    });
    return safe(Promise.all(jobs), 10000);
  }

  async function check() {
    if (busy) return;
    busy = true;
    available = false;
    dismissed = true;
    if (toast) { toast.host.remove(); toast = null; }
    say('Checking…');

    if (!sw) {
      await delay(150);
      reload('Refreshing…');
      return;
    }
    if (N.onLine === false) {
      busy = false;
      say('You’re offline. Connect to the internet and try again.');
      return;
    }

    try {
      await safe(initialPromise, 1600);
      var reg = await limit(sw.getRegistration(location.href), 5000);
      if (!reg) reg = await limit(sw.register('/sw.js', { scope: '/' }), 8000);

      var before = sw.controller;
      var found = !!(reg.waiting || reg.installing);
      var pending = reg.installing || null;
      function onFound() { found = true; pending = reg.installing || pending; }
      reg.addEventListener('updatefound', onFound);

      var latest = '';
      try {
        /* Check the server directly, without using a previously saved copy. */
        var text = await readText('/sw.js', 'no-store');
        latest = versionOf(text);
        await limit(reg.update(), 15000);
      } finally {
        reg.removeEventListener('updatefound', onFound);
      }
      if (reg.installing) pending = reg.installing;
      if (pending) await waitForWorker(pending);

      var activeInfo = await ask(reg.active, 'TRD_VERSION', 1200);
      var activeVersion = activeInfo && activeInfo.version || '';
      var newer = changed || found || !!reg.waiting || (before && sw.controller !== before) ||
        !!(initialVersion && latest && initialVersion !== latest) ||
        !!(initialVersion && activeVersion && initialVersion !== activeVersion);

      if (pending && pending.state === 'redundant' && initialVersion && latest && initialVersion !== latest && activeVersion !== latest) {
        throw new Error('Update did not install');
      }

      say(newer ? 'Updating to the newest version…' : 'You’re up to date');
      if (reg.waiting) {
        say('Updating to the newest version…');
        newer = true;
        await activate(reg.waiting);
      }

      if (W.caches) {
        await safe(W.caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return W.caches.delete(k); }));
        }), 5000);
      }
      await refreshHttp();
      if (reg.active) await ask(reg.active, 'TRD_REBUILD_SHELL', 5000);
      if (!newer) await delay(650);
      reload(newer ? 'You’re up to date' : 'You’re up to date');
    } catch (err) {
      /* If checking fails, try a normal reload without wiping the saved offline page. */
      say('Checking…');
      try {
        var reachable = await limit(fetch(location.href.split('#')[0], { cache: 'reload', credentials: 'same-origin' }), 6000);
        if (reachable && reachable.ok) {
          reload('');
          return;
        }
      } catch (e) {}
      busy = false;
      say('Couldn’t check for updates. Please try again.');
    }
  }

  function showWaiting() {
    if (!sw || !D.body || excluded() || !inApp() || busy) return;
    safe(sw.getRegistration(location.href), 5000).then(function (reg) {
      if (reg && reg.waiting && sw.controller && !busy) markAvailable();
    });
  }
  function watch(reg) {
    if (!reg || watched.indexOf(reg) !== -1) return;
    watched.push(reg);
    reg.addEventListener('updatefound', function () {
      var w = reg.installing;
      if (!w) return;
      w.addEventListener('statechange', function () {
        if (w.state === 'installed' && sw.controller) showWaiting();
      });
    });
    if (reg.waiting) showWaiting();
  }
  function watchCurrent() {
    if (!sw) return;
    safe(sw.getRegistration(location.href), 5000).then(watch);
  }

  function boot() {
    render();
    if (!excluded() && inApp()) {
      try {
        var saved = JSON.parse(sessionStorage.getItem(STATUS_KEY) || 'null');
        sessionStorage.removeItem(STATUS_KEY);
        if (saved && Date.now() - saved.time < 60000 && saved.path === location.pathname && saved.message) {
          say(saved.message === 'Refreshing…' ? 'The page has been refreshed.' : saved.message);
        }
      } catch (e) {}
    }
    watchCurrent();

    var scheduled = false;
    function schedule() {
      if (scheduled) return;
      scheduled = true;
      setTimeout(function () { scheduled = false; render(); }, 120);
    }
    D.addEventListener('trdfloat:page', function () { setTimeout(render, 0); });
    W.addEventListener('pageshow', function (e) {
      if (e.persisted) { busy = false; dismissed = false; statusText = ''; render(); }
    });
    W.addEventListener('resize', schedule);
    if (W.MutationObserver) {
      new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var m = mutations[i];
          if (m.target && m.target.nodeType === 1 && m.target.closest && m.target.closest('[data-trd-app-update]')) continue;
          if (m.addedNodes.length || m.removedNodes.length) { schedule(); break; }
        }
      }).observe(D.body, { childList: true, subtree: true });
    }
  }

  if (sw) {
    var lastCheck = 0;
    D.addEventListener('visibilitychange', function () {
      if (D.visibilityState !== 'visible' || busy || excluded() || !inApp()) return;
      if (Date.now() - lastCheck < 60000) return;
      lastCheck = Date.now();
      safe(sw.getRegistration(location.href), 5000).then(function (reg) {
        if (reg) { watch(reg); return reg.update(); }
      }).catch(function () {});
    });
    sw.addEventListener('controllerchange', function () {
      if (hadController) {
        changed = true;
        setTimeout(function () {
          if (!busy && D.body && !excluded() && inApp()) markAvailable();
        }, 0);
      }
      else hadController = true;
      if (!initialVersion && sw.controller) {
        initialPromise = ask(sw.controller, 'TRD_VERSION', 1500).then(function (d) {
          if (d && d.version && !initialVersion) initialVersion = d.version;
        });
      }
    });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
  W.addEventListener('load', function () { setTimeout(function () { render(); watchCurrent(); }, 0); });
})();
