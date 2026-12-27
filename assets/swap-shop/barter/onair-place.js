/* Keep the shared ON AIR sign unlit and out of the Exchange header.
   The shared script inserts a top strip on pages without the site nav; remove that strip here. */
(function () {
  'use strict';
  var placing = false;
  function place() {
    if (placing) return;
    var strip = document.querySelector('.trd-onair-strip');
    var el = document.querySelector('.trd-onair');
    if (!el && !strip) return;
    placing = true;
    if (el) {
      el.classList.remove('in-strip', 'in-nav', 'no-nav');
      el.classList.add('rx-onair');
      if (el.parentNode !== document.body) document.body.appendChild(el);
      el.style.top = '';
      el.style.left = '';
    }
    if (strip && strip.parentNode) strip.parentNode.removeChild(strip);
    placing = false;
  }
  var obs = new MutationObserver(place);
  obs.observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place);
  else place();
  window.addEventListener('resize', place);
})();
