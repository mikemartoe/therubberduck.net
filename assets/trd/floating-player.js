/* The Rubber Duck: floating mini player (preview, Jan 1, 2027).
   Duck: "when the user is in the DC watch room and they click on a player that would take them
   away from the site, that you can open a pop-up player right there that can float while the
   user stays on the site, from page to page" ... "so we can keep them on the site while they
   watch a live stream".

   - A small floating window that plays a live stream (YouTube, Rumble, the Senate Capitol cam)
     on top of the site. Close, expand, mute, drag (snaps to a corner).
   - Keeps playing from page to page: while it is open, links to other pages on this site swap
     the page in place (same idea as the Duck Pod's soft navigation) instead of loading a new
     page, so the player is never torn down. Back and Forward work the same way. If a page
     cannot be swapped safely, it loads normally (the stream then stops).
   - Music: starting a stream pauses the Duck Pod music and remembers where it was. Closing the
     stream leaves the music paused, ready to carry on from that spot. If the music starts again
     while the stream is open, the stream goes quiet (muted).
   - Reusable: any link or button with data-trd-float="<embed address>" opens it, and
     window.trdFloat.open({ src, title, back }) opens it from code (used for live shows).
   Loaded sitewide by site-chrome.js. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.trdFloat) return;

  var HOUSE_CHANNEL = 'UCqU8qiVHYmLsF0JIMByCTvw'; /* US House Clerk on YouTube, linked from live.house.gov */
  var STATE_KEY = 'trdFloat.v1';
  var box = null, media = null, cur = null, open_ = false, expanded = false, muted = false;
  var musicWasPlaying = false, musicAt = 0, quietNote = null;

  function swapTheme() { return /^\/swap-shop(\/|$)/.test(location.pathname); }
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---------- sources ---------- */
  function ytId(u) {
    var m = String(u || '').match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|embed\/|shorts\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? m[1] : '';
  }
  function ytEmbed(id) {
    return 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&playsinline=1&rel=0&enablejsapi=1&origin=' + encodeURIComponent(location.origin);
  }
  /* Turn a normal link into something that can play inside the floating player, or null. */
  function embedFor(href) {
    var u; try { u = new URL(href, location.href); } catch (e) { return null; }
    var h = u.hostname.replace(/^www\./, '');
    /* A channel's current live broadcast (used by Israel Watch for the Al-Aqsa channels). */
    if ((h === 'youtube-nocookie.com' || h === 'youtube.com') && /^\/embed\/live_stream$/.test(u.pathname) && /^UC[A-Za-z0-9_-]{22}$/.test(u.searchParams.get('channel') || '')) {
      return { kind: 'youtube', src: 'https://www.youtube-nocookie.com/embed/live_stream?channel=' + u.searchParams.get('channel') + '&autoplay=1&playsinline=1&enablejsapi=1' };
    }
    var id = ytId(u.href);
    if (id) return { kind: 'youtube', src: ytEmbed(id) };
    if (h === 'live.house.gov') return { kind: 'youtube', src: 'https://www.youtube-nocookie.com/embed/live_stream?channel=' + HOUSE_CHANNEL + '&autoplay=1&playsinline=1&enablejsapi=1', house: true };
    if (h === 'senate.gov' && /^\/(general\/capcam\.htm|isvp\/)/.test(u.pathname)) return { kind: 'frame', src: 'https://www.senate.gov/isvp/capcam.html' };
    if (h === 'rumble.com' && /^\/embed\//.test(u.pathname)) return { kind: 'frame', src: u.href };
    /* Israel Watch and Vatican Watch: official players that allow embedding. */
    if (h === 'watch.knesset.tv') return { kind: 'frame', src: u.href };
    if (h === 'wm.cast-tv.com' && /^\/player/.test(u.pathname)) return { kind: 'frame', src: u.href };
    return null;
  }

  /* ---------- music (Duck Pod) ---------- */
  function podAudio() { return W.trdPod && W.trdPod.audio ? W.trdPod.audio : null; }
  function musicPlaying() {
    var a = podAudio();
    if (a && !a.paused && !a.ended) return true;
    var st = null; try { st = W.trdPod && W.trdPod.state ? W.trdPod.state() : null; } catch (e) {}
    return !!(st && st.playing);
  }
  function musicTime() { var a = podAudio(); try { return a ? a.currentTime || 0 : 0; } catch (e) { return 0; } }
  function pauseMusic() {
    if (!musicPlaying()) return;
    musicWasPlaying = true;
    musicAt = musicTime();
    try { W.trdPod.pause(); } catch (e) { var a = podAudio(); if (a) a.pause(); }
    /* keep the remembered spot exact */
    var a2 = podAudio();
    try { if (a2 && musicAt && Math.abs(a2.currentTime - musicAt) > 1.5) a2.currentTime = musicAt; } catch (e) {}
  }
  function isPodMedia(m) { var a = podAudio(); return m === a || (m && m.closest && m.closest('#trd-pod')); }
  function onOtherPlay(e) {
    var m = e.target;
    if (!open_ || !m || !/^(AUDIO|VIDEO)$/.test(m.nodeName)) return;
    if (box && box.contains(m)) return;
    if (m.muted) return;
    /* music or another recording started: the stream goes quiet so they don't overlap */
    setMuted(true, true);
  }
  D.addEventListener('play', onOtherPlay, true);

  /* ---------- player window ---------- */
  var ICON = {
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    shrink: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    muted: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  function build() {
    if (box) return;
    box = D.createElement('section');
    box.id = 'trd-float';
    box.setAttribute('data-trd-keep', '');
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Floating live player');
    box.hidden = true;
    box.innerHTML =
      '<div class="tf-bar" data-tf-drag>' +
        '<button type="button" class="tf-btn tf-back" aria-label="Back to the page this stream came from" title="Back to the stream page">' + ICON.back + '</button>' +
        '<span class="tf-title"></span>' +
        '<button type="button" class="tf-btn tf-mute" aria-label="Mute the stream" aria-pressed="false" title="Mute">' + ICON.sound + '</button>' +
        '<button type="button" class="tf-btn tf-expand" aria-label="Make the player bigger" aria-pressed="false" title="Bigger">' + ICON.expand + '</button>' +
        '<button type="button" class="tf-btn tf-close" aria-label="Close the floating player" title="Close">' + ICON.close + '</button>' +
      '</div>' +
      '<div class="tf-stage"></div>' +
      '<p class="tf-note" hidden></p>';
    /* Lives on <html>, outside <body>, so page swaps never touch it (moving an iframe reloads it). */
    D.documentElement.appendChild(box);
    /* Top layer: stays above pop-up dialogs such as the newsletter sign-up. */
    if (typeof box.showPopover === 'function') {
      try { box.setAttribute('popover', 'manual'); } catch (e) {}
    }
    box.querySelector('.tf-close').addEventListener('click', function () { close(); });
    box.querySelector('.tf-expand').addEventListener('click', function () { setExpanded(!expanded); });
    box.querySelector('.tf-mute').addEventListener('click', function () { setMuted(!muted); });
    box.querySelector('.tf-back').addEventListener('click', function () {
      if (!cur || !cur.back) return;
      setExpanded(false);
      navigate(cur.back, true);
    });
    drag(box.querySelector('.tf-bar'));
    W.addEventListener('resize', function () { if (open_) place(corner); });
  }
  function theme() { if (box) box.classList.toggle('tf-swap', swapTheme()); }
  /* A pop-up <dialog> (newsletter sign-up) opened later goes above everything, even the top layer.
     Put the player back on top when that happens, without moving it (moving would reload the video). */
  function raise() {
    if (!open_ || !box || !box.hasAttribute('popover')) return;
    try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch (e) {}
    /* A modal pop-up (the newsletter sign-up) takes the clicks, even when the player still looks on top.
       Close that sign-up while the player is open so the player buttons work.
       Do not count that as the visitor dismissing the sign-up. */
    dismissBlockingSignup();
  }
  function dismissBlockingSignup() {
    var d = D.getElementById('trd-signup');
    if (!open_ || !d || !d.open) return;
    W.trdSignupSkipRemember = true;
    try { if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); } catch (e) {}
    setTimeout(function () { W.trdSignupSkipRemember = false; }, 0);
  }
  if (W.MutationObserver) {
    new MutationObserver(function (list) {
      if (!open_) return;
      for (var i = 0; i < list.length; i++) {
        var t = list[i].target;
        if (t.nodeName === 'DIALOG' && t.hasAttribute('open')) { setTimeout(raise, 0); return; }
      }
    }).observe(D.documentElement, { attributes: true, subtree: true, attributeFilter: ['open'] });
  }

  var corner = 'br';
  function place(c) {
    corner = c || corner;
    if (expanded) { box.style.left = box.style.top = box.style.right = box.style.bottom = ''; return; }
    var pad = 10, bottomPad = 12 + (W.innerWidth < 760 ? 8 : 0);
    box.style.left = box.style.right = box.style.top = box.style.bottom = '';
    if (corner.charAt(1) === 'r') box.style.right = pad + 'px'; else box.style.left = pad + 'px';
    if (corner.charAt(0) === 'b') box.style.bottom = 'calc(' + bottomPad + 'px + env(safe-area-inset-bottom, 0px))';
    else box.style.top = 'calc(' + (pad + 56) + 'px + env(safe-area-inset-top, 0px))';
  }
  function drag(handle) {
    var sx, sy, ox, oy, moving = false, pid = null;
    handle.addEventListener('pointerdown', function (e) {
      if (expanded || (e.target.closest && e.target.closest('button'))) return;
      var r = box.getBoundingClientRect();
      sx = e.clientX; sy = e.clientY; ox = r.left; oy = r.top; moving = true; pid = e.pointerId;
      try { handle.setPointerCapture(pid); } catch (x) {}
      box.classList.add('tf-dragging');
    });
    handle.addEventListener('pointermove', function (e) {
      if (!moving) return;
      var x = ox + e.clientX - sx, y = oy + e.clientY - sy;
      x = Math.max(4, Math.min(W.innerWidth - box.offsetWidth - 4, x));
      y = Math.max(4, Math.min(W.innerHeight - box.offsetHeight - 4, y));
      box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.right = 'auto'; box.style.bottom = 'auto';
    });
    function end() {
      if (!moving) return;
      moving = false; box.classList.remove('tf-dragging');
      var r = box.getBoundingClientRect();
      var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      place((cy < W.innerHeight / 2 ? 't' : 'b') + (cx < W.innerWidth / 2 ? 'l' : 'r'));
      saveState();
    }
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  function setExpanded(v) {
    expanded = !!v;
    box.classList.toggle('tf-big', expanded);
    var b = box.querySelector('.tf-expand');
    b.innerHTML = expanded ? ICON.shrink : ICON.expand;
    b.setAttribute('aria-pressed', expanded ? 'true' : 'false');
    b.setAttribute('aria-label', expanded ? 'Make the player small again' : 'Make the player bigger');
    place(corner);
    saveState();
  }
  W.addEventListener('message', function (e) {
    if (!open_ || !media || !cur || e.source !== media.contentWindow) return;
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (x) { return; } }
    if (!d || d.event !== 'onError') return;
    var note = box.querySelector('.tf-note');
    if (cur.house || /House Floor/i.test(cur.title || '')) {
      note.textContent = '';
      note.appendChild(D.createTextNode('The House floor is not live right now. It only plays while the House is in session. '));
      var fa = D.createElement('a');
      fa.href = cur.fallback || 'https://live.house.gov/'; fa.target = '_blank'; fa.rel = 'noopener';
      fa.textContent = 'Open live.house.gov';
      note.appendChild(fa);
      note.hidden = false;
    }
  });
  function ytCmd(func, args) {

    try { media && media.contentWindow && media.contentWindow.postMessage(JSON.stringify({ event: 'command', func: func, args: args || [] }), '*'); } catch (e) {}
  }
  function setMuted(v, becauseMusic) {
    muted = !!v;
    if (media) {
      if (cur && cur.kind === 'youtube') ytCmd(muted ? 'mute' : 'unMute');
      else if (media.tagName === 'VIDEO') media.muted = muted;
      else {
        /* Other embedded players: no mute control from outside, so turn the sound off by
           reloading is not wanted; instead lower with the player's own controls. */
      }
    }
    var b = box.querySelector('.tf-mute');
    b.innerHTML = muted ? ICON.muted : ICON.sound;
    b.setAttribute('aria-pressed', muted ? 'true' : 'false');
    b.setAttribute('aria-label', muted ? 'Turn the stream sound on' : 'Mute the stream');
    var note = box.querySelector('.tf-note');
    if (becauseMusic && muted) { note.textContent = 'Stream muted while the music plays.'; note.hidden = false; clearTimeout(quietNote); quietNote = setTimeout(function () { note.hidden = true; }, 3500); }
    else note.hidden = true;
  }

  function makeMedia(item) {
    var stage = box.querySelector('.tf-stage');
    stage.innerHTML = '';
    var f = D.createElement('iframe');
    f.title = item.title || 'Live stream';
    f.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen');
    f.setAttribute('allowfullscreen', '');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.src = item.src;
    stage.appendChild(f);
    media = f;
    if (item.kind === 'youtube') {
      f.addEventListener('load', function () {
        try { f.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'trd-float' }), '*'); } catch (e) {}
        if (muted) ytCmd('mute');
      });
    }
  }

  function open(item) {
    build();
    theme();
    var src = item.src;
    var kind = item.kind || (/youtube(-nocookie)?\.com\/embed\//.test(src) ? 'youtube' : 'frame');
    if (kind === 'youtube' && src.indexOf('enablejsapi') < 0) src += (src.indexOf('?') < 0 ? '?' : '&') + 'enablejsapi=1&playsinline=1';
    var same = open_ && cur && cur.src === src;
    cur = { src: src, kind: kind, title: item.title || 'Live stream', back: item.back || location.href, note: item.note || '', fallback: item.fallback || '', fallbackLabel: item.fallbackLabel || '' };
    if (!same) makeMedia(cur);
    box.querySelector('.tf-title').textContent = cur.title;
    box.querySelector('.tf-back').hidden = !cur.back;
    box.hidden = false;
    if (box.hasAttribute('popover')) { try { if (!box.matches(':popover-open')) box.showPopover(); } catch (e) {} }
    open_ = true;
    box.classList.add('tf-open');
    place(corner);
    pauseMusic();
    if (!same) setMuted(false);
    dismissBlockingSignup();
    var note = box.querySelector('.tf-note');
    note.textContent = '';
    if (cur.note) {
      note.appendChild(D.createTextNode(cur.note + ' '));
      if (cur.fallback) {
        var fa = D.createElement('a');
        fa.href = cur.fallback; fa.target = '_blank'; fa.rel = 'noopener';
        fa.textContent = cur.fallbackLabel || 'Open the original site';
        note.appendChild(fa);
      }
      note.hidden = false;
    } else note.hidden = true;
    saveState();
    D.dispatchEvent(new CustomEvent('trdfloat:open'));
  }
  function close() {
    if (!box) return;
    open_ = false;
    box.classList.remove('tf-open', 'tf-big');
    expanded = false;
    box.querySelector('.tf-stage').innerHTML = '';
    media = null;
    if (box.hasAttribute('popover')) { try { if (box.matches(':popover-open')) box.hidePopover(); } catch (e) {} }
    box.hidden = true;
    ss(STATE_KEY, null);
    /* Music stays paused where it was; the visitor taps play to carry on. */
    D.dispatchEvent(new CustomEvent('trdfloat:close', { detail: { musicWasPlaying: musicWasPlaying, musicAt: musicAt } }));
  }
  function saveState() {
    if (!open_ || !cur) return;
    ss(STATE_KEY, JSON.stringify({ src: cur.src, kind: cur.kind, title: cur.title, back: cur.back, note: cur.note, corner: corner }));
  }

  /* ---------- DC Watch wiring ---------- */
  function dcTitle(el) { return el.getAttribute('data-title') || 'DC Watch live camera'; }
  function wireDC() {
    if (!/^\/(dc|israel|vatican)-watch(\/|$)/.test(location.pathname)) return;
    D.querySelectorAll('.dc-play[data-yt]').forEach(function (b) {
      if (b.getAttribute('data-tf-wired')) return;
      b.setAttribute('data-tf-wired', '1');
      b.setAttribute('aria-label', (b.getAttribute('aria-label') || 'Play live camera').replace(/\s*\(.*?\)\s*$/, '') + ' in the floating player');
    });
  }
  function dcCameraFor(link) {
    var h = link.getAttribute('href') || '';
    if (/live\.house\.gov/.test(h)) return { title: 'House Floor Live', note: 'House floor video from the U.S. House Clerk on YouTube. It plays while the House is in session.' };
    if (/senate\.gov\/general\/capcam/.test(h)) return { title: 'U.S. Capitol Live' };
    var sec = link.closest && link.closest('.dc-cam');
    var t = sec && sec.querySelector('h2');
    return { title: t ? t.textContent.trim().split(':')[0] + ' live camera' : 'DC Watch live camera' };
  }

  D.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var t = e.target;
    if (!t || !t.closest) return;
    /* DC Watch camera play buttons: play in the floating player */
    var play = t.closest('.dc-play[data-yt]');
    if (play && /^\/(dc|israel|vatican)-watch(\/|$)/.test(location.pathname)) {
      e.preventDefault(); e.stopImmediatePropagation();
      var id = play.getAttribute('data-yt');
      open({ kind: 'youtube', src: ytEmbed(id), title: dcTitle(play), back: location.href.split('#')[0] });
      return;
    }
    var fl = t.closest('[data-trd-float]');
    if (fl) {
      e.preventDefault(); e.stopImmediatePropagation();
      var s = fl.getAttribute('data-trd-float');
      var em = embedFor(s) || { kind: 'frame', src: s };
      open({ kind: em.kind, src: em.src, title: fl.getAttribute('data-trd-float-title') || fl.textContent.trim() || 'Live stream', back: fl.getAttribute('data-trd-float-back') || location.href });
      return;
    }
    var a = t.closest('a[href]');
    if (!a) return;
    if (/^\/(dc|israel|vatican)-watch(\/|$)/.test(location.pathname)) {
      var em2 = embedFor(a.href);
      if (em2 && a.target === '_blank') {
        e.preventDefault(); e.stopImmediatePropagation();
        var info = dcCameraFor(a);
        open({ kind: em2.kind, src: em2.src, title: info.title, note: info.note || '', fallback: info.note ? a.href : '', fallbackLabel: 'Open live.house.gov', back: location.href.split('#')[0] });
        return;
      }
    }
    /* While the player is open, move between pages on this site without reloading. */
    if (!open_) return;
    var u = softTarget(a, e);
    if (!u) return;
    e.preventDefault(); e.stopImmediatePropagation();
    navigate(u.href, true);
  }, true);

  /* ---------- staying on the site: swap pages in place ---------- */
  var navToken = 0;
  function softTarget(a, e) {
    if (!a || !a.href) return null;
    if (a.target && a.target !== '_self') return null;
    if (a.hasAttribute('download') || a.hasAttribute('data-trd-full') || /\bexternal\b/.test(a.rel || '')) return null;
    var raw = a.getAttribute('href') || '';
    if (raw.charAt(0) === '#') return null;
    var u; try { u = new URL(a.href, location.href); } catch (x) { return null; }
    if (u.origin !== location.origin || !/^https?:$/.test(u.protocol)) return null;
    if (/^\/(studio|api|intel)(\/|$)/.test(u.pathname)) return null;
    var last = u.pathname.split('/').pop();
    if (last.indexOf('.') >= 0 && !/\.html?$/i.test(last)) return null;
    if (u.pathname === location.pathname && u.search === location.search && u.hash) return null;
    return u;
  }
  function kept(n) { return n === box || n.id === 'trd-pod' || n.id === 'trd-float'; }
  function isHeadAsset(n) {
    if (n.nodeType !== 1) return false;
    if (n.hasAttribute('data-trd-keep') || n.hasAttribute('data-trd-site-chrome') || n.hasAttribute('data-trd-float-css') || n.hasAttribute('data-trd-appnav')) return false;
    var tag = n.nodeName;
    if (tag === 'STYLE') return true;
    if (tag === 'LINK') return /\b(stylesheet|canonical|preload)\b/i.test(n.rel || '');
    if (tag === 'META') return /^(description|theme-color|robots)$/i.test(n.name || '') || /^og:/i.test(n.getAttribute('property') || '') || /^twitter:/i.test(n.name || '');
    if (tag === 'SCRIPT') return !/gc\.zgo\.at/.test(n.getAttribute('src') || '');
    return false;
  }
  function scriptKind(s) {
    var t = (s.getAttribute('type') || '').toLowerCase();
    if (!t || /^(text|application)\/(java|ecma)script$/.test(t)) return 'js';
    return 'other';
  }

  /* document.write during a swap: put the written tags right after the writing script */
  var writingAfter = null, written = [];
  var realWrite = D.write, realWriteln = D.writeln;
  function fakeWrite(str) {
    var anchor = D.currentScript || writingAfter;
    if (!anchor || !anchor.parentNode) return realWrite.call(D, str);
    var tpl = D.createElement('template');
    tpl.innerHTML = String(str);
    var nodes = [].slice.call(tpl.content.childNodes);
    var ref = anchor;
    nodes.forEach(function (n) {
      var c = n.nodeType === 1 && n.nodeName === 'SCRIPT' ? D.createElement('script') : n;
      if (c !== n) { [].forEach.call(n.attributes, function (a) { c.setAttribute(a.name, a.value); }); c.text = n.text; }
      ref.parentNode.insertBefore(c, ref.nextSibling);
      ref = c;
      if (c.nodeType === 1 && c.nodeName === 'SCRIPT') written.push(c);
    });
  }

  function runInline(old) {
    var s = D.createElement('script');
    [].forEach.call(old.attributes, function (a) { if (a.name !== 'type') s.setAttribute(a.name, a.value); });
    s.text = '(function(){' + old.text + '\n}).call(window);';
    old.parentNode.replaceChild(s, old);
    return s;
  }
  function loadExternal(s) {
    return new Promise(function (res) {
      var done = false;
      function fin() { if (!done) { done = true; res(); } }
      s.addEventListener('load', fin); s.addEventListener('error', fin);
      setTimeout(fin, 8000);
      var n = D.createElement('script');
      [].forEach.call(s.attributes, function (a) { if (a.name !== 'defer' && a.name !== 'async') n.setAttribute(a.name, a.value); });
      n.addEventListener('load', fin); n.addEventListener('error', fin);
      s.parentNode.replaceChild(n, s);
    });
  }
  function fireReady(target, type) {
    try { target.dispatchEvent(new Event(type)); } catch (e) {}
  }

  function runPageScripts(list) {
    var deferred = [];
    var chain = Promise.resolve();
    /* Pretend the page is still loading while its scripts start, so scripts that wait for
       DOMContentLoaded (the Q Drop Ledger does) wait for the deferred data files, as on a normal load. */
    var hadRS = Object.prototype.hasOwnProperty.call(D, 'readyState');
    try { Object.defineProperty(D, 'readyState', { configurable: true, get: function () { return 'loading'; } }); } catch (e) {}
    function realReady() { try { delete D.readyState; } catch (e) {} }
    function track(on) { try { if (W.trdPod && W.trdPod.trackPageScripts) W.trdPod.trackPageScripts(on); } catch (e) {} }
    track(true);
    var dw = D.write, dwl = D.writeln;
    function step(s) {
      return function () {
        if (!s.parentNode) return;
        if (scriptKind(s) !== 'js') return;
        if (s.src) {
          if (s.hasAttribute('data-trd-keep') && alreadyLoaded(s.src)) return;
          if (s.hasAttribute('async')) { loadExternal(s); return; }
          return loadExternal(s);
        }
        var ran = runInline(s);
        writingAfter = ran;
        writingAfter = null;
        var extra = written; written = [];
        var p = Promise.resolve();
        extra.forEach(function (x) { p = p.then(function () { return x.src ? loadExternal(x) : undefined; }); });
        return p;
      };
    }
    list.forEach(function (s) {
      if (s.hasAttribute('defer') && s.src) { deferred.push(s); return; }
      chain = chain.then(step(s));
    });
    deferred.forEach(function (s) { chain = chain.then(step(s)); });
    D.write = fakeWrite; D.writeln = fakeWrite;
    return chain.then(function () {
      D.write = dw; D.writeln = dwl;
      realReady();
      fireReady(D, 'DOMContentLoaded');
      fireReady(W, 'load');
      track(false);
    }, function (err) { D.write = dw; D.writeln = dwl; realReady(); track(false); throw err; });
  }
  var loadedAtStart = {};
  function alreadyLoaded(src) {
    var key = new URL(src, location.href).pathname;
    return !!loadedAtStart[key];
  }
  function rememberLoaded() {
    [].forEach.call(D.querySelectorAll('script[src]'), function (s) { try { loadedAtStart[new URL(s.src, location.href).pathname] = 1; } catch (e) {} });
  }

  function swap(doc, url) {
    if (W.trdPod && W.trdPod.leavePage) { try { W.trdPod.leavePage(); } catch (e) {} }
    D.title = doc.title;
    ['lang', 'class', 'data-theme', 'style', 'dir'].forEach(function (a) {
      var v = doc.documentElement.getAttribute(a);
      if (v == null) D.documentElement.removeAttribute(a); else D.documentElement.setAttribute(a, v);
    });
    var head = D.head;
    [].slice.call(head.children).forEach(function (n) { if (isHeadAsset(n)) n.remove(); });
    var scripts = [];
    [].forEach.call(doc.head.children, function (n) {
      if (!isHeadAsset(n)) return;
      var c = importScriptSafe(n);
      head.appendChild(c);
      if (c.nodeName === 'SCRIPT') scripts.push(c);
    });
    var b = D.body;
    [].slice.call(b.attributes).forEach(function (a) { b.removeAttribute(a.name); });
    [].forEach.call(doc.body.attributes, function (a) { b.setAttribute(a.name, a.value); });
    [].slice.call(b.childNodes).forEach(function (n) { if (!kept(n)) b.removeChild(n); });
    var pod = D.getElementById('trd-pod');
    [].slice.call(doc.body.childNodes).forEach(function (n) {
      if (n.nodeType === 1 && (n.id === 'trd-pod' || n.id === 'trd-float')) return;
      var c = importScriptSafe(n);
      if (pod && pod.parentNode === b) b.insertBefore(c, pod); else b.appendChild(c);
    });
    [].forEach.call(b.querySelectorAll('script'), function (s) { scripts.push(s); });
    restoreTypes(D);
    return runPageScripts(scripts).then(function () {
      theme();
      try { D.dispatchEvent(new CustomEvent('trdfloat:page')); } catch (e) {}
      if (W.trdPod && W.trdPod.syncPath) { try { W.trdPod.syncPath(); } catch (e) {} }
      wireDC();
      addShowButton();
      if (/^\/watch\/?/.test(location.pathname) && W.MutationObserver && !W.__trdFloatWatchMO) {
        W.__trdFloatWatchMO = new MutationObserver(function () { addShowButton(); });
        W.__trdFloatWatchMO.observe(D.body, { childList: true, subtree: true });
      }
      if (W.trdPod && W.trdPod.refresh) { try { W.trdPod.refresh(); } catch (e) {} }
      if (W.goatcounter && typeof W.goatcounter.count === 'function') { try { W.goatcounter.count({ path: location.pathname, title: D.title }); } catch (x) {} }
    });
  }
  /* Scripts copied from the fetched page must not run while being inserted; mark them and run later. */
  function importScriptSafe(n) {
    var c;
    if (n.nodeType === 1 && n.nodeName === 'SCRIPT') {
      c = D.createElement('script');
      [].forEach.call(n.attributes, function (a) { c.setAttribute(a.name, a.value); });
      c.text = n.text;
      c.setAttribute('type', 'text/x-trd-float-wait');
      c.setAttribute('data-tf-type', n.getAttribute('type') || '');
      return c;
    }
    c = D.importNode(n, true);
    if (c.nodeType === 1) {
      if (c.nodeName === 'SCRIPT') { c.setAttribute('data-tf-type', c.getAttribute('type') || ''); c.setAttribute('type', 'text/x-trd-float-wait'); }
      [].forEach.call(c.querySelectorAll ? c.querySelectorAll('script') : [], function (s) { s.setAttribute('data-tf-type', s.getAttribute('type') || ''); s.setAttribute('type', 'text/x-trd-float-wait'); });
    }
    return c;
  }
  function restoreTypes(scope) {
    [].forEach.call(scope.querySelectorAll('script[type="text/x-trd-float-wait"]'), function (s) {
      var t = s.getAttribute('data-tf-type'); s.removeAttribute('data-tf-type');
      if (t) s.setAttribute('type', t); else s.removeAttribute('type');
    });
  }

  function navigate(href, push, y) {
    var token = ++navToken;
    return fetch(href.split('#')[0], { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok || !/text\/html/i.test(r.headers.get('content-type') || '')) throw new Error('not html');
      return r.text();
    }).then(function (html) {
      if (token !== navToken) return;
      var doc = new DOMParser().parseFromString(html, 'text/html');
      if (doc.querySelector('meta[http-equiv="refresh" i],script[type="module"]')) throw new Error('full');
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      try { history.replaceState(Object.assign({}, history.state, { tfy: W.scrollY }), ''); } catch (x) {}
      if (push) history.pushState({ tf: 1, tfy: 0 }, '', href);
      /* hold scripts until we run them in order */
      var p = swap(doc, href);
      var target = location.hash && D.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (target) target.scrollIntoView(); else W.scrollTo(0, y || 0);
      return p;
    }).catch(function () {
      if (token !== navToken) return;
      if (push) location.assign(href); else location.replace(href);
    });
  }

  W.addEventListener('popstate', function (e) {
    if (!open_) return;
    e.stopImmediatePropagation();
    navigate(location.href, false, e.state && (e.state.tfy || e.state.y));
  }, true);

  /* If the page is left for real while the player is open (reload, typed address), remember it
     so the next page can offer to reopen it. */
  W.addEventListener('pagehide', function () { saveState(); });

  /* ---------- live shows: "Keep watching while you browse" on the Video Room live player ---------- */
  function addShowButton() {
    var wl = D.getElementById('trd-watch-live');
    if (!wl || wl.hidden || wl.querySelector('.tf-keep')) return;
    var f = wl.querySelector('.wl-frame iframe');
    if (!f) return;
    var btn = D.createElement('button');
    btn.type = 'button';
    btn.className = 'tf-keep';
    btn.textContent = 'Keep watching while you browse';
    btn.addEventListener('click', function () {
      var src = f.src;
      var em = embedFor(src) || { kind: 'frame', src: src };
      var t = wl.querySelector('.wl-title');
      open({ kind: em.kind, src: em.src, title: t ? t.textContent.trim() : 'The Rubber Duck live', back: location.href });
    });
    var actions = wl.querySelector('.wl-actions') || wl;
    actions.appendChild(btn);
  }
  function pageReady() {
    rememberLoaded(); wireDC(); addShowButton();
    /* The Video Room adds its live show player after it reads live.json, so watch for it. */
    if (/^\/watch\/?/.test(location.pathname) && W.MutationObserver) {
      var mo = new MutationObserver(function () { addShowButton(); });
      mo.observe(D.body, { childList: true, subtree: true });
    }
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', pageReady);
  else pageReady();

  W.trdFloat = {
    open: open, close: close, active: function () { return open_; },
    navigate: navigate, current: function () { return cur; },
    music: function () { return { wasPlaying: musicWasPlaying, at: musicAt }; },
    frame: function () { return media; }
  };
})();
