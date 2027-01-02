/* The Rubber Duck service worker (PWA preview, 2026-10-30).
   - Caches only a small static shell (offline page, app CSS/JS, icons).
   - Pages (HTML) are always network-first and are never stored; offline, the
     offline page is shown instead. Drop pages are never cached here.
   - Everything else goes straight to the network (normal HTTP caching).
   - Handles push alerts (new drops, daily Deltas digest). */
var VERSION = 'trd-shell-20270102khameneibreaking';
var SHELL = [
  '/offline.html',
  '/assets/trd/pwa.css?v=20261230a',
  '/assets/trd/pwa.js?v=20261230a',
  '/images/app/app-icon-192.png?v=20261213a',
  '/images/app/app-icon-maskable-192.png?v=20261213a',
  '/images/app/duck-white.svg'
];
function fetchRetry(req, n) {
  return fetch(req).catch(function (err) {
    if (n <= 0) throw err;
    return new Promise(function (r) { setTimeout(r, 600); }).then(function () { return fetchRetry(req, n - 1); });
  });
}

var LAUNCH_TAG = '<script src="/assets/trd/app-launch.js?v=20261227b" defer data-trd-keep></script>';
var CHROME_TAG = '<script src="/assets/trd/site-chrome.js?v=20270102up2" defer data-trd-keep></script>';
var UPDATE_TAG = '<script src="/assets/trd/app-update.js?v=20270102up2" defer data-trd-keep></script>';
/* separate installed apps and private areas that must not count main-app launches:
   the closed-beta Swap Shop & Exchange (/swap-shop/barter/, its own manifest) and /intel/ */
function noLaunch(u) {
  try { var p = new URL(u).pathname; return /^\/swap-shop\/barter(\/|$)/.test(p) || /^\/intel(\/|$)/.test(p) || /^\/studio(\/|$)/.test(p) || /^\/api\/studio(\/|$)/.test(p); } catch (e) { return false; }
}
function injectChrome(res, pageUrl) {
  try {
    var ct = (res.headers.get('content-type') || '');
    if (!res.ok || ct.indexOf('text/html') === -1) return res;
    if (noLaunch(pageUrl || res.url)) return res;
    return res.text().then(function (html) {
      var lower = html.toLowerCase();
      var i = lower.lastIndexOf('</body>');
      if (i === -1) return new Response(html, { status: res.status, statusText: res.statusText, headers: res.headers });
      var add = html.indexOf('site-chrome.js') !== -1 ? '' : CHROME_TAG + '\n';
      if (html.indexOf('app-update.js') === -1) add += UPDATE_TAG + '\n';
      /* installed-app launch counts (Dec 27, 2026): every page gets the small launch script */
      if (lower.indexOf('app-launch.js') === -1 && !noLaunch(pageUrl || res.url)) add += LAUNCH_TAG + '\n';
      if (!add) return new Response(html, { status: res.status, statusText: res.statusText, headers: res.headers });
      var out = html.slice(0, i) + add + html.slice(i);
      var headers = new Headers(res.headers);
      headers.delete('content-length');
      headers.delete('content-encoding');
      return new Response(out, { status: res.status, statusText: res.statusText, headers: headers });
    });
  } catch (err) { return res; }
}
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('trd-shell-') === 0 && k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  /* Older page copies, including untouched proof pages, get the corrected share menu too. */
  /* Versioned files are cached for a long time. Older pages also get the scripts
     that include the floating mini player. */
  if (url.origin === self.location.origin && url.pathname === '/assets/trd/app-update.js') {
    if (url.search !== '?v=20270102up2') e.respondWith(fetch(url.pathname + '?v=20270102up2'));
    return;
  }
  if (url.origin === self.location.origin && url.pathname === '/assets/trd/site-chrome.js') {
    if (url.search !== '?v=20270102up2') e.respondWith(fetch(url.pathname + '?v=20270102up2'));
    return;
  }
  if (url.origin === self.location.origin &&
      /^\/assets\/trd\/(site-chrome|duckpod|sitenav|signup-pop|home-page-v2-20261230|home-page-v2-locale-20261230)\.js$/.test(url.pathname) &&
      url.search !== '?v=20270101fp3') {
    e.respondWith(fetch(url.pathname + '?v=20270101fp3'));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return;
  /* The private owner studio (/studio/) is never handled by the service worker. */
  if (/^\/studio(\/|$)/.test(url.pathname)) return;
  if (req.mode === 'navigate') {
    /* Never show the offline page for a hiccup: retry the page twice, and only
       fall back to offline.html when the device itself reports no connection.
       HTML pages also get the sitewide Share + web app Back/Home script if the
       page itself does not already load it (Dec 26, 2026). */
    e.respondWith(fetchRetry(req, 2).then(function (res) { return injectChrome(res, req.url); }).catch(function (err) {
      if (self.navigator && self.navigator.onLine === false) {
        return caches.match('/offline.html').then(function (r) { return r || Response.error(); });
      }
      return fetch(req, { cache: 'reload' }).then(function (res) { return injectChrome(res, req.url); });
    }));
    return;
  }
  /* Other pages may use older pwa.js/pwa.css query strings; serve the refreshed install banner. */
  if (req.method === 'GET' && (url.pathname === '/assets/trd/pwa.js' || url.pathname === '/assets/trd/pwa.css')) {
    var pwaUrl = SHELL.filter(function (u) { return u.split('?')[0] === url.pathname; })[0];
    e.respondWith(caches.open(VERSION).then(function (c) { return c.match(pwaUrl); }).then(function (r) {
      return r || fetch(pwaUrl);
    }));
    return;
  }
  if (SHELL.indexOf(url.pathname + url.search) !== -1) {
    e.respondWith(caches.match(req).then(function (r) { return r || fetch(req); }));
  }
});
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  var title = d.title || 'The Rubber Duck';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: '/images/app/app-icon-192.png?v=20261213a',
    badge: '/images/app/app-icon-maskable-192.png?v=20261213a',
    tag: d.tag || 'trd',
    data: { url: d.url || '/' }
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var target = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) { if (list[i].url === target && 'focus' in list[i]) return list[i].focus(); }
    return self.clients.openWindow(target);
  }));
});

self.addEventListener('message', function (e) {
  var d = e.data || {};
  var type = typeof d === 'string' ? d : d.type;
  var port = e.ports && e.ports[0];
  if (type === 'SKIP_WAITING') {
    e.waitUntil(self.skipWaiting());
  } else if (type === 'TRD_VERSION') {
    if (port) port.postMessage({ version: VERSION });
  } else if (type === 'TRD_REBUILD_SHELL') {
    /* Restore the small offline shell after a manual refresh. */
    e.waitUntil(caches.open(VERSION).then(function (c) {
      return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); }));
    }).catch(function () {}).then(function () {
      if (port) port.postMessage({ version: VERSION });
    }));
  }
});
