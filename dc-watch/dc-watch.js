(function () {
  'use strict';
  var et = document.getElementById('dc-time-et');
  var local = document.getElementById('dc-time-local');
  var etFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit'
  });
  var localFormat = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
  });
  function tick() {
    var now = new Date();
    et.textContent = etFormat.format(now) + ' ET';
    local.textContent = localFormat.format(now);
    et.dateTime = local.dateTime = now.toISOString();
  }
  if (et && local) {
    tick();
    setInterval(tick, 30000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) tick();
    });
  }

  document.querySelectorAll('.dc-play[data-yt]').forEach(function (button) {
    button.addEventListener('click', function () {
      var frame = document.createElement('iframe');
      frame.title = button.getAttribute('data-title');
      frame.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');
      frame.setAttribute('allowfullscreen', '');
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      // Playback begins only after the visitor activates this button.
      frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(button.getAttribute('data-yt')) + '?autoplay=1&mute=1&playsinline=1';
      button.replaceWith(frame);
      frame.focus({preventScroll: true});
    }, {once: true});
  });
})();
