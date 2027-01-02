
(function () {
  'use strict';
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-dx-share]') : null;
    if (btn) {
      var anchor = btn.getAttribute('data-dx-share');
      var url = 'https://therubberduck.net/dc-watch/#' + anchor;
      e.preventDefault();
      e.stopPropagation();
      history.replaceState(null, '', '#' + anchor);
      if (window.trdShareResults && window.trdShareResults.open) {
        window.trdShareResults.open(btn, url, btn.getAttribute('data-dx-title'));
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(url);
      }
    }
  }, true);
})();
