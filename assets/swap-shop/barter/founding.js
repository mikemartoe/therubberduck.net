/* Founding Swappers beta application. Preview stores applications in this browser only. */
(function () {
  'use strict';
  var KEY = 'trd.swapBarter.founding.v1';
  var CAP = 100;
  var form = document.getElementById('bb-founding-form');
  var status = document.getElementById('bb-founding-status');
  var meter = document.getElementById('bb-founding-fill');
  var countEl = document.getElementById('bb-founding-count');

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
  }
  function save(list) { localStorage.setItem(KEY, JSON.stringify(list)); }
  function renderMeter() {
    var n = load().length;
    if (countEl) countEl.textContent = n + ' of ' + CAP + ' preview applications in this browser';
    if (meter) meter.style.width = Math.min(100, (n / CAP) * 100) + '%';
  }
  renderMeter();
  if (!form) return;
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var data = {
      name: form.name.value.trim(),
      email: form.email.value.trim(),
      handle: form.handle.value.trim().replace(/^@+/, ''),
      city: form.city.value.trim(),
      collects: form.collects.value.trim(),
      zip: form.zip.value.trim(),
      agree: form.agree.checked,
      at: new Date().toISOString()
    };
    if (!data.name || !data.email || !data.handle || !data.zip || !data.agree) {
      status.hidden = false;
      status.textContent = 'Please fill name, email, X handle, ZIP, and accept the beta rules.';
      return;
    }
    var list = load();
    if (list.length >= CAP) {
      status.hidden = false;
      status.textContent = 'The Founding Swappers preview cap of 100 is full in this browser.';
      return;
    }
    list.push(data);
    save(list);
    localStorage.setItem('trd.swapBarter.member.v1', JSON.stringify({
      name: data.name, email: data.email, handle: data.handle, zip: data.zip, verified: true
    }));
    renderMeter();
    status.hidden = false;
    status.innerHTML = 'Application saved for this preview. You are marked as a verified Founding Swapper in this browser. <a href="/swap-shop/barter/trade/">Start a demo trade</a>.';
    form.reset();
  });
})();
