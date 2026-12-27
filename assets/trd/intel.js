/* TRD Intelligence first-party beacon for therubberduck.net.
   Zero visitor cookies, zero external dependencies, non-blocking, fail-safe. */
(function () {
  try {
    if (window.__trdIntel) return;
    window.__trdIntel = true;

    var ENDPOINT = '/api/intel';
    var SESSION_TIMEOUT_MS = 30 * 60 * 1000;
    var FLUSH_INTERVAL_MS = 5000;
    var MAX_QUEUE = 25;

    function randId() {
      try {
        if (window.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
      } catch (_) {}
      return (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 24);
    }

    function getIds() {
      var vid = '', sid = '', ret = false;
      var now = Date.now();
      try {
        vid = localStorage.getItem('trd_vid') || '';
        if (vid) {
          ret = true;
        } else {
          vid = randId();
          localStorage.setItem('trd_vid', vid);
        }
      } catch (_) {
        vid = randId();
      }
      try {
        sid = sessionStorage.getItem('trd_sid') || '';
        var last = Number(sessionStorage.getItem('trd_sid_ts') || 0);
        if (!sid || (last && now - last > SESSION_TIMEOUT_MS)) {
          sid = randId();
          sessionStorage.setItem('trd_sid', sid);
        }
        sessionStorage.setItem('trd_sid_ts', String(now));
      } catch (_) {
        sid = randId();
      }
      return { vid: vid, sid: sid, ret: ret };
    }

    function classifyRoom(pathname) {
      var p = String(pathname || '/').toLowerCase();
      if (p === '/' || p === '/index.html') return 'home';
      if (p.indexOf('ledger') !== -1 || p.indexOf('/drops') === 0) return 'ledger';
      if (p.indexOf('/eo-library') === 0) return 'eo-trump';
      if (p.indexOf('/jfk-eo-library') === 0) return 'eo-jfk';
      if (p.indexOf('pdfs') !== -1 || p.indexOf('/library') === 0) return 'scif';
      if (p.indexOf('album') !== -1) return 'album';
      if (p.indexOf('/watch') === 0 || p.indexOf('videos') !== -1) return 'video';
      if (p.indexOf('/listen') === 0 || p.indexOf('listening-room') !== -1) return 'listen';
      if (p.indexOf('/x/') === 0 || p === '/x') return 'x';
      if (p.indexOf('search') !== -1) return 'search';
      if (p.indexOf('/swap-shop') === 0) return 'swap-shop';
      if (p.indexOf('gear') !== -1 || p.indexOf('merch') !== -1) return 'merch';
      return 'other';
    }

    var ids = getIds();
    var path = location.pathname || '/';
    var room = classifyRoom(path);
    var params = null;
    try { params = new URLSearchParams(location.search); } catch (_) {}
    var VISIT_KEY = 'trd_visit';

    function readVisit() {
      try { return JSON.parse(sessionStorage.getItem(VISIT_KEY) || 'null'); } catch (_) { return null; }
    }
    function writeVisit(v) {
      try { sessionStorage.setItem(VISIT_KEY, JSON.stringify(v)); } catch (_) {}
    }
    function rememberVisitStart() {
      try {
        var cur = readVisit();
        if (cur && cur.sid === ids.sid) return;
        var ref = document.referrer || '';
        var external = '';
        try {
          if (ref) {
            var u = new URL(ref);
            if (u.hostname && u.hostname.indexOf('therubberduck.net') === -1) external = String(ref).slice(0, 400);
          }
        } catch (_) {}
        writeVisit({
          sid: ids.sid,
          landing_path: path,
          first_referrer: external,
          utm_source: params ? String(params.get('utm_source') || '').slice(0, 64) : '',
          utm_medium: params ? String(params.get('utm_medium') || '').slice(0, 64) : '',
          utm_campaign: params ? String(params.get('utm_campaign') || '').slice(0, 64) : '',
          search_count: 0,
          started_at: Date.now()
        });
      } catch (_) {}
    }
    function rememberSearch(q, roomName, rc) {
      try {
        var cur = readVisit();
        if (!cur || cur.sid !== ids.sid) return;
        cur.search_count = (Number(cur.search_count) || 0) + 1;
        cur.last_search = {
          query: String(q || '').slice(0, 180),
          room: String(roomName || room || '').slice(0, 40),
          result_count: rc != null && isFinite(Number(rc)) ? Number(rc) : null,
          timestamp: Date.now()
        };
        writeVisit(cur);
      } catch (_) {}
    }
    rememberVisitStart();

    var metaBase = {
      sid: ids.sid,
      vid: ids.vid,
      ret: ids.ret ? 1 : 0,
      landing: path,
      ref: document.referrer || '',
      utm_s: params ? (params.get('utm_source') || '') : '',
      utm_m: params ? (params.get('utm_medium') || '') : '',
      utm_c: params ? (params.get('utm_campaign') || '') : '',
    };

    var queue = [];
    var flushTimer = null;

    function push(type, opts) {
      try {
        opts = opts || {};
        queue.push({
          t: type,
          ts: Date.now(),
          p: opts.p || path,
          r: opts.r || room,
          k: opts.k || '',
          q: opts.q || '',
          rc: opts.rc != null ? opts.rc : null,
          m: opts.m || null,
        });
        try { sessionStorage.setItem('trd_sid_ts', String(Date.now())); } catch (_) {}
        if (queue.length >= MAX_QUEUE) flush(false);
        else if (!flushTimer) flushTimer = setTimeout(function () { flush(false); }, FLUSH_INTERVAL_MS);
      } catch (_) {}
    }

    function flush(isUnload) {
      try {
        if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
        if (!queue.length) return;
        var batch = queue.splice(0, MAX_QUEUE);
        var body = JSON.stringify({
          sid: metaBase.sid,
          vid: metaBase.vid,
          ret: metaBase.ret,
          landing: metaBase.landing,
          ref: metaBase.ref,
          utm_s: metaBase.utm_s,
          utm_m: metaBase.utm_m,
          utm_c: metaBase.utm_c,
          events: batch,
        });
        var sent = false;
        if (navigator.sendBeacon) {
          try {
            var blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
            sent = navigator.sendBeacon(ENDPOINT, blob);
          } catch (_) { sent = false; }
        }
        if (!sent && window.fetch) {
          fetch(ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
            body: body,
            keepalive: true,
            credentials: 'omit',
          }).catch(function () {});
        }
        if (queue.length && !isUnload) {
          flushTimer = setTimeout(function () { flush(false); }, 1000);
        }
      } catch (_) {}
    }

    // 1. Pageview
    push('pageview', {
      m: {
        vw: window.innerWidth || 0,
        vh: window.innerHeight || 0,
        sw: screen ? screen.width : 0,
        sh: screen ? screen.height : 0,
      },
    });

    // 2. Scroll depth & visible time on page
    var maxScroll = 0;
    var scrollMilestones = { 25: false, 50: false, 75: false, 100: false };
    var visibleStart = document.visibilityState === 'hidden' ? 0 : Date.now();
    var visibleAccum = 0;

    function calcScrollPct() {
      try {
        var doc = document.documentElement;
        var body = document.body;
        var scrollTop = window.pageYOffset || (doc && doc.scrollTop) || 0;
        var scrollH = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0);
        var winH = window.innerHeight || (doc && doc.clientHeight) || 1;
        if (scrollH <= winH) return 100;
        return Math.min(100, Math.max(0, Math.round(((scrollTop + winH) / scrollH) * 100)));
      } catch (_) { return 0; }
    }

    var scrollTick = false;
    window.addEventListener('scroll', function () {
      if (scrollTick) return;
      scrollTick = true;
      setTimeout(function () {
        scrollTick = false;
        var pct = calcScrollPct();
        if (pct > maxScroll) {
          maxScroll = pct;
          [25, 50, 75, 100].forEach(function (m) {
            if (maxScroll >= m && !scrollMilestones[m]) scrollMilestones[m] = true;
          });
        }
      }, 250);
    }, { passive: true });

    var leftSent = false;
    function sendPageLeave() {
      if (leftSent) return;
      leftSent = true;
      if (visibleStart) {
        visibleAccum += Date.now() - visibleStart;
        visibleStart = 0;
      }
      var sec = Math.max(0, Math.round(visibleAccum / 1000));
      var pct = Math.max(maxScroll, calcScrollPct());
      push('page_leave', { m: { sec: sec, scroll: pct } });
      flush(true);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') {
        if (visibleStart) {
          visibleAccum += Date.now() - visibleStart;
          visibleStart = 0;
        }
        sendAudioAbandon();
        sendPageLeave();
      } else {
        visibleStart = Date.now();
        leftSent = false;
      }
    });
    window.addEventListener('pagehide', function () {
      sendAudioAbandon();
      sendPageLeave();
    });

    function parseCountEl(countId, emptyId) {
      try {
        if (emptyId) {
          var emp = document.getElementById(emptyId);
          if (emp && !emp.hidden && emp.style.display !== 'none' && emp.offsetParent !== null) {
            return 0;
          }
        }
        if (countId) {
          var el = document.getElementById(countId);
          if (el) {
            var m = String(el.textContent || '').replace(/,/g, '').match(/\d+/);
            if (m) return Number(m[0]);
          }
        }
      } catch (_) {}
      return null;
    }

    function bindSearch(inputId, roomName, countId, emptyId) {
      try {
        var inp = document.getElementById(inputId);
        if (!inp) return;
        var tmr = null;
        var lastQ = '';
        inp.addEventListener('input', function () {
          if (tmr) clearTimeout(tmr);
          tmr = setTimeout(function () {
            var q = String(inp.value || '').trim();
            if (!q || q.length < 2 || q === lastQ) return;
            lastQ = q;
            var rc = parseCountEl(countId, emptyId);
            rememberSearch(q, roomName, rc);
            push('search', { r: roomName, q: q.slice(0, 180), rc: rc });
          }, 800);
        }, { passive: true });
      } catch (_) {}
    }

    // 3. Room-specific search bindings
    if (room === 'ledger') bindSearch('arcQuery', 'ledger', 'arcCount', 'arcEmpty');
    if (room === 'eo-trump' || room === 'eo-jfk') bindSearch('eolQ', room, 'eolCount', 'eolEmpty');
    if (room === 'scif') bindSearch('q', 'scif', 'count', 'empty');
    if (room === 'x') bindSearch('q', 'x', 'count', null);
    if (room === 'search') {
      var ftInp = document.getElementById('ft-q');
      var ftForm = document.getElementById('ft-form');
      if (ftForm && ftInp) {
        ftForm.addEventListener('submit', function () {
          setTimeout(function () {
            var q = String(ftInp.value || '').trim();
            if (!q) return;
            var out = document.getElementById('ft-out');
            var hits = out ? out.querySelectorAll('.ft-hit').length : null;
            rememberSearch(q, 'search', hits);
            push('search', { r: 'search', q: q.slice(0, 180), rc: hits });
          }, 300);
        });
      }
    }

    // 4. Hash-based deep-link opens (Ledger drops, EO binders)
    function checkHash() {
      try {
        var h = location.hash || '';
        if (!h) return;
        if (room === 'ledger' && /^#drop-\d+/i.test(h)) {
          push('drop_open', { r: 'ledger', k: h.slice(1) });
        } else if ((room === 'eo-trump' || room === 'eo-jfk') && /^#eo-/i.test(h)) {
          push('eo_open', { r: room, k: h.slice(1) });
        }
      } catch (_) {}
    }
    checkHash();
    window.addEventListener('hashchange', checkHash, { passive: true });

    // 5. Delegated click tracking (outbound, PDFs, drops, EOs, SCI[F], Rumble, X)
    document.addEventListener('click', function (e) {
      try {
        var el = e.target;
        if (!el || !el.closest) return;

        var binder = el.closest('button.binder[data-eo]');
        if (binder) {
          var eoNum = binder.getAttribute('data-eo') || '';
          if (eoNum) push('eo_open', { r: room, k: 'EO ' + eoNum });
          return;
        }

        var folioPdf = el.closest('#folioPdf, #folioLinks a');
        if (folioPdf) {
          var href = folioPdf.getAttribute('href') || folioPdf.textContent || 'eo-pdf';
          push('eo_pdf', { r: room, k: String(href).slice(0, 200) });
          return;
        }

        var scifDl = el.closest('#vdl, #vtab');
        if (scifDl) {
          var dlHref = scifDl.getAttribute('href') || document.title || 'scif-pdf';
          push('scif_download', { r: 'scif', k: String(dlHref).slice(0, 200) });
          return;
        }

        if (room === 'scif') {
          var docNode = el.closest('[data-id]');
          if (docNode) {
            var did = docNode.getAttribute('data-id') || '';
            if (did) push('scif_open', { r: 'scif', k: did.slice(0, 200) });
          }
        }

        if (room === 'ledger') {
          var srcLink = el.closest('a.src');
          if (srcLink) {
            push('source_click', { r: 'ledger', k: (srcLink.getAttribute('href') || srcLink.textContent || '').slice(0, 200) });
            return;
          }
          var dropImg = el.closest('li.arc-row img');
          if (dropImg) {
            var row = dropImg.closest('li.arc-row');
            push('drop_lightbox', { r: 'ledger', k: (row && row.id) ? row.id : 'drop-img' });
            return;
          }
          var dropRow = el.closest('li.arc-row[id^="drop-"]');
          if (dropRow && el.closest('a, button, summary')) {
            push('drop_open', { r: 'ledger', k: dropRow.id });
          }
        }

        var rumbleEl = el.closest('#vout, #prumble, a[href*="rumble.com"]');
        if (rumbleEl) {
          push('rumble_click', { r: room, k: (rumbleEl.getAttribute('href') || 'rumble').slice(0, 200) });
          return;
        }

        var link = el.closest('a[href]');
        if (link) {
          var rawHref = link.getAttribute('href') || '';
          if (!rawHref || rawHref.charAt(0) === '#' || rawHref.indexOf('javascript:') === 0) return;
          var u;
          try { u = new URL(link.href, location.href); } catch (_) { return; }
          if (/\.pdf($|\?)/i.test(u.pathname)) {
            push(room === 'scif' ? 'scif_download' : 'pdf_download', { k: (u.hostname + u.pathname).slice(0, 200) });
          } else if (u.hostname && u.hostname !== location.hostname && u.hostname.indexOf('therubberduck.net') === -1) {
            push('outbound_click', { k: (u.hostname + u.pathname).slice(0, 200) });
          }
        }
      } catch (_) {}
    }, { passive: true });

    // 6. Media Intelligence: Red Pill Album & site-wide Duck Pod (via trdpod:state, zero edits to duckpod.js)
    var audioState = { key: '', title: '', idx: -1, playing: false, maxT: 0, dur: 0, playLogged: false, endedLogged: false };

    function audioKey(d) {
      return String(d.src || 'album') + ':' + String(d.i != null ? d.i : '') + ':' + String(d.title || '');
    }

    function sendAudioAbandon() {
      try {
        if (!audioState.playLogged || audioState.endedLogged || !audioState.title) return;
        var pct = audioState.dur > 0 ? Math.min(100, Math.round((audioState.maxT / audioState.dur) * 100)) : 0;
        if (pct >= 90) {
          push('audio_complete', { r: 'album', k: audioState.title, m: { i: audioState.idx, sec: Math.round(audioState.maxT), dur: Math.round(audioState.dur), pct: pct } });
        } else if (audioState.maxT >= 2) {
          push('audio_abandon', { r: 'album', k: audioState.title, m: { i: audioState.idx, sec: Math.round(audioState.maxT), dur: Math.round(audioState.dur), pct: pct } });
        }
        audioState.endedLogged = true;
      } catch (_) {}
    }

    document.addEventListener('trdpod:state', function (e) {
      try {
        var d = e && e.detail;
        if (!d || !d.title) return;
        var k = audioKey(d);
        var t = Number(d.t || 0);
        var dur = Number(d.d || 0);

        if (audioState.key && audioState.key !== k) {
          if (audioState.playLogged && !audioState.endedLogged) {
            var prevPct = audioState.dur > 0 ? Math.min(100, Math.round((audioState.maxT / audioState.dur) * 100)) : 0;
            if (prevPct >= 90) {
              push('audio_complete', { r: 'album', k: audioState.title, m: { i: audioState.idx, sec: Math.round(audioState.maxT), dur: Math.round(audioState.dur), pct: prevPct } });
            } else {
              push('audio_skip', { r: 'album', k: audioState.title, m: { i: audioState.idx, sec: Math.round(audioState.maxT), dur: Math.round(audioState.dur), pct: prevPct } });
            }
          }
          audioState = { key: k, title: d.title, idx: d.i, playing: !!d.playing, maxT: t, dur: dur, playLogged: false, endedLogged: false };
        } else if (!audioState.key) {
          audioState.key = k;
          audioState.title = d.title;
          audioState.idx = d.i;
          audioState.dur = dur;
        }

        if (dur > 0) audioState.dur = dur;
        if (t > audioState.maxT) audioState.maxT = t;
        audioState.playing = !!d.playing;

        if (d.playing && !audioState.playLogged) {
          audioState.playLogged = true;
          push('audio_play', { r: 'album', k: d.title, m: { i: d.i, dur: Math.round(dur) } });
        }

        if (audioState.playLogged && !audioState.endedLogged && dur > 0 && t / dur >= 0.92) {
          audioState.endedLogged = true;
          push('audio_complete', { r: 'album', k: d.title, m: { i: d.i, sec: Math.round(t), dur: Math.round(dur), pct: 100 } });
        }
      } catch (_) {}
    });

    // 7. Video Room & Listening Room open + 30s active heartbeat
    if (room === 'video' || room === 'listen') {
      var openType = room === 'video' ? 'video_open' : 'listen_open';
      var hbType = room === 'video' ? 'video_heartbeat' : 'listen_heartbeat';
      push(openType, { r: room, k: path });
      var hbCount = 0;
      setInterval(function () {
        if (document.visibilityState === 'hidden') return;
        hbCount++;
        if (hbCount > 120) return;
        push(hbType, { r: room, k: path, m: { sec: hbCount * 30 } });
      }, 30000);
    }

    try {
      window.trdIntel = {
        event: function (type, opts) { try { push(type, opts || {}); } catch (_) {} },
        visit: function () { return readVisit(); }
      };
    } catch (_) {}
  } catch (_) {}
})();
