/* The Rubber Duck: sitewide Share button + web app Back/Home coverage (Dec 26, 2026).
   Duck: "I need a noticeable share button in the upper right area of every page, every room, etc,
   on the site and on the web app in particular, make sure those back buttons and home buttons are
   there too, cause we don't want the user to hit the rubber duck hero mast on the top to take them
   out of the app every time."

   Loaded on every page by a small script tag before </body>, and injected by sw.js for any page
   that does not carry the tag yet.
   - SHARE: navy-and-gold pill, upper right. On the website it sits in a slim navy rail at the top,
     right-aligned, so it never covers the top-nav search, menu, Install App, ON AIR sign or headings.
     Inside the web app it sits on the right side of the Back + Home bar.
     Swap Shop & Exchange uses its obsidian / liquid chrome / ruby theme (zero gold).
     Facebook sits alongside the Share button and shares this page's canonical link.
     Tap: native share sheet when the browser has one; otherwise the link is copied and a
     "Link copied!" confirmation shows, with quick Copy link and Share on X buttons.
     The shared link is the current page URL without internal app flags (?app=1, ?source=pwa).
   - Web app: Back + Home appear on every room and subpage opened from /app/ or running in the
     installed app, including pages that never loaded assets/trd/app-nav.js.
   - Web app masthead: inside the web app, the top Rubber Duck logo/masthead that points at the
     website home (/) goes to the web app home (/app/) instead. Website visits are unchanged. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.trdSiteChrome) return;
  W.trdSiteChrome = true;

  var path = location.pathname;
  var onAppHome = path === '/app/' || path === '/app' || path === '/app/index.html';
  var swap = /^\/swap-shop(\/|$)/.test(path);

  function ss(k, v) {
    try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; }
  }
  function standalone() {
    try { return (W.matchMedia && W.matchMedia('(display-mode: standalone)').matches) || W.navigator.standalone === true; } catch (e) { return false; }
  }
  function appFlagInUrl() {
    try {
      var q = new URLSearchParams(location.search);
      return q.get('app') === '1' || q.get('source') === 'pwa';
    } catch (e) { return false; }
  }
  if (onAppHome || appFlagInUrl()) ss('trd-app-nav', '1');
  function inApp() {
    if (onAppHome) return true;
    if (standalone() || appFlagInUrl()) return true;
    if (ss('trd-app-nav') === '1') return true;
    try {
      var r = D.referrer && new URL(D.referrer);
      if (r && r.origin === location.origin && /^\/app(\/|$|\/index\.html$)/.test(r.pathname)) { ss('trd-app-nav', '1'); return true; }
    } catch (e) {}
    return false;
  }

  var SHARE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="M7.5 7.5 12 3l4.5 4.5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  var BACK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  var HOME_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/></svg>';
  var X_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"/></svg>';

  var FB_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg>';
  var FB_LABELS = {
    ar: 'شارك على فيسبوك',
    de: 'Auf Facebook teilen',
    es: 'Compartir en Facebook',
    fr: 'Partager sur Facebook',
    ja: 'Facebookでシェア',
    nl: 'Delen op Facebook',
    pt: 'Compartilhar no Facebook',
    ru: 'Поделиться в Facebook'
  };
  function fbAria() {
    var lang = (D.documentElement.getAttribute('lang') || 'en').toLowerCase().split('-')[0];
    return FB_LABELS[lang] || 'Share on Facebook';
  }

  var css =
    '.trd-sharebar{position:relative;z-index:2147482900;display:flex;justify-content:flex-end;align-items:center;gap:10px;box-sizing:border-box;padding:6px 12px;padding-top:calc(6px + env(safe-area-inset-top,0px));background:#0C1020;border-bottom:1px solid #6F5A33}' +
    '.trd-sharebtn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;min-width:44px;padding:0 16px;border-radius:999px;border:1.5px solid #E4C98A;background:linear-gradient(180deg,#E4C98A,#D0AF6C);color:#1a1405;font:800 13px/1 Cinzel,"Times New Roman",Times,serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer;white-space:nowrap;box-shadow:0 0 0 2px rgba(228,201,138,.28),0 4px 16px rgba(208,175,108,.35);-webkit-tap-highlight-color:transparent}' +
    '.trd-sharebtn:hover{background:linear-gradient(180deg,#f3e0ae,#E4C98A)}' +
    '.trd-sharebtn:focus-visible{outline:3px solid #fff3cf;outline-offset:2px}' +
    '.trd-sharebtn svg{width:18px;height:18px;flex:none}' +
    '.trd-appnav .trd-sharebtn,.appnav .trd-sharebtn,.tab .trd-sharebtn{margin-left:auto}' +
    '.trd-appnav .trd-appnav-lbl{display:none}' +
    '.trd-appnav{position:relative;z-index:2147483000;background:#0C1020;border-bottom:1px solid #6F5A33;padding:8px 12px;padding-top:calc(8px + env(safe-area-inset-top,0px));font-family:Cinzel,"Times New Roman",Times,serif}' +
    '.trd-appnav-in{max-width:1200px;margin:0 auto;display:flex;align-items:center;gap:10px}' +
    '.trd-appnav button,.trd-appnav a{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:44px;padding:0 16px;border-radius:8px;font:700 13px/1 Cinzel,"Times New Roman",Times,serif;letter-spacing:.1em;text-transform:uppercase;white-space:nowrap;cursor:pointer;text-decoration:none;-webkit-tap-highlight-color:transparent}' +
    '.trd-appnav .trd-appnav-back{border:1px solid rgba(228,201,138,.75);background:#1C2444;color:#E4C98A}' +
    '.trd-appnav .trd-appnav-home{border:1px solid #E4C98A;background:linear-gradient(180deg,#E4C98A,#D0AF6C);color:#1a1405;box-shadow:0 4px 14px rgba(208,175,108,.25)}' +
    '.trd-appnav svg{width:18px;height:18px;flex:none}' +
    '.trd-appnav .trd-sharebtn svg{width:18px;height:18px}' +
    '@media (max-width:380px){.trd-appnav button,.trd-appnav a{padding:0 12px}.trd-sharebtn{padding:0 12px}}' +
    '.trd-sharepop{position:fixed;z-index:2147483646;min-width:210px;max-width:calc(100vw - 16px);box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #E4C98A;background:#0C1020;color:#F4E6C3;box-shadow:0 16px 40px rgba(0,0,0,.65);font-family:Cinzel,"Times New Roman",Times,serif}' +
    '.trd-sharepop p{margin:0 0 8px;font:800 13px/1.2 Cinzel,"Times New Roman",Times,serif;letter-spacing:.12em;text-transform:uppercase;color:#E4C98A}' +
    '.trd-sharepop .trd-sharepop-url{margin:0 0 10px;font:500 12px/1.35 ui-sans-serif,system-ui,sans-serif;color:#d9d3c3;word-break:break-all}' +
    '.trd-sharepop-acts{display:flex;gap:8px;flex-wrap:wrap}' +
    '.trd-sharepop button,.trd-sharepop a{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;padding:0 12px;border-radius:999px;border:1px solid #E4C98A;background:#1C2444;color:#E4C98A;font:700 12px/1 Cinzel,"Times New Roman",Times,serif;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;cursor:pointer}' +
    '.trd-sharepop svg{width:14px;height:14px}' +
    '.trd-sharetoast{position:fixed;z-index:2147483647;left:50%;bottom:28px;transform:translateX(-50%);padding:12px 18px;border-radius:999px;border:1px solid #E4C98A;background:#0C1020;color:#E4C98A;font:800 14px/1 Cinzel,"Times New Roman",Times,serif;letter-spacing:.12em;text-transform:uppercase;box-shadow:0 10px 30px rgba(0,0,0,.55);pointer-events:none}' +
    'html.trd-swap .trd-sharebar,html.trd-swap .trd-appnav{background:#050506;border-bottom:1px solid rgba(216,220,227,.28)}' +
    'html.trd-swap .trd-sharebtn{border:1.5px solid #D8DCE3;background:linear-gradient(180deg,#2A2C34,#0A0A0D);color:#F4F6F8;box-shadow:0 0 0 1px rgba(229,9,20,.55),0 4px 16px rgba(0,0,0,.55)}' +
    'html.trd-swap .trd-sharebtn:hover{border-color:#fff;background:linear-gradient(180deg,#3A3D48,#121318)}' +
    'html.trd-swap .trd-sharebtn svg{color:#E50914}' +
    'html.trd-swap .trd-sharebtn:focus-visible{outline:3px solid #E50914}' +
    'html.trd-swap .trd-appnav .trd-appnav-back{border-color:rgba(216,220,227,.7);background:#14151A;color:#F4F6F8}' +
    'html.trd-swap .trd-appnav .trd-appnav-home{border-color:#D8DCE3;background:linear-gradient(180deg,#F4F6F8,#C5CAD3);color:#0A0A0D;box-shadow:0 4px 14px rgba(0,0,0,.4)}' +
    'html.trd-swap .trd-sharepop,html.trd-swap .trd-sharetoast{background:#0A0A0D;border-color:#D8DCE3;color:#F4F6F8}' +
    'html.trd-swap .trd-sharepop p{color:#F4F6F8}' +
    'html.trd-swap .trd-sharepop button,html.trd-swap .trd-sharepop a{border-color:#D8DCE3;background:#1C1D24;color:#F4F6F8}' +
    'a.trd-fbbtn{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:40px;min-width:44px;padding:0 16px;border-radius:999px;border:1.5px solid #E4C98A;background:#1C2444;color:#E4C98A;font:800 13px/1 Cinzel,"Times New Roman",Times,serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer;white-space:nowrap;text-decoration:none;box-shadow:0 0 0 2px rgba(228,201,138,.14);-webkit-tap-highlight-color:transparent}' +
    'a.trd-fbbtn:hover{background:#2A3460;color:#fff3cf}' +
    'a.trd-fbbtn:focus-visible{outline:3px solid #fff3cf;outline-offset:2px}' +
    '.trd-fbbtn svg,.trd-fb-inline svg,.hxv-fb-direct svg{width:18px;height:18px;flex:none}' +
    '.trd-appnav a.trd-fbbtn{margin-left:0}' +
    'a.trd-fb-inline{gap:6px}' +
    'a.hxv-fb-direct{order:2;gap:6px}' +
    'html.trd-swap a.trd-fbbtn{border-color:#D8DCE3;background:linear-gradient(180deg,#2A2C34,#0A0A0D);color:#F4F6F8;box-shadow:0 0 0 1px rgba(229,9,20,.55),0 4px 16px rgba(0,0,0,.55)}' +
    'html.trd-swap a.trd-fbbtn:hover{border-color:#fff;background:linear-gradient(180deg,#3A3D48,#121318);color:#fff}' +
    'html.trd-swap a.trd-fbbtn svg{color:#E50914}' +
    'html.trd-swap a.trd-fbbtn:focus-visible{outline:3px solid #E50914}' +
    '@media (max-width:380px){a.trd-fbbtn{padding:0 10px;gap:5px;letter-spacing:.06em;font-size:12px}}' +
    '@media (max-width:480px){.trd-appnav,.appnav-in{flex-wrap:wrap}.trd-appnav-in{flex-wrap:wrap}.trd-appnav a.trd-fbbtn,.appnav-in a.trd-fbbtn{padding:0 8px;gap:5px;letter-spacing:.04em;font-size:11px}.trd-appnav .trd-sharebtn,.appnav-in .trd-sharebtn{padding:0 8px;gap:5px;letter-spacing:.04em;font-size:11px}}';

  function addCss() {
    if (D.querySelector('style[data-trd-site-chrome]')) return;
    var st = D.createElement('style');
    st.setAttribute('data-trd-site-chrome', '');
    st.textContent = css;
    (D.head || D.documentElement).appendChild(st);
    if (swap) D.documentElement.classList.add('trd-swap');
  }

  function cleanUrl() {
    var u = new URL(location.href);
    u.searchParams.delete('app');
    if (u.searchParams.get('source') === 'pwa') u.searchParams.delete('source');
    u.hash = location.hash || '';
    return u.href;
  }

  function canonicalUrl() {
    var c = D.querySelector('link[rel~="canonical"][href]');
    try {
      if (c) {
        var u = new URL(c.getAttribute('href'), D.baseURI || location.href);
        if (u.protocol === 'https:' || u.protocol === 'http:') return u.href;
      }
    } catch (e) {}
    var fallback = new URL(cleanUrl());
    fallback.hash = '';
    return fallback.href;
  }
  function fbHref(url) {
    return 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url || canonicalUrl());
  }
  function fbClick(ev) {
    var a = ev.currentTarget;
    if (a.hasAttribute('data-trd-fb-page')) a.href = fbHref();
    ev.stopPropagation();
    if (ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    W.open(a.href, '_blank', 'noopener,width=680,height=640');
  }
  function fbLink(cls, label) {
    var a = D.createElement('a');
    a.className = cls;
    a.target = '_blank';
    a.rel = 'noopener';
    a.href = fbHref();
    a.setAttribute('data-trd-fb-page', '');
    a.setAttribute('aria-label', fbAria());
    a.title = fbAria();
    a.innerHTML = FB_SVG + '<span>' + (label || 'Facebook') + '</span>';
    a.addEventListener('click', fbClick);
    return a;
  }

  function toast(msg) {
    var old = D.querySelector('.trd-sharetoast');
    if (old) old.remove();
    var t = D.createElement('div');
    t.className = 'trd-sharetoast';
    t.setAttribute('role', 'status');
    t.textContent = msg;
    D.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, 2200);
  }

  function legacyCopy(text) {
    var ta = D.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    D.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = D.execCommand('copy'); } catch (e) {}
    ta.remove();
    return ok;
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function closePop() {
    var p = D.querySelector('.trd-sharepop');
    if (p) p.remove();
  }
  function showPop(btn, url, copied) {
    closePop();
    var pop = D.createElement('div');
    pop.className = 'trd-sharepop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Share this page');
    pop.innerHTML = '<p>' + (copied ? 'Link copied!' : 'Share this page') + '</p>' +
      '<div class="trd-sharepop-url"></div>' +
      '<div class="trd-sharepop-acts">' +
      '<button type="button" class="trd-sharepop-copy">Copy link</button>' +
      '<a class="trd-sharepop-x" target="_blank" rel="noopener"> ' + X_SVG + '<span>Share on X</span></a>' +
      '<a class="trd-sharepop-fb" target="_blank" rel="noopener">' + FB_SVG + '<span>Share on Facebook</span></a>' +
      '</div>';
    pop.querySelector('.trd-sharepop-url').textContent = url;
    var x = pop.querySelector('.trd-sharepop-x');
    x.href = 'https://x.com/intent/tweet?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(D.title || 'The Rubber Duck');
    var fb = pop.querySelector('.trd-sharepop-fb');
    fb.href = fbHref();
    fb.setAttribute('data-trd-fb-page', '');
    fb.setAttribute('aria-label', fbAria());
    fb.addEventListener('click', fbClick);
    D.body.appendChild(pop);
    var r = btn.getBoundingClientRect();
    var top = Math.min(W.innerHeight - pop.offsetHeight - 8, r.bottom + 8);
    var left = Math.min(W.innerWidth - pop.offsetWidth - 8, Math.max(8, r.right - pop.offsetWidth));
    pop.style.top = Math.max(8, top) + 'px';
    pop.style.left = left + 'px';
    pop.querySelector('.trd-sharepop-copy').addEventListener('click', function () {
      copyText(url).then(function (ok) {
        pop.querySelector('p').textContent = ok ? 'Link copied!' : 'Copy this link';
        if (ok) toast('Link copied!');
      });
    });
    setTimeout(function () {
      D.addEventListener('click', function away(ev) {
        if (pop.contains(ev.target) || btn.contains(ev.target)) return;
        closePop();
        D.removeEventListener('click', away, true);
      }, true);
    }, 0);
  }

  function onShare(btn) {
    var url = cleanUrl();
    var data = { title: D.title || 'The Rubber Duck', url: url };
    if (navigator.share) {
      var p;
      try { p = navigator.share(data); } catch (e) { p = null; }
      if (p && p.then) {
        p.then(function () {}, function (err) {
          if (err && err.name === 'AbortError') return;
          copyText(url).then(function (ok) { showPop(btn, url, ok); if (ok) toast('Link copied!'); });
        });
        return;
      }
    }
    copyText(url).then(function (ok) {
      showPop(btn, url, ok);
      if (ok) toast('Link copied!');
    });
  }

  function makeShare() {
    var b = D.createElement('button');
    b.type = 'button';
    b.className = 'trd-sharebtn';
    b.setAttribute('aria-label', 'Share this page');
    b.innerHTML = SHARE_SVG + '<span>Share</span>';
    b.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); onShare(b); });
    return b;
  }

  function sameOriginReferrer() {
    try { return !!D.referrer && new URL(D.referrer).origin === location.origin && D.referrer !== location.href; } catch (e) { return false; }
  }
  function goBack() {
    if (W.history.length > 1 && sameOriginReferrer()) {
      var before = location.href;
      W.history.back();
      setTimeout(function () { if (location.href === before) location.href = '/app/'; }, 700);
      return;
    }
    location.href = '/app/';
  }

  function ensureAppBar() {
    if (onAppHome) return D.querySelector('.appnav');
    var existing = D.querySelector('.trd-appnav');
    if (existing) return existing;
    if (D.querySelector('.tab-back') || W.trdAppBar) return D.querySelector('.tab') || null;
    var bar = D.createElement('nav');
    bar.className = 'trd-appnav';
    bar.setAttribute('aria-label', 'Web app navigation');
    bar.innerHTML = '<div class="trd-appnav-in">' +
      '<button type="button" class="trd-appnav-back" aria-label="Back">' + BACK_SVG + '<span>Back</span></button>' +
      '<a class="trd-appnav-home" href="/app/" aria-label="Home, web app home screen">' + HOME_SVG + '<span>Home</span></a>' +
      '</div>';
    D.body.insertBefore(bar, D.body.firstChild);
    bar.querySelector('.trd-appnav-back').addEventListener('click', goBack);
    return bar;
  }

  function placeShare() {
    if (!D.body || D.querySelector('.trd-sharebtn')) return;
    addCss();
    var btn = makeShare();
    if (inApp()) {
      var sitebar = D.querySelector('.trd-sharebar');
      if (sitebar) sitebar.remove();
      var host = null;
      if (onAppHome) host = D.querySelector('.appnav-in') || D.querySelector('.appnav');
      else {
        var bar = ensureAppBar();
        host = bar && (bar.querySelector('.trd-appnav-in') || bar.querySelector('.tab-in') || bar);
      }
      if (host) { host.appendChild(btn); return; }
    }
    var rail = D.createElement('div');
    rail.className = 'trd-sharebar';
    rail.setAttribute('role', 'region');
    rail.setAttribute('aria-label', 'Share this page');
    rail.appendChild(btn);
    D.body.insertBefore(rail, D.body.firstChild);
  }

  function isSiteHomeLink(a) {
    var href = a.getAttribute('href');
    if (!href) return false;
    try {
      var u = new URL(href, location.href);
      if (u.origin !== location.origin) return false;
      if (u.pathname !== '/' && u.pathname !== '/index.html') return false;
      return true;
    } catch (e) { return false; }
  }
  function isMasthead(a) {
    if (!isSiteHomeLink(a)) return false;
    if (a.closest('.trd-appnav, .appnav, .tab')) return false;
    if (a.matches('.tn-logo, .brand, .logo, a.brand')) return true;
    var header = a.closest('header, .banner, .top, .bar');
    if (!header) return false;
    if (a.querySelector('img')) return true;
    var t = (a.textContent || '').replace(/\s+/g, ' ').trim().toUpperCase();
    return t.indexOf('RUBBER DUCK') !== -1;
  }
  function bindMasthead() {
    if (W.__trdMastheadBound) return;
    W.__trdMastheadBound = true;
    D.addEventListener('click', function (ev) {
      if (!inApp()) return;
      if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
      var a = ev.target && ev.target.closest && ev.target.closest('a');
      if (!a || !isMasthead(a)) return;
      ev.preventDefault();
      location.href = '/app/';
    }, true);
  }


  /* The share rail and the web app Back/Home bar sit above the page header.
     The floating ON AIR sign is placed before those bars exist, so its fixed
     top stays where the header used to be and lands on the Rubber Duck logo
     (gear and other rooms) or is hidden behind the new top bar (Q Drop Ledger,
     album). Move only the floating sign down to just under the header. The
     sign itself stays, and stays unlit. */
  function nudgeOnAir() {
    var rail = D.querySelector('.trd-appnav') || D.querySelector('.trd-sharebar');
    if (!rail) return;
    var strip = D.querySelector('.trd-onair-strip');
    if (strip && W.getComputedStyle(strip).position === 'absolute') {
      var st = Math.round(rail.getBoundingClientRect().bottom) + (W.scrollY || W.pageYOffset || 0);
      strip.style.setProperty('top', Math.max(0, st) + 'px', 'important');
    }
    var sign = D.querySelector('body > .trd-onair');
    if (!sign || sign.classList.contains('in-nav') || sign.classList.contains('in-strip')) return;
    var pos = W.getComputedStyle(sign).position;
    if (pos !== 'fixed' && pos !== 'absolute') return;
    var nav = D.querySelector('header.trd-nav');
    var top;
    if (nav) top = Math.round(nav.getBoundingClientRect().bottom) + 10;
    else top = Math.round(rail.getBoundingClientRect().bottom) + 8;
    if (pos === 'absolute') top += W.scrollY || W.pageYOffset || 0;
    sign.style.setProperty('top', Math.max(0, top) + 'px', 'important');
    if (sign.classList.contains('no-nav')) sign.style.setProperty('transform', 'none', 'important');
  }

  var fbSyncQueued = false;
  function syncFacebook() {
    fbSyncQueued = false;
    var btn = D.querySelector('.trd-sharebtn');
    if (btn && btn.parentNode) {
      var fb = D.querySelector('.trd-fbbtn');
      if (!fb) fb = fbLink('trd-fbbtn', 'Facebook');
      if (btn.nextElementSibling !== fb) btn.parentNode.insertBefore(fb, btn.nextSibling);
    }
    /* Executive Order libraries: native Share buttons that do not use the shared share row. */
    var eol = D.querySelectorAll('#eolShareBtn');
    for (var i = 0; i < eol.length; i++) {
      var e = eol[i], next = e.nextElementSibling;
      if (!e.parentNode || (next && next.classList.contains('trd-fb-inline'))) continue;
      e.parentNode.insertBefore(fbLink('trd-ss-b trd-fb-inline', 'Facebook'), e.nextSibling);
    }
    /* Full-size image viewer: its desktop menu has Facebook, but phones open the system share sheet directly. */
    var viewers = D.querySelectorAll('.hxv-shw');
    for (var j = 0; j < viewers.length; j++) {
      var v = viewers[j], after = v.nextElementSibling;
      if (after && after.classList.contains('hxv-fb-direct')) continue;
      var nativeFiles = false;
      try { nativeFiles = !!(navigator.share && navigator.canShare); } catch (err) {}
      if (!nativeFiles) continue;
      var direct = fbLink('hxv-b hxv-fb-direct', 'Facebook');
      (function (viewer, link) {
        function update() {
          var original = viewer.querySelector('[data-a="fb"]');
          if (original && /^https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?u=/.test(original.href)) {
            link.href = original.href;
            link.removeAttribute('data-trd-fb-page');
          }
        }
        update();
        link.removeEventListener('click', fbClick);
        link.addEventListener('click', function (ev) {
          update();
          fbClick(ev);
        });
        /* The viewer stops navigation clicks; make sure its handler does not run for this link. */
        viewer.parentNode.insertBefore(link, viewer.nextSibling);
      })(v, direct);
    }
  }
  function watchFacebook() {
    syncFacebook();
    if (!W.MutationObserver || !D.body) return;
    new MutationObserver(function (records) {
      if (fbSyncQueued) return;
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.addedNodes && r.addedNodes.length) {
          for (var j = 0; j < r.addedNodes.length; j++) {
            var n = r.addedNodes[j];
            if (n.nodeType !== 1) continue;
            if (n.matches('.trd-sharebtn,.hxv,#eolShareBtn,.trd-appnav,.appnav,.tab') ||
                n.querySelector('.trd-sharebtn,#eolShareBtn,.hxv-shw')) {
              fbSyncQueued = true;
              setTimeout(syncFacebook, 0);
              return;
            }
          }
        }
        if (r.removedNodes && r.removedNodes.length) {
          for (var k = 0; k < r.removedNodes.length; k++) {
            var old = r.removedNodes[k];
            if (old.nodeType === 1 && old.matches('.trd-fbbtn')) {
              fbSyncQueued = true;
              setTimeout(syncFacebook, 0);
              return;
            }
          }
        }
      }
    }).observe(D.body, { childList: true, subtree: true });
  }

  function boot() {
    if (!D.body) return;
    addCss();
    bindMasthead();
    placeShare();
    watchFacebook();
    nudgeOnAir();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
  W.addEventListener('load', function () {
    nudgeOnAir();
    /* app-nav.js may add its bar on DOMContentLoaded; if it arrived after us, move Share onto that bar. */
    if (!inApp() || onAppHome) return;
    var btn = D.querySelector('.trd-sharebtn');
    var bar = D.querySelector('.trd-appnav');
    if (btn && bar && !bar.contains(btn)) {
      var rail = btn.closest('.trd-sharebar');
      (bar.querySelector('.trd-appnav-in') || bar).appendChild(btn);
      if (rail) rail.remove();
    }
    if (!D.querySelector('.trd-appnav') && !D.querySelector('.tab-back') && !D.querySelector('.appnav')) {
      placeShare();
    }
    syncFacebook();
    /* duplicate bars: keep the first */
    var bars = D.querySelectorAll('.trd-appnav');
    for (var i = 1; i < bars.length; i++) bars[i].remove();
  });
})();
