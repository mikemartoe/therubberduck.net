/* Match items at home to live Wanted posts, shown as listing cards. */
(function () {
  'use strict';
  var root = document.getElementById('rx-have');
  if (!root) return;
  var chips = [];

  function render(results) {
    var html = '<section class="rx-card rx-have-box">' +
      '<div class="rx-chips" id="rx-chips">' + chips.map(function (c, i) {
        return '<button type="button" class="rx-chip" data-i="' + i + '">' + TrdSwapCards.esc(c) + ' ×</button>';
      }).join('') + '</div>' +
      '<form class="rx-form" id="rx-have-form">' +
      '<label>Add an item you already have<input class="rx-field" name="item" maxlength="80" placeholder="cordless drill"></label>' +
      '<button class="rx-btn" type="submit">Add item</button></form>' +
      '<p><button type="button" class="rx-btn primary block" id="rx-have-go"' + (chips.length ? '' : ' disabled') + '>See who wants these</button></p></section>';
    if (results) {
      html += results.map(function (row) {
        return '<section class="rx-have-group"><h2>' + TrdSwapCards.esc(row.query) + '</h2>' +
          '<p class="rx-muted">' + row.peopleWanting + (row.peopleWanting === 1 ? ' member is looking' : ' members are looking') + '</p>' +
          (row.matches.length
            ? '<div class="rx-grid">' + row.matches.map(function (m) { return TrdSwapCards.card(m, { members: [] }); }).join('') + '</div>'
            : '<p class="rx-card">No one has asked for this yet. You can still list it so the next person looking can find it.</p>') +
          '</section>';
      }).join('');
    }
    root.innerHTML = html;
    document.getElementById('rx-have-form').onsubmit = function (ev) {
      ev.preventDefault();
      var val = ev.target.item.value.trim();
      if (val && chips.indexOf(val) < 0) chips.push(val);
      render(results);
    };
    root.querySelectorAll('.rx-chip').forEach(function (btn) {
      btn.onclick = function () {
        chips.splice(Number(btn.getAttribute('data-i')), 1);
        render(results);
      };
    });
    var go = document.getElementById('rx-have-go');
    if (go) go.onclick = function () {
      TrdSwapApi.post('/api/swap/have', { items: chips }).then(function (data) {
        render(data.results || []);
      });
    };
  }
  render(null);
})();
