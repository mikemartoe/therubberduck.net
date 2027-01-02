(function () {
  'use strict';
  var et = document.getElementById('dc-time-et');
  var local = document.getElementById('dc-time-local');
  var tz = (et && et.getAttribute('data-tz')) || 'Asia/Jerusalem';
  var label = (et && et.getAttribute('data-label')) || '';
  var etFormat = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  var localFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  function tick() {
    var now = new Date();
    et.textContent = etFormat.format(now);
    local.textContent = localFormat.format(now);
    et.dateTime = local.dateTime = now.toISOString();
  }
  if (et && local) {
    tick();
    setInterval(tick, 30000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
  }

  /* If the floating player is not available, play the feed right inside its card. */
  document.querySelectorAll('.dc-play[data-trd-float]').forEach(function (button) {
    button.addEventListener('click', function () {
      if (window.trdFloat) return;
      var src = button.getAttribute('data-trd-float');
      var frame = document.createElement('iframe');
      frame.title = button.getAttribute('data-title') || 'Live feed';
      frame.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
      frame.setAttribute('allowfullscreen', '');
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      if (/youtube\.com\/watch\?v=/.test(src)) {
        src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(src.split('v=')[1].slice(0, 11)) + '?autoplay=1&mute=1&playsinline=1';
      }
      frame.src = src;
      button.replaceWith(frame);
    });
  });
})();
