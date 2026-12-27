/* Site analytics loader for therubberduck.net.
   Google Analytics 4 (G-8QQRLHEKJT) and Umami Cloud
   (website 39b0d7e9-44bb-42f0-aad8-c9e4ef61e694) live here so every public
   page can include one script. GoatCounter (gc.zgo.at) and Cloudflare
   analytics stay on the pages themselves; this file does not replace them.
   It also loads milestones.js, which adds anonymous GoatCounter milestone
   counts (read a drop, watch a video, stay with a PDF).

   GA is queued immediately, but the gtag.js script itself waits until
   window load + requestIdleCallback so it does not compete with first paint.
   Bump the ?v= query on the <script src="/assets/trd/analytics.js"> tag
   if this file is cached. */
(function () {
  if (window.__trdAnalytics) return;
  window.__trdAnalytics = true;

  // --- Google Analytics 4 (queue now, fetch the script after first paint) ---
  var GA_ID = 'G-8QQRLHEKJT';
  window.dataLayer = window.dataLayer || [];
  function gtag(){ dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', GA_ID);
  function loadGa() {
    if (document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) return;
    var ga = document.createElement('script');
    ga.async = true;
    ga.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    document.head.appendChild(ga);
  }
  function afterPaint(fn) {
    var run = function () {
      if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 3000 });
      else setTimeout(fn, 1);
    };
    if (document.readyState === 'complete') run();
    else window.addEventListener('load', run);
  }
  afterPaint(loadGa);

  // --- Umami Cloud ---
  var umami = document.createElement('script');
  umami.defer = true;
  umami.src = 'https://cloud.umami.is/script.js';
  umami.setAttribute('data-website-id', '39b0d7e9-44bb-42f0-aad8-c9e4ef61e694');
  document.head.appendChild(umami);

  // --- GoatCounter milestone counts (anonymous totals per item; no cookies) ---
  if (!document.querySelector('script[src*="/assets/trd/milestones.js"]')) {
    var ms = document.createElement('script');
    ms.src = '/assets/trd/milestones.js?v=20261129a';
    ms.setAttribute('data-trd-keep', '');
    (document.head || document.documentElement).appendChild(ms);
  }
  // --- Swap Shop "before you leave" note (PREVIEW 2026-12-21, preview/swap-shop-open-badge) ---
  if (!document.querySelector('script[src*="/assets/trd/swap-shop-note.js"]')) {
    var sn = document.createElement('script');
    sn.src = '/assets/trd/swap-shop-note.js?v=20261221a';
    sn.defer = true;
    sn.setAttribute('data-trd-keep', '');
    (document.head || document.documentElement).appendChild(sn);
  }
  // --- TRD Intelligence first-party beacon (salted IP hashes on edge; zero cookies) ---
  if (!document.querySelector('script[src*="/assets/trd/intel.js"]')) {
    var ti = document.createElement('script');
    ti.src = '/assets/trd/intel.js?v=ctxfix1';
    ti.defer = true;
    ti.setAttribute('data-trd-keep', '');
    (document.head || document.documentElement).appendChild(ti);
  }
  if (!document.querySelector('script[src*="/assets/trd/form-context.js"]')) {
    var fc = document.createElement('script');
    fc.src = '/assets/trd/form-context.js?v=ctxfix1';
    fc.defer = true;
    fc.setAttribute('data-trd-keep', '');
    (document.head || document.documentElement).appendChild(fc);
  }
})();
