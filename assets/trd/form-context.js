/* Read-only visit context for /api/exit form posts. Never creates ids or cookies. */
(function () {
  if (window.trdFormContext) return;
  function read(store, key) {
    try { return store.getItem(key) || ''; } catch (e) { return ''; }
  }
  function visit() {
    try {
      if (window.trdIntel && typeof window.trdIntel.visit === 'function') return window.trdIntel.visit();
    } catch (e) {}
    try { return JSON.parse(sessionStorage.getItem('trd_visit') || 'null'); } catch (e) { return null; }
  }
  function openItem() {
    try {
      var hash = location.hash || '';
      if (/^#drop-\d+/i.test(hash) || /^#eo-/i.test(hash)) return hash.slice(1);
      var drop = document.querySelector('li.arc-row[id^="drop-"]');
      if (drop && drop.id) return drop.id;
      var video = document.querySelector('[data-video-id], #vout[data-id], video[data-id]');
      if (video) return video.getAttribute('data-video-id') || video.getAttribute('data-id') || '';
    } catch (e) {}
    return '';
  }
  window.trdFormContext = function (extra) {
    var ctx = {};
    try {
      var sid = read(sessionStorage, 'trd_sid');
      var vid = read(localStorage, 'trd_vid');
      if (sid) ctx.sid = sid;
      if (vid) ctx.vid = vid;
      ctx.path = location.pathname || '/';
      ctx.referrer = document.referrer || '';
      ctx.page_lang = document.documentElement.lang || '';
      ctx.browser_lang = navigator.language || '';
      ctx.vw = window.innerWidth || 0;
      ctx.vh = window.innerHeight || 0;
      ctx.standalone = !!(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
      ctx.hash = location.hash || '';
      ctx.open_item = openItem();
      var v = visit();
      if (v && (!sid || v.sid === sid)) {
        if (v.landing_path) ctx.landing_path = v.landing_path;
        if (v.first_referrer) ctx.first_referrer = v.first_referrer;
        if (v.utm_source) ctx.utm_source = v.utm_source;
        if (v.utm_medium) ctx.utm_medium = v.utm_medium;
        if (v.utm_campaign) ctx.utm_campaign = v.utm_campaign;
        if (v.search_count) ctx.search_count = v.search_count;
        if (v.last_search) ctx.last_search = v.last_search;
        if (v.started_at) ctx.visit_seconds = Math.max(0, Math.round((Date.now() - Number(v.started_at)) / 1000));
      }
      if (extra && typeof extra === 'object') {
        Object.keys(extra).forEach(function (k) { if (extra[k] != null && extra[k] !== '') ctx[k] = extra[k]; });
      }
    } catch (e) {}
    return ctx;
  };
  window.trdFormSubmitEvent = function (type, id) {
    try {
      if (window.trdIntel && typeof window.trdIntel.event === 'function' && type && id) {
        window.trdIntel.event('form_submit', { k: String(type).slice(0, 40), m: { submission_id: String(id).slice(0, 80) } });
      }
    } catch (e) {}
  };
})();
