/* First-visit explainer. Dismissed in this browser only. */
(function () {
  'use strict';
  var KEY = 'rx.exchange.explained.v1';
  if (localStorage.getItem(KEY) === '1') return;
  var main = document.querySelector('.rx-main');
  if (!main) return;
  var box = document.createElement('section');
  box.className = 'rx-card rx-explain';
  box.innerHTML = '<p class="rx-kicker">How the Exchange works</p>' +
    '<h2>Trade what you have for what you need</h2>' +
    '<ol><li>Post what you want.</li><li>See who wants what you already have.</li><li>Trade directly. You and the other member agree on the exchange.</li></ol>' +
    '<button type="button" class="rx-btn primary" id="rx-explain-ok">Got it</button>';
  main.insertBefore(box, main.firstChild);
  document.getElementById('rx-explain-ok').onclick = function () {
    localStorage.setItem(KEY, '1');
    box.remove();
  };
})();
