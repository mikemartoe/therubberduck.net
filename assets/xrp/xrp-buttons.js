/* "XRP Accepted" bar + "Pay with XRP" buttons for therubberduck.net stores (Dec 21 2026).
   Adds a Pay with XRP button under each Stripe / Gumroad buy button and links to /pay-xrp/.
   Gold and Hot Pink special-order colors are card-only: the XRP button hides while one is picked.
   Prices are display-only here; the XRP checkout worker prices every order from its own catalog. */
(function () {
  'use strict';
  var PAY = '/pay-xrp/';
  var KNOWN = ['duck-tee','memeshirt-2-kinds-of-anons','duck-dad-hat','duck-trucker-hat','duck-beanie','duck-mug','duck-patch','duck-koozie','duck-koozie-6-pack','duck-magnet','duck-sticker',
    'signed-dad-hat','signed-trucker-hat','signed-tee','christmas-bundle','christmas-bundle-beanie','christmas-bundle-big-duck','christmas-bundle-big-duck-beanie','christmas-bundle-trd-mvp','anon-mission-vol-1'];
  var SWAP_KEY = 'trd-swap-cart-v1';
  var path = location.pathname.replace(/index\.html$/, '');

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function url(params) { var q = new URLSearchParams(); Object.keys(params).forEach(function (k) { var v = params[k]; if (v !== undefined && v !== null && v !== '') q.set(k, typeof v === 'object' ? JSON.stringify(v) : v); }); return PAY + '?' + q.toString(); }
  function typeOf(slug) { return /^signed-/.test(slug) ? 'signed' : /^christmas-bundle/.test(slug) ? 'bundle' : slug === 'anon-mission-vol-1' ? 'digital' : 'merch'; }
  function isSpecial(c) { return /^(gold|hot ?pink)\b/i.test(String(c || '').replace(/\(.*?\)/g, '').trim()); }

  function xrpButton(cls) {
    var a = el('a', 'xrp-pay' + (cls ? ' ' + cls : ''));
    a.appendChild(el('span', 'xrp-ico', 'XRP'));
    a.appendChild(document.createTextNode('Pay with XRP'));
    return a;
  }
  function note(text) { return el('p', 'xrp-note', text); }

  // ---------- announcement bar ----------
  function bar(anchor, where) {
    if (!anchor || document.querySelector('.xrp-bar')) return;
    var b = el('div', 'xrp-bar');
    b.setAttribute('role', 'note');
    var p = el('span', 'xrp-bar-pill'); p.appendChild(el('i')); p.appendChild(document.createTextNode('XRP Accepted'));
    b.appendChild(p);
    b.appendChild(el('span', 'xrp-bar-t', 'Now accepting XRP on every order. Pay with XRP, no card needed.'));
    var a = el('a', 'xrp-bar-a', 'How it works'); a.href = PAY; b.appendChild(a);
    if (where === 'after') anchor.parentNode.insertBefore(b, anchor.nextSibling); else anchor.parentNode.insertBefore(b, anchor);
  }

  // ---------- gear store cards ----------
  function gearCards() {
    document.querySelectorAll('.item[data-slug]').forEach(function (card) {
      var slug = card.getAttribute('data-slug');
      if (KNOWN.indexOf(slug) < 0) return;
      var buy = card.querySelector('.buy'); if (!buy || buy.parentNode.querySelector('.xrp-pay')) return;
      var a = xrpButton('xrp-pay-card');
      var n = note('Card only for Gold and Hot Pink special orders.');
      function sync() {
        var on = card.querySelector('.sw.on');
        var color = on ? on.getAttribute('data-color') : (card.querySelector('select.csel') || {}).value;
        var special = card.classList.contains('special') || isSpecial(color);
        var preview = slug === 'duck-beanie' && /\(preview\)/i.test(color || '');
        var sizeSel = card.querySelector('select.size');
        var img = card.querySelector('.photo img');
        var p = { type: typeOf(slug), item: slug, color: color || '', size: sizeSel ? sizeSel.value : '' };
        if (img) { var src = img.getAttribute('src') || ''; if (src.charAt(0) === '/') p.img = src; }
        a.href = url(p);
        a.hidden = special || preview; n.hidden = !special;
      }
      buy.parentNode.insertBefore(a, buy.nextSibling);
      buy.parentNode.insertBefore(n, a.nextSibling);
      card.addEventListener('click', function () { setTimeout(sync, 0); });
      card.addEventListener('change', function () { setTimeout(sync, 0); });
      sync();
    });
  }

  // ---------- New Year Mission Bundles (internal slug stays christmas-bundle*) ----------
  function bundles() {
    document.querySelectorAll('section.xb[data-slug^="christmas-bundle"]').forEach(function (sec) {
      var slug = sec.getAttribute('data-slug');
      if (KNOWN.indexOf(slug) < 0) return;
      sec.querySelectorAll('a.xb-buy').forEach(function (buy) {
        if (buy.parentNode.querySelector('.xrp-pay')) return;
        var a = xrpButton('xrp-pay-bundle');
        var n = note('Card only for Gold special-order shirts.');
        function val(f) { var s = sec.querySelector('select[data-f="' + f + '"]'); return s ? s.value : ''; }
        function sync() {
          var opts = {};
          sec.querySelectorAll('select[data-f]').forEach(function (s) { opts[s.getAttribute('data-f')] = s.value; });
          var tee = opts.tee || '';
          var special = isSpecial(tee);
          a.href = url({ type: 'bundle', item: slug, tee: tee, size: opts.size || '', cap: opts.cap || opts.hat || '', beanie: opts.beanie || '' });
          a.hidden = special; n.hidden = !special;
        }
        buy.parentNode.insertBefore(a, buy.nextSibling);
        buy.parentNode.insertBefore(n, a.nextSibling);
        sec.addEventListener('change', function () { setTimeout(sync, 0); });
        sec.addEventListener('click', function () { setTimeout(sync, 0); });
        sync();
      });
    });
  }

  // ---------- shop product pages ----------
  function shopPage() {
    var m = path.match(/^\/shop\/([^\/]+)\/?$/); if (!m) return;
    var slug = m[1]; if (KNOWN.indexOf(slug) < 0) return;
    var ho = document.querySelector('section.ho');
    if (ho) { // color-picker pages (hats, beanie)
      var buy = ho.querySelector('.ho-b'); if (!buy || ho.querySelector('.xrp-pay')) return;
      var a = xrpButton('xrp-pay-shop');
      var n = note('Card only for Gold and Hot Pink special orders.');
      function sync() {
        var on = ho.querySelector('.ho-c[aria-checked="true"]');
        var color = on ? on.getAttribute('data-l') : '';
        var special = isSpecial(color);
        var preview = slug === 'duck-beanie' && /\(preview\)/i.test(color || '');
        var img = document.querySelector('.ho-doc img.prod');
        var p = { type: typeOf(slug), item: slug, color: color };
        if (img && (img.getAttribute('src') || '').charAt(0) === '/') p.img = img.getAttribute('src');
        a.href = url(p); a.hidden = special || preview; n.hidden = !special;
      }
      var box = buy.parentNode; box.parentNode.insertBefore(a, box.nextSibling); box.parentNode.insertBefore(n, a.nextSibling);
      ho.addEventListener('click', function () { setTimeout(sync, 0); });
      ho.addEventListener('keydown', function () { setTimeout(sync, 0); });
      sync();
      return;
    }
    var tg = document.querySelector('a.btn.tg-ob'); // tee pages with color/size selects
    var plain = tg || document.querySelector('main a[href*="paypal.com"], main a[href*="buy.stripe.com"]') || document.querySelector('a[href*="paypal.com"], a[href*="buy.stripe.com"]');
    if (!plain || plain.parentNode.querySelector('.xrp-pay')) return;
    var b = xrpButton('xrp-pay-shop');
    function sync2() {
      var sels = [].slice.call(document.querySelectorAll('select'));
      var color = '', size = '';
      sels.forEach(function (s) {
        var lab = ((s.getAttribute('aria-label') || '') + ' ' + (s.name || '') + ' ' + (s.id || '')).toLowerCase();
        if (/size/.test(lab)) size = s.value; else if (/color|colour/.test(lab)) color = s.value;
      });
      if (!color && !size && sels.length) { sels.forEach(function (s) { if (/^(XS|S|M|L|XL|2XL|3XL)$/i.test(s.value)) size = s.value; else if (!color) color = s.value; }); }
      var img = document.querySelector('main img');
      var p = { type: typeOf(slug), item: slug, color: color, size: size };
      if (img && (img.getAttribute('src') || '').charAt(0) === '/') p.img = img.getAttribute('src');
      b.href = url(p);
      b.hidden = isSpecial(color);
    }
    plain.parentNode.insertBefore(b, plain.nextSibling);
    document.addEventListener('change', function () { setTimeout(sync2, 0); });
    document.addEventListener('click', function () { setTimeout(sync2, 0); });
    sync2();
  }

  // ---------- Swap Shop ----------
  function swapCatalog() { var e = document.getElementById('ss-cart-catalog'); try { return e ? JSON.parse(e.textContent) : {}; } catch (x) { return {}; } }
  function swapItem() {
    var m = path.match(/^\/swap-shop\/item\/([^\/]+)\/?$/); if (!m) return;
    var cat = swapCatalog(), here = '/swap-shop/item/' + m[1] + '/';
    var id = Object.keys(cat).filter(function (k) { return cat[k].u === here; })[0];
    if (!id) return;
    var actions = document.querySelector('.ss-buy .ss-actions') || document.querySelector('.ss-buy');
    if (!actions || actions.querySelector('.xrp-pay')) return;
    var a = xrpButton('xrp-pay-swap');
    a.href = url({ type: 'swap', cart: [{ id: id, qty: 1 }] });
    var stripe = actions.querySelector('a.ss-btn.primary[href*="paypal.com"], a.ss-btn.primary[href*="buy.stripe.com"]');
    if (stripe) actions.insertBefore(a, stripe.nextSibling); else actions.appendChild(a);
    if (cat[id].c < 2500) actions.parentNode.appendChild(note('Swap Shop orders have a $25 minimum. Add this to your cart with other items to pay with XRP.'));
    if (cat[id].c < 2500) a.hidden = true;
  }
  function swapCart() {
    var go = document.getElementById('ss-cart-checkout'); if (!go || document.querySelector('.xrp-pay-cart')) return;
    var a = xrpButton('xrp-pay-cart');
    var n = note('Pay for everything in your cart with one XRP payment.');
    function ids() { try { var v = JSON.parse(localStorage.getItem(SWAP_KEY) || '[]'); return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string'; }) : []; } catch (e) { return []; } }
    function sync() {
      var cat = swapCatalog(); var list = ids().filter(function (id) { return cat[id]; });
      a.href = url({ type: 'swap-cart', cart: list.map(function (id) { return { id: id, qty: 1 }; }) });
      a.hidden = !list.length || go.disabled;
    }
    go.parentNode.insertBefore(a, go.nextSibling);
    go.parentNode.insertBefore(n, a.nextSibling);
    document.addEventListener('click', function () { setTimeout(sync, 50); });
    window.addEventListener('storage', sync);
    setInterval(sync, 1500);
    sync();
  }

  // ---------- Sponsor ----------
  function sponsor() {
    if (!/^\/sponsor\.html$/.test(location.pathname)) return;
    var map = { 'monthly': 'sponsor-monthly', '3-months': 'sponsor-3-months', '6-months': 'sponsor-6-months', 'year': 'sponsor-year' };
    document.querySelectorAll('#rate .buy[data-plan]').forEach(function (buy) {
      var plan = buy.getAttribute('data-plan');
      if (!map[plan] || buy.parentNode.querySelector('.xrp-pay')) return;
      var a = xrpButton('xrp-pay-sponsor'); a.href = url({ type: 'sponsor', item: map[plan] });
      buy.parentNode.insertBefore(a, buy.nextSibling);
    });
  }

  function init() {
    if (/^\/gear\.html$/.test(location.pathname)) {
      var sign = document.querySelector('.sign'); bar(sign, 'after');
      gearCards(); bundles();
    } else if (/^\/(christmas|bundles)\/?$/.test(path)) {
      bar(document.querySelector('main') || document.body.firstElementChild, 'before'); bundles();
    } else if (/^\/shop\//.test(path)) {
      bar(document.querySelector('main h1') || document.querySelector('main'), 'after'); shopPage();
    } else if (/^\/swap-shop/.test(path)) {
      bar(document.querySelector('main') || document.body.firstElementChild, 'before'); swapItem(); swapCart();
    } else if (/^\/sponsor\.html$/.test(location.pathname)) {
      bar(document.querySelector('main') || document.body.firstElementChild, 'before'); sponsor();
    } else if (path === '/' || /^\/merch\.html$/.test(location.pathname)) {
      var st = document.getElementById('stores'); if (st) bar(st, 'before');
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
