/* Match items at home to live Wanted posts. No fabricated demand. */
(function () {
  'use strict';
  var root = document.getElementById('rx-have');
  if (!root) return;
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function render(results) {
    var html = '<form class="rx-form rx-card" id="rx-have-form">' +
      '<label>Items you already have<textarea class="rx-field" name="items" required placeholder="push mower&#10;cordless drill&#10;1980s baseball cards"></textarea></label>' +
      '<button class="rx-btn primary" type="submit">See who wants these</button></form>';
    if (results) {
      html += results.map(function (row) {
        return '<section class="rx-card"><h2>' + esc(row.query) + '</h2>' +
          '<p class="rx-muted">' + esc(row.peopleWanting) + ' live Wanted ' + (row.peopleWanting === 1 ? 'post' : 'posts') +
          (row.potentialValue ? ' · listed want value $' + esc(row.potentialValue) : '') + '</p>' +
          (row.matches.length ? '<ul>' + row.matches.map(function (m) {
            return '<li><a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(m.id) + '">' + esc(m.title) + '</a> · @' + esc(m.handle) +
              ' · $' + esc(m.estimatedValue) + ' · <a href="/swap-shop/barter/listing/?id=' + encodeURIComponent(m.id) + '">I have this</a></li>';
          }).join('') + '</ul>' : '<p>No one has posted a matching want yet. You can still list the item so the next person looking can find it.</p>') +
          '</section>';
      }).join('');
    }
    root.innerHTML = html;
    document.getElementById('rx-have-form').onsubmit = function (ev) {
      ev.preventDefault();
      TrdSwapApi.post('/api/swap/have', { text: ev.target.items.value }).then(function (data) {
        render(data.results || []);
      });
    };
  }
  render(null);
})();
