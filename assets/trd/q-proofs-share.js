/* Q Proofs only: one Share button opens a menu for the room or an individual proof. */
(function () {
  'use strict';
  if (window.trdQProofsShare) return;
  window.trdQProofsShare = true;
  var D = document, dialog, current = null, opener = null, timer;

  function el(tag, cls, text) {
    var e = D.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  function build() {
    if (dialog) return;
    dialog = el('dialog', 'qps-dialog');
    dialog.id = 'qps-dialog';
    dialog.setAttribute('aria-labelledby', 'qps-title');
    var head = el('div', 'qps-head');
    var title = el('h2', 'qps-title', 'Share');
    title.id = 'qps-title';
    var close = el('button', 'qps-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close share menu');
    head.appendChild(title); head.appendChild(close);
    dialog.appendChild(head);
    dialog.appendChild(el('div', 'qps-url'));
    var list = el('div', 'qps-options');
    var fb = el('a', 'qps-option qps-fb', 'Facebook');
    var x = el('a', 'qps-option qps-x', 'X');
    [fb, x].forEach(function (a) { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
    var copy = el('button', 'qps-option qps-copy', 'Copy link');
    var more = el('button', 'qps-option qps-more', 'More');
    copy.type = 'button'; more.type = 'button';
    [fb, x, copy, more].forEach(function (a) { list.appendChild(a); });
    dialog.appendChild(list);
    var manual = el('input', 'qps-manual');
    manual.type = 'text'; manual.readOnly = true; manual.hidden = true;
    manual.setAttribute('aria-label', 'Link to copy');
    dialog.appendChild(manual);
    var status = el('p', 'qps-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    dialog.appendChild(status);
    D.body.appendChild(dialog);

    close.addEventListener('click', closeMenu);
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) {
        var r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeMenu();
      } else {
        var a = e.target.closest('a.qps-option');
        if (a) setTimeout(closeMenu, 0);
      }
    });
    dialog.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(); }
    });
    dialog.addEventListener('cancel', function (e) { e.preventDefault(); closeMenu(); });
    copy.addEventListener('click', function () { copyLink(); });
    more.addEventListener('click', function () {
      if (!current) return;
      var data = { title: current.title, url: current.url };
      /* Call directly during the tap so iPhone Safari keeps the user gesture. */
      if (typeof navigator.share === 'function') {
        var result;
        try { result = navigator.share(data); }
        catch (err) { showManual('Your phone could not open its share menu. Copy this link or choose another option.'); return; }
        if (result && typeof result.then === 'function') {
          result.then(function () { closeMenu(); }, function (err) {
            if (err && err.name === 'AbortError') return;
            showManual('Your phone could not open its share menu. Copy this link or choose another option.');
          });
        } else closeMenu();
      } else {
        copyLink('This browser has no share menu. ');
      }
    });
  }
  function setStatus(text) {
    if (dialog) dialog.querySelector('.qps-status').textContent = text;
  }
  function showManual(text) {
    if (!dialog || !current) return;
    var input = dialog.querySelector('.qps-manual');
    input.hidden = false; input.value = current.url;
    input.focus(); input.select();
    try { input.setSelectionRange(0, input.value.length); } catch (e) {}
    setStatus(text);
  }
  function legacyCopy(text) {
    var ta = el('textarea');
    ta.value = text; ta.readOnly = true;
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px;';
    dialog.appendChild(ta);
    var ok = false;
    try {
      ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      ok = D.execCommand('copy');
    } catch (e) {}
    ta.remove();
    return ok;
  }
  function copyLink(prefix) {
    if (!current) return;
    var c = current;
    function done(ok) {
      if (current !== c) return;
      if (ok) {
        dialog.querySelector('.qps-copy').textContent = 'Link copied!';
        setStatus((prefix || '') + 'Link copied!');
        try { dialog.querySelector('.qps-copy').focus({ preventScroll: true }); } catch (e) {}
      } else showManual((prefix || '') + 'Touch and hold the link below to copy it.');
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        navigator.clipboard.writeText(c.url).then(function () { done(true); }, function () { done(legacyCopy(c.url)); });
      } catch (e) { done(legacyCopy(c.url)); }
    } else done(legacyCopy(c.url));
  }
  function openMenu(btn) {
    build();
    opener = btn;
    var url = btn.getAttribute('data-qps-url');
    var title = btn.getAttribute('data-qps-title');
    current = { url: url, title: title };
    dialog.querySelector('.qps-title').textContent = title;
    dialog.querySelector('.qps-url').textContent = url;
    dialog.querySelector('.qps-fb').href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url);
    dialog.querySelector('.qps-x').href = 'https://x.com/intent/tweet?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(title);
    dialog.querySelector('.qps-copy').textContent = 'Copy link';
    dialog.querySelector('.qps-manual').hidden = true;
    setStatus('');
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else dialog.setAttribute('open', '');
    btn.setAttribute('aria-expanded', 'true');
    dialog.querySelector('.qps-fb').focus({ preventScroll: true });
  }
  function closeMenu() {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) {
      try { dialog.close(); } catch (e) { dialog.removeAttribute('open'); }
    } else dialog.removeAttribute('open');
    current = null;
    if (opener) {
      opener.setAttribute('aria-expanded', 'false');
      try { opener.focus({ preventScroll: true }); } catch (e) {}
    }
  }
  D.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('button.qps-btn');
    if (!btn) return;
    e.preventDefault(); e.stopPropagation();
    openMenu(btn);
  });

  function updateCount(n) {
    D.querySelectorAll('[data-qps-count]').forEach(function (e) {
      if (e.textContent !== String(n)) e.textContent = String(n);
    });
    D.querySelectorAll('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"],meta[property="og:image:alt"],meta[name="twitter:image:alt"]').forEach(function (m) {
      if (!/^\/q-proofs\/(?:index\.html)?$/.test(location.pathname)) return;
      var old = m.getAttribute('content') || '';
      var next = old.replace(/\b\d+ proofs with the drop and the public record side by side/, n + ' proofs with the drop and the public record side by side')
        .replace(/(The Q Proofs room on The Rubber Duck:.*?)\b\d+ proofs\./, '$1' + n + ' proofs.');
      if (next !== old) m.setAttribute('content', next);
    });
    if (D.querySelector('[data-qps-count]')) {
      D.querySelectorAll('meta[name="description"],meta[property="og:description"],meta[name="twitter:description"]').forEach(function (m) {
        var old = m.getAttribute('content') || '';
        var next = old.replace(/[0-9]+(?= proofs have pages so far)/g, String(n))
          .replace(/[0-9]+(?= proofs with the drop and the public record side by side)/g, String(n));
        if (next !== old) m.setAttribute('content', next);
      });
    }
    D.querySelectorAll('.qps-count-text').forEach(function (e) {
      e.textContent = e.getAttribute('data-template').replace('{n}', String(n));
    });
  }
  function init() {
    D.querySelectorAll('button.qps-btn').forEach(function (b) {
      b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('aria-expanded', 'false');
      b.setAttribute('aria-controls', 'qps-dialog');
    });
    var needs = D.querySelector('[data-qps-count],.qps-count-text');
    var labels = D.querySelectorAll('[data-qps-label]');
    if (!needs && !labels.length) return;
    fetch('/data/q-proofs.json', { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('count unavailable');
      return r.json();
    }).then(function (d) {
      if (!d || !Array.isArray(d.proofs)) return;
      var n = d.proofs.length;
      updateCount(n);
      labels.forEach(function (a) { a.setAttribute('aria-label', a.getAttribute('data-qps-label').replace('{n}', String(n))); });
    }).catch(function () {});
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', init); else init();
})();
