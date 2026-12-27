/* Swap Shop "before you leave" note for therubberduck.net (PREVIEW, 2026-12-21, preview/swap-shop-open-badge).
   A quiet, dismissible corner card (desktop: bottom-right; phones: slim bottom card) that tells visitors
   Duck's Swap Shop is open, is filling want lists, and is looking for items from readers to list for sale or swap.
   Non-annoying rules:
   - Never on arrival: only after the visitor has spent 25s+ on the page AND (desktop) moves the mouse out
     through the top of the window, OR has scrolled about 70% down a page that scrolls, OR (phones/tablets)
     scrolls back up toward the top after reading.
   - At most once per 7 days per browser (localStorage). Closing it, or clicking a link in it, counts.
   - Never inside the Swap Shop or Gear store, never on checkout/preview/offline pages, never while another
     dialog/pop-up is open, never on top of a text field the visitor is typing in.
   - No animation beyond a short fade, no sound, not modal, does not block the page.
   Loaded site-wide by assets/trd/analytics.js and assets/trd/sitenav.js (guarded so it only loads once).
   Preview: ?swapnote=1 forces it to show (ignores the 7-day memory and timers). */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.__trdSwapNote) return;
  W.__trdSwapNote = true;

  var LS = 'trd-swap-note';
  var HOLD = 7 * 864e5;
  var MIN_TIME = 25000;
  var MAIL_WANT = 'mailto:therubberduk@gmail.com?subject=' + encodeURIComponent('Swap Shop want list');
  var MAIL_LIST = 'mailto:therubberduk@gmail.com?subject=' + encodeURIComponent('Item to list in the Swap Shop (sale or swap)');

  var forced = false;
  try { forced = new URLSearchParams(location.search).get('swapnote') === '1'; } catch (e) {}

  var p = location.pathname;
  if (/^\/(swap-shop|store|gear|christmas|bundles|offline|404)/.test(p) || /preview/.test(p) || /^\/(workers|tools)\//.test(p)) return;
  if (W.top !== W.self) return;

  function remembered() {
    if (forced) return false;
    try { var v = parseInt(localStorage.getItem(LS), 10); return !!(v && (Date.now() - v) < HOLD); } catch (e) { return false; }
  }
  function remember() { if (forced) return; try { localStorage.setItem(LS, String(Date.now())); } catch (e) {} }
  if (remembered()) { footerLine(); return; }

  var t0 = Date.now(), shown = false, pending = false, maxDepth = 0, card = null;

  function otherPopupOpen() {
    if (D.querySelector('dialog[open]')) return true;
    var sels = ['.trd-signup', '#mission-dlg', '.trd-pwa-install', '.trd-install', '[aria-modal="true"]'];
    for (var i = 0; i < sels.length; i++) {
      var els = D.querySelectorAll(sels[i]);
      for (var j = 0; j < els.length; j++) {
        var el = els[j];
        if (el.hidden || el.getAttribute('aria-hidden') === 'true') continue;
        var cs = W.getComputedStyle(el);
        if (cs.display !== 'none' && cs.visibility !== 'hidden' && el.getClientRects().length) return true;
      }
    }
    var a = D.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    return false;
  }

  function css() {
    if (D.getElementById('trd-swapnote-css')) return;
    var s = D.createElement('style');
    s.id = 'trd-swapnote-css';
    s.textContent =
      '.trd-swapnote{position:fixed;z-index:2147482000;right:18px;bottom:18px;width:340px;max-width:calc(100vw - 36px);box-sizing:border-box;' +
        'padding:16px 18px 15px;border-radius:10px;background:linear-gradient(160deg,#1C2448 0%,#151B33 55%,#0E1224 100%);color:#F3EFE4;' +
        'border:1px solid #2A3358;box-shadow:inset 0 0 0 1px rgba(208,175,108,.30),0 14px 34px rgba(0,0,0,.55);' +
        'font:400 14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;opacity:0;transform:translateY(8px);transition:opacity .35s ease,transform .35s ease}' +
      '.trd-swapnote.on{opacity:1;transform:none}' +
      '.trd-swapnote::before{content:"";position:absolute;left:10px;right:10px;top:0;height:3px;border-radius:0 0 2px 2px;' +
        'background:linear-gradient(90deg,#fff 0 28%,#D0AF6C 28% 40%,#B22234 40% 62%,#1C2448 62% 100%)}' +
      '.trd-swapnote-k{display:flex;align-items:center;gap:7px;margin:2px 26px 6px 0;font:600 11px/1 Cinzel,"Times New Roman",serif;letter-spacing:.12em;text-transform:uppercase;color:#E9D49A}' +
      '.trd-swapnote-k i{width:7px;height:7px;border-radius:50%;background:#3CCB7F;box-shadow:0 0 0 2px rgba(60,203,127,.22);flex:none}' +
      '.trd-swapnote-h{margin:0 0 6px;font:700 17px/1.25 Cinzel,"Times New Roman",serif;color:#fff}' +
      '.trd-swapnote-p{margin:0 0 12px;color:#D9DCE8}' +
      '.trd-swapnote-a{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}.trd-swapnote-l{white-space:nowrap}' +
      '.trd-swapnote-go{display:inline-block;padding:8px 14px;border-radius:6px;background:#D0AF6C;color:#0E1224!important;font-weight:700;font-size:13px;text-decoration:none;letter-spacing:.02em}' +
      '.trd-swapnote-go:hover,.trd-swapnote-go:focus-visible{background:#E3C684}' +
      '.trd-swapnote-l{color:#E9D49A!important;font-size:13px;text-decoration:underline;text-underline-offset:2px}' +
      '.trd-swapnote-x{position:absolute;top:6px;right:6px;width:30px;height:30px;border:0;border-radius:50%;background:transparent;color:#C9CEDD;font:400 22px/1 Arial,sans-serif;cursor:pointer}' +
      '.trd-swapnote-x:hover,.trd-swapnote-x:focus-visible{color:#fff;background:rgba(255,255,255,.08)}' +
      '.trd-swapnote :focus-visible{outline:2px solid #E9D49A;outline-offset:2px}' +
      '@media (max-width:699px){.trd-swapnote{left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px));width:auto;max-width:none;padding:13px 14px 12px}' +
        '.trd-swapnote-h{font-size:15.5px}.trd-swapnote-p{margin-bottom:10px;font-size:13.5px}}' +
      '@media (prefers-reduced-motion:reduce){.trd-swapnote{transition:none}}' +
      '.trd-swapnote-foot{display:block;margin:10px auto 0;text-align:center;font-size:13.5px;line-height:1.5;opacity:.92}' +
      '.trd-swapnote-foot a{text-decoration:underline;text-underline-offset:2px}';
    (D.head || D.documentElement).appendChild(s);
  }

  function build() {
    css();
    card = D.createElement('aside');
    card.className = 'trd-swapnote';
    card.id = 'trd-swapnote';
    card.setAttribute('role', 'complementary');
    card.setAttribute('aria-label', "Duck's Swap Shop is open");
    card.innerHTML =
      '<button type="button" class="trd-swapnote-x" aria-label="Close this note">&times;</button>' +
      '<p class="trd-swapnote-k"><i aria-hidden="true"></i>Duck&#39;s Swap Shop &middot; Now open</p>' +
      '<p class="trd-swapnote-h">Before you go&hellip;</p>' +
      '<p class="trd-swapnote-p">Duck&#39;s Swap Shop is filling want lists and looking for items from readers to list for sale or swap.</p>' +
      '<div class="trd-swapnote-a"><a class="trd-swapnote-go" href="/swap-shop/">Visit the Swap Shop</a>' +
        '<a class="trd-swapnote-l" href="' + MAIL_WANT + '">Send a want list</a>' +
        '<a class="trd-swapnote-l" href="' + MAIL_LIST + '">List an item</a></div>';
    card.querySelector('.trd-swapnote-x').addEventListener('click', close);
    var links = card.querySelectorAll('a');
    for (var i = 0; i < links.length; i++) links[i].addEventListener('click', remember);
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape' && card && card.classList.contains('on')) close(); });
    D.body.appendChild(card);
  }

  function visibleFixed(el) {
    if (!el) return null;
    var cs = W.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return null;
    var r = el.getBoundingClientRect();
    return (r.width && r.height) ? r : null;
  }
  function hits(a, b) { return a.left < b.right + 6 && a.right > b.left - 6 && a.top < b.bottom + 6 && a.bottom > b.top - 6; }

  function placeCard() {
    // Stay clear of the floating "Drag me anywhere" support widget, the live pop-up and the player dock.
    card.style.bottom = ''; card.style.top = '';
    var mobile = W.innerWidth < 700;
    var blockers = [];
    ['#trdSup', '.trd-oap', '.tp-dock', '.duckpod', '#duckpod'].forEach(function (sel) {
      var els = D.querySelectorAll(sel);
      for (var i = 0; i < els.length; i++) { var r = visibleFixed(els[i]); if (r) blockers.push(r); }
    });
    for (var pass = 0; pass < 4; pass++) {
      var c = card.getBoundingClientRect(), moved = false;
      for (var j = 0; j < blockers.length; j++) {
        if (hits(c, blockers[j])) {
          var nb = W.innerHeight - blockers[j].top + 10;
          card.style.bottom = nb + 'px';
          moved = true;
        }
      }
      if (!moved) break;
    }
    // if it would run off the top, tuck it under the top bar instead
    var c2 = card.getBoundingClientRect();
    if (c2.top < 70) { card.style.bottom = ''; card.style.top = (mobile ? 64 : 70) + 'px'; }
  }

  function show() {
    if (shown || remembered()) return;
    if (!forced && Date.now() - t0 < MIN_TIME) { pending = true; setTimeout(function () { if (pending) show(); }, MIN_TIME - (Date.now() - t0) + 50); return; }
    if (D.visibilityState === 'hidden') return;
    if (otherPopupOpen()) { pending = true; setTimeout(function () { if (pending) show(); }, 4000); return; }
    pending = false; shown = true;
    build();
    placeCard();
    W.addEventListener('resize', placeCard);
    // floating widgets (support bubble, live pop-up) can appear a moment later: re-check a few times
    [800, 2000, 4000, 7000].forEach(function (ms) { setTimeout(function () { if (card && card.parentNode && card.classList.contains('on')) placeCard(); }, ms); });
    if (W.MutationObserver && D.body) {
      var mo = new MutationObserver(function () { if (card && card.parentNode && card.classList.contains('on')) placeCard(); });
      mo.observe(D.body, { childList: true });
      setTimeout(function () { mo.disconnect(); }, 15000);
    }
    remember();
    requestAnimationFrame(function () { requestAnimationFrame(function () { card.classList.add('on'); }); });
    disarm();
  }

  function close() { remember(); if (card) { card.classList.remove('on'); setTimeout(function () { if (card && card.parentNode) card.parentNode.removeChild(card); }, 400); } }

  function onExit(e) {
    if (e.clientY <= 0 && !e.relatedTarget) show();
  }
  function onScroll() {
    var h = D.documentElement, max = h.scrollHeight - W.innerHeight;
    if (max < 600) return;
    var d = (W.scrollY || h.scrollTop) / max;
    if (d > maxDepth) maxDepth = d;
    if (d >= 0.7) { show(); return; }
    // phones/tablets: scrolling back up toward the top after reading = heading out
    if (maxDepth >= 0.35 && d < 0.08 && W.scrollY < 200) show();
  }
  function disarm() {
    D.removeEventListener('mouseout', onExit);
    W.removeEventListener('scroll', onScroll);
  }
  function arm() {
    if (W.matchMedia && W.matchMedia('(hover:hover) and (pointer:fine)').matches) D.addEventListener('mouseout', onExit);
    W.addEventListener('scroll', onScroll, { passive: true });
    footerLine();
    if (forced) show();
  }

  // quiet permanent reminder in the site footer (no pop-up)
  function footerLine() {
    function add() {
      var f = D.querySelector('footer.site-foot, footer.foot, body > footer, footer');
      if (!f || f.querySelector('.trd-swapnote-foot') || /^\/swap-shop/.test(location.pathname)) return;
      css();
      var n = D.createElement('p');
      n.className = 'trd-swapnote-foot';
      n.innerHTML = '<a href="/swap-shop/">Duck&#39;s Swap Shop</a> is open &middot; filling want lists &middot; have an item to sell or swap? <a href="' + MAIL_LIST + '">Email Duck</a>';
      f.appendChild(n);
    }
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', add); else add();
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', arm); else arm();
})();
