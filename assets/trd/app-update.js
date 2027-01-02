/* The Rubber Duck: manual app updates (Jan 2, 2027). */
(function () {
  'use strict';
  var W = window, D = document, N = W.navigator;
  if (W.trdAppUpdate) return;
  W.trdAppUpdate = true;
  try { if (W.top !== W.self) return; } catch (e) { return; }

  var STATUS_KEY = 'trd-app-update-status';
  var busy = false, statusText = '', initialVersion = '', changed = false;
  var roots = [], watched = [], toast = null, prompt = null;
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

  function paint() {
    roots = roots.filter(function (c) { return c.host.isConnected; });
    roots.forEach(function (c) {
      var t = statusText || (c.menu ? '' : 'Get the latest version');
      if (c.p.textContent !== t) c.p.textContent = t;
      c.p.className = 'status' + (statusText ? ' active' : '');
      c.b.disabled = busy;
      c.b.className = 'main' + (busy ? ' busy' : '');
    });
    if (prompt) {
      var pb = prompt.root.querySelector('.primary');
      if (pb) pb.disabled = busy;
      if (busy && statusText) prompt.root.querySelector('.status').textContent = statusText;
    }
  }
  function say(t) { statusText = t; paint(); }

  function floating(isPrompt) {
    var c = shadow();
    c.host.style.cssText = 'position:fixed!important;z-index:2147483600!important;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));width:auto!important;max-width:440px;margin:0 auto!important;';
    var row = D.createElement('div');
    row.className = 'row float' + (isPrompt ? '' : ' toast');
    var p = D.createElement('p');
    p.className = 'status active';
    p.setAttribute('role', 'status');
    p.setAttribute('aria-live', 'polite');
    var close = D.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.textContent = isPrompt ? 'Later' : 'Close';
    close.addEventListener('click', function () {
      c.host.remove();
      if (isPrompt) prompt = null; else toast = null;
    });
    if (isPrompt) {
      p.textContent = 'A newer version of the app is available.';
      var b = button('New version ready, tap to update');
      b.className = 'primary';
      row.className += ' update-prompt';
      row.appendChild(b);
      p.textContent = '';
      row.appendChild(p);
      p.className = 'status prompt-status';
      row.appendChild(close);
    } else {
      row.appendChild(p);
      row.appendChild(close);
    }
    c.host.setAttribute('data-placement', 'float');
    c.root.appendChild(row);
    c.p = p;
    D.body.appendChild(c.host);
    return c;
  }

  function insertAfter(node, anchor) {
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(node, anchor.nextSibling);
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
      var anchor = null;
      if (isAppHome()) anchor = D.querySelector('header.bar') || D.querySelector('.appnav');
      if (!anchor) anchor = D.querySelector('.trd-appnav') || D.querySelector('.tab') || D.querySelector('#trd-nav') || D.querySelector('.trd-sharebar');
      var bar = D.querySelector('[data-trd-app-update][data-placement="bar"]');
      if (anchor) {
        if (!bar) bar = control(false).host;
        if (anchor.nextSibling !== bar) insertAfter(bar, anchor);
      } else if (!bar) {
        D.body.insertBefore(control(false).host, D.body.firstChild);
      }
      var currentBar = D.querySelector('[data-trd-app-update][data-placement="bar"]');
      if (currentBar) {
        if (anchor && anchor.matches('header.bar')) currentBar.setAttribute('data-app-header','');
        else currentBar.removeAttribute('data-app-header');
      }

      var menu = D.querySelector('#tn-links');
      /* Desktop site navigation is a horizontal list; its visible bar above already has the button.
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
    urls.push('/assets/trd/site-chrome.js?v=20270102up1');
    urls.push('/assets/trd/app-update.js?v=20270102up1');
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
    if (!sw || !D.body || excluded() || !inApp() || prompt || busy) return;
    safe(sw.getRegistration(location.href), 5000).then(function (reg) {
      if (reg && reg.waiting && sw.controller && !prompt && !busy) prompt = floating(true);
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
          say(saved.message === 'Refreshing…' ? '' : saved.message);
          toast = floating(false);
          toast.p.textContent = saved.message === 'Refreshing…' ? 'The page has been refreshed.' : saved.message;
          var currentToast = toast;
          setTimeout(function () {
            currentToast.host.remove();
            if (toast === currentToast) toast = null;
          }, 6000);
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
      if (e.persisted) { busy = false; statusText = ''; render(); }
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
          if (!busy && D.body && !excluded() && inApp() && !prompt) prompt = floating(true);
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
