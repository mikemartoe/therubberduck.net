/* Anonymous GoatCounter milestone counts for therubberduck.net.
   Totals per item, never per person. No cookies, no localStorage, no fingerprinting.
   Each event fires at most once per page view (an in-memory flag only).
   Hidden tabs do not count (Page Visibility API).
   The GoatCounter call matches the Listening Room's listen-30s count:
     goatcounter.count({ path: path, title: title, event: true })
   When window.trdTrack is present, the event goes through it (same call, and it
   holds the event briefly if GoatCounter has not loaded yet).

   Events:
     qdrop/read-60s/{n}     1 minute of visible time on a drop page, a ledger or
                            monthly drop item, or a drop-view window
     video/watch-2m/{id}    2 minutes of HTML5 playback (timeupdate, seeks ignored),
                            or 2 minutes of visible time on a Rumble/YouTube/Vimeo
                            iframe (no play API; same approach as listen-30s)
     pdf/stay-45s/{id}      45 seconds of visible time on /scif/view.html or the
                            in-page SCI[F] viewer on /pdfs.html
     pdf/open/{id}          a direct .pdf link was opened (stay cannot be measured)

   Decorative muted+loop videos (heroes, merch demos) and Substack iframes are skipped.
   Loaded from analytics.js so pages do not need a new script tag. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.__trdMilestones) return;
  W.__trdMilestones = true;

  /* tests may set window.__TRD_MS before this file loads to shorten thresholds */
  var opt = W.__TRD_MS || {};
  function msOf(k, fallback) {
    var n = opt[k];
    return (n != null && isFinite(+n) && +n >= 0) ? +n : fallback;
  }
  var QDROP_MS = msOf('qdrop', 60000);
  var VIDEO_VIS_MS = msOf('videoVis', 120000);
  var VIDEO_PLAY_MS = msOf('videoPlay', 120000);
  var PDF_STAY_MS = msOf('pdfStay', 45000);

  var listen = EventTarget.prototype.addEventListener;
  var fired = {};
  var Q = [], qT = 0, HOLD = 8000;

  function send(path, title) {
    try {
      if (W.trdTrack) { W.trdTrack(path, title, 0); return true; }
      var gc = W.goatcounter;
      if (!gc || typeof gc.count !== 'function') return false;
      gc.count({ path: path, title: title || path, event: true });
      return true;
    } catch (e) { return false; }
  }
  function flush() {
    qT = 0;
    var now = Date.now(), keep = [];
    Q.forEach(function (e) { if (!send(e[0], e[1]) && now - e[2] < HOLD) keep.push(e); });
    Q = keep;
    later();
  }
  function later() {
    if (!Q.length || (qT && Date.now() - qT < 1000)) return;
    qT = Date.now();
    natives().setTimeout(flush, 400);
  }
  function fire(path, title) {
    if (!path || fired[path]) return;
    fired[path] = true;
    if (Q.length) flush();
    if (!send(path, title)) { Q.push([path, title, Date.now()]); later(); }
  }

  /* Native timers from a same-origin iframe so duckpod.js's soft-navigation
     sandbox (which wraps window.setInterval and observers) cannot clear them.
     The iframe is empty, unfocusable, and takes no layout. */
  var nat = null;
  function natives() {
    if (nat) return nat;
    var f = D.createElement('iframe');
    f.setAttribute('aria-hidden', 'true');
    f.setAttribute('tabindex', '-1');
    f.setAttribute('title', '');
    f.width = 0; f.height = 0;
    f.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;border:0;overflow:hidden;pointer-events:none;visibility:hidden';
    (D.documentElement || D.body).appendChild(f);
    var w = f.contentWindow;
    nat = {
      setInterval: w.setInterval.bind(w),
      setTimeout: w.setTimeout.bind(w)
    };
    return nat;
  }

  /* Visible-time accumulators. _want means "count while the tab is visible". */
  var acc = {};
  function accEnsure(key, need, path, title) {
    if (fired[path]) return acc[key];
    var a = acc[key];
    if (!a) a = acc[key] = { ms: 0, last: 0, on: false, want: false, path: path, title: title, need: need };
    else { a.path = path; a.title = title; a.need = need; }
    return a;
  }
  function accWant(key, want) {
    var a = acc[key];
    if (!a || fired[a.path]) return;
    a.want = !!want;
  }
  function accTick() {
    var now = Date.now(), vis = D.visibilityState === 'visible', k, a;
    for (k in acc) {
      a = acc[k];
      if (!a || fired[a.path]) continue;
      if (a.on && a.last) a.ms += Math.max(0, now - a.last);
      a.on = vis && a.want;
      a.last = a.on ? now : 0;
      if (a.ms >= a.need) fire(a.path, a.title);
    }
  }

  function pathName() {
    return (location.pathname || '/').replace(/\/index\.html$/i, '/');
  }
  function dropFromPath() {
    var m = pathName().match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/drops\/(\d+)\/?$/i);
    return m ? +m[1] : 0;
  }
  function watchFromPath() {
    var m = pathName().match(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/watch\/([^/]+)\/?$/i);
    return m ? m[1] : '';
  }
  function isPdfView() {
    return /\/scif\/view(?:\.html)?$/i.test(pathName());
  }
  function slug(s, n) {
    return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n || 60).replace(/-+$/, '') || 'unknown';
  }
  function visibleEl(el) {
    if (!el || !el.getBoundingClientRect) return false;
    if (D.visibilityState !== 'visible') return false;
    var r = el.getBoundingClientRect();
    var vh = W.innerHeight || (D.documentElement && D.documentElement.clientHeight) || 0;
    var vw = W.innerWidth || (D.documentElement && D.documentElement.clientWidth) || 0;
    var h = Math.min(r.bottom, vh) - Math.max(r.top, 0);
    var w = Math.min(r.right, vw) - Math.max(r.left, 0);
    if (h <= 0 || w <= 0) return false;
    return h >= 64 && w >= 64 || (h * w >= 4000);
  }
  function pageTitle() {
    return String(D.title || '').replace(/\s*[·|].*$/, '').replace(/\s+/g, ' ').trim();
  }

  /* ---------- Q drops: 60 s visible ---------- */
  function wantDrop(n, el) {
    n = +n;
    if (!n || n < 1 || n !== (n | 0)) return;
    var key = 'qdrop:' + n;
    accEnsure(key, QDROP_MS, 'qdrop/read-60s/' + n, 'Read 60s: Q drop #' + n);
    accWant(key, el ? visibleEl(el) : true);
  }
  function dropNumFromId(id) {
    var m = String(id || '').match(/^drop-(\d+)$/i);
    return m ? +m[1] : 0;
  }
  function scanDrops() {
    var n = dropFromPath();
    if (n) wantDrop(n, null);
    var nodes = D.querySelectorAll('li.arc-row[id^="drop-"], article.item[id^="drop-"], article.item h2[id^="drop-"], .dv-win');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], num = 0, box = el;
      if (el.classList && el.classList.contains('dv-win')) {
        num = +el._n || 0;
        if (!num) {
          var lab = el.querySelector && el.querySelector('.dv-n');
          var m = lab && String(lab.textContent || '').match(/(\d+)/);
          if (m) num = +m[1];
        }
      } else {
        num = dropNumFromId(el.id);
        if (!num && el.tagName === 'H2') {
          num = dropNumFromId(el.id);
          box = el.closest ? (el.closest('article.item') || el) : el;
        }
      }
      if (num) wantDrop(num, box);
    }
  }

  /* ---------- Videos: 2 min playback (HTML5) or visible time (iframe) ---------- */
  function isDecorVideo(v) {
    if (!v || v.tagName !== 'VIDEO') return true;
    if (v.id === 'heroVideo' || v.getAttribute('aria-hidden') === 'true') return true;
    if (v.closest && v.closest('[aria-hidden="true"]')) return true;
    if (v.muted && v.loop) return true;
    return false;
  }
  function mediaHost(src) {
    try {
      return new URL(src, location.href).hostname.replace(/^www\./, '');
    } catch (e) { return ''; }
  }
  function isMediaFrame(f) {
    var src = (f && (f.getAttribute('src') || f.getAttribute('data-src'))) || '';
    if (!src || src === 'about:blank') return false;
    var h = mediaHost(src);
    return /(?:^|\.)(rumble\.com|youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com)$/.test(h);
  }
  function frameId(f) {
    var wid = watchFromPath();
    if (wid) return slug(wid, 40);
    var src = (f.getAttribute('src') || f.getAttribute('data-src') || '');
    try {
      var parts = new URL(src, location.href).pathname.split('/').filter(Boolean);
      return slug(parts[parts.length - 1] || 'video', 40);
    } catch (e) { return 'video'; }
  }
  function hookVideo(v) {
    if (!v || v.__trdMsHook || isDecorVideo(v)) return;
    v.__trdMsHook = true;
    var lastT = 0, playMs = 0, done = false;
    function keyOf() {
      var src = v.currentSrc || v.src || '';
      if (!src) {
        var s = v.querySelector && v.querySelector('source[src]');
        if (s) src = s.getAttribute('src') || '';
      }
      var id = 'video';
      try {
        var file = new URL(src, location.href).pathname.split('/').pop() || '';
        id = slug(file.replace(/\.[^.]+$/, ''), 40);
      } catch (e) {}
      if (id === 'unknown' || id === 'video') {
        id = slug(v.getAttribute('data-id') || v.getAttribute('title') || v.getAttribute('aria-label') || pageTitle() || 'video', 40);
      }
      return id;
    }
    function onTime() {
      if (done) return;
      if (D.visibilityState !== 'visible' || v.paused) { lastT = v.currentTime || 0; return; }
      var t = v.currentTime || 0;
      var dt = t - lastT;
      lastT = t;
      /* ignore seeks and stalls; a normal timeupdate is a fraction of a second */
      if (!(dt > 0 && dt < 1.5)) return;
      playMs += dt * 1000;
      if (playMs >= VIDEO_PLAY_MS) {
        done = true;
        var id = keyOf();
        fire('video/watch-2m/' + id, 'Watched 2m: ' + (v.getAttribute('title') || v.getAttribute('aria-label') || pageTitle() || id));
      }
    }
    listen.call(v, 'timeupdate', onTime, false);
    listen.call(v, 'play', function () { lastT = v.currentTime || 0; }, false);
    listen.call(v, 'seeked', function () { lastT = v.currentTime || 0; }, false);
  }
  function hookFrame(f) {
    if (!f || f.__trdMsHook || !isMediaFrame(f)) return;
    f.__trdMsHook = true;
  }
  function scanVideos() {
    var videos = D.getElementsByTagName('video');
    for (var i = 0; i < videos.length; i++) hookVideo(videos[i]);
    var frames = D.getElementsByTagName('iframe');
    var pathId = watchFromPath();
    for (var j = 0; j < frames.length; j++) {
      var f = frames[j];
      hookFrame(f);
      if (!f.__trdMsHook) continue;
      var id = pathId || frameId(f);
      var key = 'video-vis:' + id;
      var title = f.getAttribute('title') || pageTitle() || id;
      accEnsure(key, VIDEO_VIS_MS, 'video/watch-2m/' + id, 'Watched 2m: ' + title);
      accWant(key, visibleEl(f));
    }
  }

  /* ---------- PDFs: 45 s in a site viewer, or an open of a direct .pdf ---------- */
  function pdfIdFromFile(f) {
    var name = String(f || '').split('?')[0].split('#')[0].split('/').pop() || '';
    return slug(name.replace(/\.pdf$/i, ''), 50);
  }
  function scanPdfViewer() {
    if (isPdfView()) {
      var q, file = '', title = '';
      try {
        q = new URLSearchParams(location.search);
        file = q.get('f') || '';
        title = q.get('t') || '';
      } catch (e) {}
      var id = pdfIdFromFile(file);
      if (id === 'unknown' && !file) return;
      accEnsure('pdf-view', PDF_STAY_MS, 'pdf/stay-45s/' + id, 'PDF stayed 45s: ' + (title || id));
      accWant('pdf-view', D.visibilityState === 'visible');
      return;
    }
    var viewer = D.getElementById('viewer');
    if (!viewer) return;
    var open = (viewer.classList && (viewer.classList.contains('show') || viewer.classList.contains('open'))) ||
      viewer.getAttribute('aria-hidden') === 'false';
    var bar = D.getElementById('vbar');
    var vt = D.getElementById('vt');
    var id = 'document', title = '';
    if (vt && vt.textContent) title = String(vt.textContent).replace(/\s+/g, ' ').trim();
    if (bar && bar.textContent) {
      var parts = String(bar.textContent).split('//');
      var last = parts.length > 1 ? parts[parts.length - 1].trim() : '';
      if (last) id = slug(last, 50);
    }
    if (id === 'document' && title) id = slug(title, 50);
    if (!open) {
      if (acc['pdf-inpage']) accWant('pdf-inpage', false);
      return;
    }
    accEnsure('pdf-inpage', PDF_STAY_MS, 'pdf/stay-45s/' + id, 'PDF stayed 45s: ' + (title || id));
    accWant('pdf-inpage', D.visibilityState === 'visible');
  }
  function onPdfClick(e) {
    try {
      if (e.type === 'auxclick' && e.button !== 1) return;
      if (e.type === 'click' && e.button !== 0) return;
      var a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      var href = a.getAttribute('href') || '';
      if (!/\.pdf(?:$|[?#])/i.test(href)) return;
      var id = pdfIdFromFile(href);
      var label = (a.getAttribute('download') || a.getAttribute('aria-label') || a.textContent || id).replace(/\s+/g, ' ').trim().slice(0, 80);
      fire('pdf/open/' + id, 'PDF opened: ' + (label || id));
    } catch (x) {}
  }
  listen.call(D, 'click', onPdfClick, false);
  listen.call(D, 'auxclick', onPdfClick, false);

  /* ---------- tick: discover, measure, survive soft navigation ---------- */
  var lastPath = pathName();
  function resetPage() {
    fired = {};
    acc = {};
    lastPath = pathName();
  }
  function tick() {
    try {
      if (pathName() !== lastPath) resetPage();
      scanDrops();
      scanVideos();
      scanPdfViewer();
      accTick();
    } catch (e) {}
  }
  listen.call(D, 'visibilitychange', function () {
    try { accTick(); } catch (e) {}
  }, false);
  listen.call(W, 'pageshow', function () {
    try { tick(); } catch (e) {}
  }, false);
  listen.call(W, 'popstate', function () {
    try { tick(); } catch (e) {}
  }, false);

  function start() {
    natives().setInterval(tick, 250);
    tick();
  }
  if (D.readyState === 'loading') listen.call(D, 'DOMContentLoaded', start, false);
  else start();
})();
