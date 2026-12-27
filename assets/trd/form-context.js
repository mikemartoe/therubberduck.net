/* Read-only visit context for /api/exit form posts. Never creates ids or cookies. */
(function () {
  if (window.trdFormContext) return;
  function read(store, key) {
    try { return store.getItem(key) || ''; } catch (e) { return ''; }
  }
  function openItem() {
    try {
      var hash = location.hash || '';
      if (hash && hash !== '#') return hash.replace(/^#/, '').slice(0, 120);
      var open = document.querySelector('dialog[open][data-drop], dialog[open][data-id], .trd-drop-view:not([hidden])[data-id], #drop-view:not([hidden])');
      if (open) return (open.getAttribute('data-drop') || open.getAttribute('data-id') || open.id || '').slice(0, 120);
      var playing = document.querySelector('#vout[data-open="1"], video[data-open="1"]');
      if (playing) return (playing.getAttribute('data-video-id') || playing.getAttribute('data-id') || '').slice(0, 120);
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
      var item = openItem();
      if (item) ctx.open_item = item;
      if (extra && typeof extra === 'object') {
        Object.keys(extra).forEach(function (k) { if (extra[k] != null && extra[k] !== '') ctx[k] = extra[k]; });
      }
    } catch (e) {}
    return ctx;
  };
})();
