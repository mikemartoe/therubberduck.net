/* Installed web app launch counts for therubberduck.net (Dec 27, 2026).
   Loaded by /app/ (the manifest start_url is /app/?source=pwa) and added by sw.js to every
   other page, so launches that open elsewhere are caught too: manifest shortcuts
   (/ledger.html, /deltas/, /q-proofs/, /alerts/), push alerts (/deltas/, /alerts/, drop pages)
   and iPhone/iPad Home Screen or Mac Dock icons saved from another page.
   Only runs in the installed app: display-mode standalone, or navigator.standalone === true
   (iPhone/iPad Home Screen). Inside a frame it does nothing.
   - event/pwa/launch        once per app session (sessionStorage flag)
   - event/pwa/first-launch  once per installed copy (localStorage flag; no cookies, no new ids)
   Invisible: sends through GoatCounter's count() when the page has it, otherwise straight to the
   same GoatCounter endpoint with the same filters count.js uses. Never loads count.js itself,
   so pages that do not use GoatCounter keep their page-view counts unchanged. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.__trdAppLaunch) return;
  W.__trdAppLaunch = true;
  try { if (W.top !== W.self) return; } catch (e) { return; }
  /* never count launches of the separate closed-beta Swap Shop & Exchange app or the private /intel/ area */
  if (/^\/swap-shop\/barter(\/|$)/.test(location.pathname) || /^\/intel(\/|$)/.test(location.pathname)) return;

  /* /app/ listens for appinstalled twice (its own script and pwa.js), and both pass gap 0 to
     trdTrack, so one install would count event/pwa/installed twice. Count it once per 2 s here. */
  if (/^\/app(\/|\/index\.html)?$/.test(location.pathname) && typeof W.trdTrack === 'function' && !W.trdTrack.__trdInstalledOnce) {
    var orig = W.trdTrack, lastInstalled = 0;
    var wrapped = function (path, title, gap) {
      if (path === 'event/pwa/installed') {
        var now = Date.now();
        if (now - lastInstalled < 2000) return;
        lastInstalled = now;
      }
      return orig.apply(this, arguments);
    };
    for (var k in orig) wrapped[k] = orig[k];
    wrapped.__trdInstalledOnce = true;
    W.trdTrack = wrapped;
  }

  var installed = false;
  try { installed = !!(W.matchMedia && W.matchMedia('(display-mode: standalone)').matches); } catch (e) {}
  try { if (W.navigator.standalone === true) installed = true; } catch (e) {}
  if (!installed) return;

  var ENDPOINT = 'https://therubberduck.goatcounter.com/count';
  var S_KEY = 'trd-pwa-launch-session', L_KEY = 'trd-pwa-first-launch';

  function get(store, k) { try { return W[store].getItem(k); } catch (e) { return undefined; } }
  function set(store, k, v) { try { W[store].setItem(k, v); return true; } catch (e) { return false; } }

  /* same reasons count.js gives for not counting */
  function blocked() {
    try {
      if ('visibilityState' in D && D.visibilityState === 'prerender') return true;
      var h = location.hostname;
      if (/(localhost$|^127\.|^10\.|^172\.(1[6-9]|2[0-9]|3[0-1])\.|^192\.168\.|^0\.0\.0\.0$)/.test(h)) return true;
      if (location.protocol === 'file:') return true;
      if (W.localStorage && W.localStorage.getItem('skipgc') === 't') return true;
    } catch (e) {}
    return false;
  }
  function send(path, title) {
    try {
      var gc = W.goatcounter;
      if (gc && typeof gc.count === 'function') { gc.count({ path: path, title: title, event: true }); return; }
      if (blocked()) return;
      /* event path and title only: no query string and no referrer */
      var url = ENDPOINT + '?p=' + encodeURIComponent(path) +
        '&t=' + encodeURIComponent(title) + '&e=true&s=' + (W.screen ? W.screen.width : '') +
        '&b=0&rnd=' + Math.random().toString(36).substr(2, 5);
      if (!navigator.sendBeacon || !navigator.sendBeacon(url)) { var img = new Image(); img.src = url; }
    } catch (e) {}
  }

  var todo = [];
  if (get('sessionStorage', S_KEY) !== '1') todo.push(['event/pwa/launch', 'PWA: launch']);
  var seen = get('localStorage', L_KEY);
  if (seen === null) todo.push(['event/pwa/first-launch', 'PWA: first launch']);
  if (!todo.length) return;

  function run() {
    todo.forEach(function (t) {
      if (t[0] === 'event/pwa/launch') { if (get('sessionStorage', S_KEY) === '1') return; set('sessionStorage', S_KEY, '1'); }
      else { if (get('localStorage', L_KEY) !== null) return; set('localStorage', L_KEY, '1'); }
      send(t[0], t[1]);
    });
    todo = [];
  }
  /* if the page loads GoatCounter, give it a moment so the event goes through count() */
  var hasGC = !!D.querySelector('script[data-goatcounter]');
  if (!hasGC || (W.goatcounter && typeof W.goatcounter.count === 'function')) run();
  else {
    var n = 0, t = setInterval(function () {
      n++;
      if ((W.goatcounter && typeof W.goatcounter.count === 'function') || n >= 20) { clearInterval(t); run(); }
    }, 250);
  }
})();
