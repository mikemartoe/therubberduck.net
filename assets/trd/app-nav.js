/* The Rubber Duck web app: Back + Home bar on the room pages the app opens (Dec 26, 2026).
   The installed app (standalone window) has no browser Back button, so every room opened from
   /app/ gets a slim navy-and-gold bar at the top of the page: Back and Home (app home /app/).
   Shows when the page runs inside the installed app (display-mode: standalone, or iOS
   navigator.standalone), or when this tab came from the web app home (/app/ sets a session flag).
   Normal website visits in a browser tab see no change.
   Back = previous page when there is one on this site, otherwise the app home /app/.
   Pages that already get the older standalone app bar (assets/trd/appbar.js: Deltas, Q Proofs,
   Newsroom) keep that bar; this one stays out of their way.
   No tracking. */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.trdAppNav) return;
  W.trdAppNav = true;
  var path = location.pathname;
  var onApp = path === '/app/' || path === '/app' || path === '/app/index.html';
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } }
  if (onApp) { ss('trd-app-nav', '1'); return; }
  var standalone = false;
  try { standalone = (W.matchMedia && W.matchMedia('(display-mode: standalone)').matches) || W.navigator.standalone === true; } catch (e) {}
  var fromApp = ss('trd-app-nav') === '1';
  if (!fromApp) {
    try { var r = D.referrer && new URL(D.referrer); if (r && r.origin === location.origin && /^\/app(\/|$|\/index\.html$)/.test(r.pathname)) { fromApp = true; ss('trd-app-nav', '1'); } } catch (e) {}
  }
  if (!standalone && !fromApp) return;

  var css =
    '.trd-appnav{position:relative;z-index:2147483000;background:#0C1020;border-bottom:1px solid #6F5A33;padding:8px 12px;padding-top:calc(8px + env(safe-area-inset-top,0px));font-family:Cinzel,"Times New Roman",Times,serif}' +
    '.trd-appnav-in{max-width:1200px;margin:0 auto;display:flex;align-items:center;gap:10px}' +
    '.trd-appnav button,.trd-appnav a{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;min-width:44px;padding:0 16px;border-radius:8px;font:700 13px/1 Cinzel,"Times New Roman",Times,serif;letter-spacing:.1em;text-transform:uppercase;white-space:nowrap;cursor:pointer;text-decoration:none;-webkit-tap-highlight-color:transparent}' +
    '.trd-appnav .trd-appnav-back{border:1px solid rgba(228,201,138,.75);background:#1C2444;color:#E4C98A}' +
    '.trd-appnav .trd-appnav-back:hover{background:#252F59;border-color:#E4C98A}' +
    '.trd-appnav .trd-appnav-home{border:1px solid #E4C98A;background:linear-gradient(180deg,#E4C98A,#D0AF6C);color:#1a1405;box-shadow:0 4px 14px rgba(208,175,108,.25)}' +
    '.trd-appnav .trd-appnav-home:hover{background:linear-gradient(180deg,#f0d9a2,#E4C98A)}' +
    '.trd-appnav svg{width:18px;height:18px;flex:none}' +
    '.trd-appnav-lbl{margin-left:auto;font:600 12px/1 Cinzel,"Times New Roman",Times,serif;letter-spacing:.16em;text-transform:uppercase;color:#D0AF6C;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.trd-appnav button:focus-visible,.trd-appnav a:focus-visible{outline:3px solid #E4C98A;outline-offset:2px}' +
    '@media (max-width:380px){.trd-appnav button,.trd-appnav a{padding:0 12px}.trd-appnav-lbl{display:none}}';

  var BACK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  var HOME_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/></svg>';

  function sameOriginReferrer() {
    try { return !!D.referrer && new URL(D.referrer).origin === location.origin && D.referrer !== location.href; } catch (e) { return false; }
  }
  function goBack() {
    if (W.history.length > 1 && sameOriginReferrer()) {
      var before = location.href;
      W.history.back();
      /* Never a dead click: if nothing moved (e.g. the previous entry is the same page), go to the app home. */
      setTimeout(function () { if (location.href === before) location.href = '/app/'; }, 700);
      return;
    }
    location.href = '/app/';
  }
  /* Deltas, Q Proofs and Newsroom already show an older standalone bar (Back, duck, Menu) whose duck
     goes to the app home. Add a matching Home button right after its Back so Home is labeled there too. */
  function addHomeToOldBar() {
    var back = D.querySelector('.tab .tab-back');
    if (!back || D.querySelector('.trd-appnav-oldhome')) return;
    var st = D.createElement('style');
    st.textContent = '.tab .trd-appnav-oldhome{justify-self:start;display:inline-flex;align-items:center;gap:6px;min-height:44px;min-width:44px;margin-left:8px;padding:0 12px;border:1px solid #D0AF6C;background:linear-gradient(180deg,#E4C98A,#D0AF6C);color:#1a1405!important;text-decoration:none;white-space:nowrap;font:700 15px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}' +
      '.tab .trd-appnav-oldhome svg{width:18px;height:18px;flex:none}' +
      '.tab .tab-back,.tab .trd-appnav-oldhome{grid-row:1}.tab .tab-in{grid-template-columns:auto auto 1fr auto}.tab .tab-home{justify-self:center}.tab .tab-menu{grid-column:4}' +
      '@media (max-width:420px){.tab .trd-appnav-oldhome span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}.tab .trd-appnav-oldhome{padding:0 12px;position:relative}}';
    (D.head || D.documentElement).appendChild(st);
    var a = D.createElement('a');
    a.className = 'trd-appnav-oldhome';
    a.href = '/app/';
    a.setAttribute('aria-label', 'Home, web app home screen');
    a.innerHTML = HOME_SVG + '<span>Home</span>';
    back.parentNode.insertBefore(a, back.nextSibling);
  }
  function build() {
    if (!D.body || D.querySelector('.trd-appnav')) return;
    if (D.querySelector('.tab-back') || W.trdAppBar) { addHomeToOldBar(); return; } /* older standalone app bar: add Home beside its Back */
    var st = D.createElement('style');
    st.setAttribute('data-trd-appnav', '');
    st.textContent = css;
    (D.head || D.documentElement).appendChild(st);
    var bar = D.createElement('nav');
    bar.className = 'trd-appnav';
    bar.setAttribute('aria-label', 'Web app navigation');
    bar.innerHTML = '<div class="trd-appnav-in">' +
      '<button type="button" class="trd-appnav-back" aria-label="Back">' + BACK_SVG + '<span>Back</span></button>' +
      '<a class="trd-appnav-home" href="/app/" aria-label="Home, web app home screen">' + HOME_SVG + '<span>Home</span></a>' +
      '<span class="trd-appnav-lbl" aria-hidden="true">The Rubber Duck App</span></div>';
    D.body.insertBefore(bar, D.body.firstChild);
    bar.querySelector('.trd-appnav-back').addEventListener('click', goBack);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', build); else build();
  /* appbar.js builds on DOMContentLoaded too; re-check once more in case it ran after us */
  W.addEventListener('load', function () {
    if (D.querySelector('.tab-back') || W.trdAppBar) {
      var b = D.querySelector('.trd-appnav'); if (b) b.parentNode.removeChild(b);
      addHomeToOldBar();
    }
  });
})();
