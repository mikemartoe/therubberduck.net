/* Site header behaviour for therubberduck.net (markup + /assets/trd/sitenav.css live in each page).
   - phones: the menu and search buttons open their panels
   - search: on first use it fetches /assets/search/site-index.json (built by tools/site-search-build.py:
     rooms, every Q drop, PDFs, videos, recordings, collectibles, the book and every meme) and searches it
     in the browser. X posts are searched by the X Archive's own index: the last row hands the query to /x/.
   - full text: assets/trd/fulltext-search.js adds passage hits, grouped by room, into .tn-full-slot.
     That script loads its index from TRD_FULLTEXT_BASE. Title rows, Inside rows, and the X row stay.
   Listeners sit on document with the native method, so the Duck Pod's soft navigation never drops them,
   and every lookup is by id, so the freshly swapped-in header of the next page just works.            */
(function () {
  'use strict';
  var W = window, D = document;
  if (W.trdNav) return;
  var on = function (t, ty, fn, o) { EventTarget.prototype.addEventListener.call(t, ty, fn, o); };
  var IDX = '/assets/search/site-index.json?v=signal1', data = null, loading = null, hay = null, sel = -1, last = '';
  var RANK = [0, 6, 2, 3, 4, 1, 1, 7, 2, 1, 3];   /* Room, Q drop, PDF, Video, Recording, Collectible, Book, Meme, THE SIGNAL, Q proof, Song */
  function $(id) { return D.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fold(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'"); }
  /* search intents (assets/trd/search-intents.js): a whole-query question like "who is q" runs a better title search */
  var INTENTS = '/assets/trd/search-intents.js?v=signal1';
  /* power syntax (assets/trd/search-syntax.js): quotes, OR, -word, dates and ranges, #10-20 lists; plain queries never touch it */
  var SYNTAX = '/assets/trd/search-syntax.js?v=d2c4c4598c';
  /* The title index URL carries a content hash (?h=) read from a tiny pointer file, so the big file can be kept for a long time
     and a new build (or a new meme from the Meme Desk) still shows up: a new hash is a new URL. IDX stays as the fallback. */
  var IDXV = '/assets/search/site-index.v.json';
  function idxUrl() {
    return fetch(IDXV, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) { return j && /^[0-9a-f]{6,16}$/.test(j.h) ? '/assets/search/site-index.json?h=' + j.h : IDX; })
      .catch(function () { return IDX; });
  }
  function load() {
    if (data || loading) return loading;
    if (!W.trdIntents && !$('trd-intents-js')) { var si = D.createElement('script'); si.id = 'trd-intents-js'; si.src = INTENTS; si.onload = function () { var q = $('tn-q'); if (q && q.value.trim() && data) run(q.value); }; (D.head || D.documentElement).appendChild(si); }
    if (!W.trdSyntax && !$('trd-syntax-js')) { var sx = D.createElement('script'); sx.id = 'trd-syntax-js'; sx.src = SYNTAX; sx.onload = function () { var q = $('tn-q'); if (q && q.value.trim() && data) run(q.value); }; (D.head || D.documentElement).appendChild(sx); }
    loading = idxUrl().then(function (u) { return fetch(u); }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) {
      data = j; hay = j.rows.map(function (r) { return fold(r[1] + ' ' + r[3]); });
      var q = $('tn-q'); if (q && q.value.trim()) run(q.value);
    }).catch(function () { loading = null; msg('Search could not load. Try again in a moment.'); });
    return loading;
  }
  function nav() { return $('trd-nav'); }
  function box() { return $('tn-res'); }
  function msg(t) { var b = box(); if (!b) return; b.innerHTML = '<div class="tn-msg">' + esc(t) + '</div>'; b.hidden = false; }
  function close() { var b = box(), q = $('tn-q'); if (b) b.hidden = true; if (q) q.setAttribute('aria-expanded', 'false'); sel = -1; }
  function xRow(q) {
    var n = data && data.xPosts ? data.xPosts.toLocaleString('en-US') + ' ' : '';
    return '<a class="tn-x" role="option" href="/x/?q=' + encodeURIComponent(q) + '"><span class="tn-k">X</span>Search ' + n + 'X posts for \u201c' + esc(q) + '\u201d \u203a</a>';
  }
  /* Same engine the header search uses. Returns {q, total, items, xPosts, xHref, ready}
     so other rooms (the Ledger) can reuse it without a second index or a second algorithm. */
  function hits(raw) {
    var q = String(raw || '').trim();
    var empty = { q: q, total: 0, items: [], xPosts: (data && data.xPosts) || 0, xHref: '/x/?q=' + encodeURIComponent(q), ready: !!data };
    if (q.length < 2 || !data || !hay) return empty;
    var P = W.trdSyntax && W.trdSyntax.parse(q);
    if (P && P.power) return powerHits(q, P);
    var words = fold(q).split(/\s+/).filter(Boolean);
    /* a lone "q" (not beside drop/post/clearance/anon/proof) must be the word Q, not any q inside a word (Iraq, queen) */
    var qw = words.length > 1 && words.indexOf('q') >= 0 && !words.some(function (w) { return /^(drops?|posts?|clearance|anons?|proofs?)$/.test(w); }) ? /(^|[^a-z0-9])q([^a-z0-9]|$)/ : null;
    var num = /^#?\d{1,4}$/.test(q) ? q.replace('#', '') : null, found = [];
    for (var i = 0; i < hay.length && found.length < 4000; i++) {
      var h = hay[i], ok = true;
      for (var k = 0; k < words.length; k++) if (qw && words[k] === 'q' ? !qw.test(h) : h.indexOf(words[k]) < 0) { ok = false; break; }
      if (ok) found.push(i);
    }
    var rows = data.rows, fq = fold(q);
    function score(i) {
      var r = rows[i], t = fold(r[1]), s = RANK[r[0]] * 10;
      if (t.indexOf(fq) === 0) s -= 30; else if (t.indexOf(fq) >= 0) s -= 20; else if (words.every(function (w) { return t.indexOf(w) >= 0; })) s -= 10;
      if (num && r[0] === 1 && r[2] === '/drops/' + num + '/') s -= 100;
      return s;
    }
    found.sort(function (a, b) { return score(a) - score(b) || a - b; });
    var show = [], per = {}, rest = [];
    found.forEach(function (i) { var t = rows[i][0]; if (show.length < 10 && (per[t] || 0) < 3) { per[t] = (per[t] || 0) + 1; show.push(i); } else rest.push(i); });
    for (var r2 = 0; show.length < 10 && r2 < rest.length; r2++) show.push(rest[r2]);
    show.sort(function (a, b) { return score(a) - score(b) || a - b; });
    var items = show.map(function (i) {
      var r = rows[i];
      return { typeId: r[0], type: data.types[r[0]], title: r[1], href: r[2], blurb: r[3] || '' };
    });
    return { q: q, total: found.length, items: items, xPosts: data.xPosts || 0, xHref: '/x/?q=' + encodeURIComponent(q), ready: true };
  }
  /* Power queries over the title index: OR groups of AND terms, -word, "phrases", and for drops a date range or a number list. */
  var dayOf = [];
  function powerHits(q, P) {
    var S = W.trdSyntax, rows = data.rows, found = [], dropOnly = !!(P.nums || P.date), i, r, m;
    var pos = []; P.groups.forEach(function (g) { g.forEach(function (t) { if (!t.neg) pos.push(t.w); }); });
    for (i = 0; i < rows.length && found.length < 4000; i++) {
      r = rows[i];
      if (dropOnly && r[0] !== 1) continue;
      if (P.nums) { m = /^\/drops\/(\d+)\/$/.exec(r[2]); if (!m || !S.inNums(+m[1], P.nums)) continue; }
      if (P.date) { if (dayOf[i] === undefined) dayOf[i] = S.dropDay(r[1]); if (dayOf[i] < P.date.from || dayOf[i] > P.date.to) continue; }
      if (!S.test(hay[i], P.groups)) continue;
      found.push(i);
    }
    function score(i) {
      if (dropOnly) return i;
      var r = rows[i], t = fold(r[1]), s = RANK[r[0]] * 10;
      pos.forEach(function (w) { if (t.indexOf(w) >= 0) s -= 10; });
      return s * 100000 + i;
    }
    found.sort(function (a, b) { return score(a) - score(b); });
    var show = [], per = {}, rest = [];
    found.forEach(function (i) { var t = rows[i][0]; if (show.length < 10 && (dropOnly || (per[t] || 0) < 3)) { per[t] = (per[t] || 0) + 1; show.push(i); } else rest.push(i); });
    for (var r2 = 0; show.length < 10 && r2 < rest.length; r2++) show.push(rest[r2]);
    show.sort(function (a, b) { return score(a) - score(b); });
    var items = show.map(function (i) { var r = rows[i]; return { typeId: r[0], type: data.types[r[0]], title: r[1], href: r[2], blurb: r[3] || '' }; });
    return { q: q, total: found.length, items: items, xPosts: data.xPosts || 0, xHref: '/x/?q=' + encodeURIComponent(q), ready: true, power: P, dropOnly: dropOnly };
  }
  /* the Ledger has the full drop text and the same syntax: hand it the query (NOT x becomes -x, which it reads) */
  function ledgerRow(q, P) {
    var lq = q.replace(/\bNOT\s+("[^"]*"|\S+)/g, '-$1');
    return '<a class="tn-lg" role="option" href="/ledger.html?q=' + encodeURIComponent(lq) + '"><span class="tn-k">Q Drop Ledger</span><span class="tn-t">Every Q drop for ' + esc(W.trdSyntax.describe(P)) + ' \u203a</span><span class="tn-d">Full drop text, in The Q-drop Ledger</span></a>';
  }
  function tipsCss() {
    if ($('tn-tips-css')) return;
    var st = D.createElement('style'); st.id = 'tn-tips-css';
    st.textContent = '.tn-res .tn-howto{display:block;width:100%;margin:2px 0 0;padding:7px 10px;border:0;background:none;color:#9a8f7a;font:600 11.5px/1.3 "TRN Courier","Courier New",monospace;letter-spacing:.06em;text-align:left;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}' +
      '.tn-res .tn-howto:hover,.tn-res .tn-howto:focus-visible{color:#ffd77a}' +
      '.tn-res .tn-tips{margin:4px 0 6px;padding:8px 10px;border:1px solid #2A3358;border-radius:6px;background:rgba(0,0,0,.35);color:#d8cfbd;font-size:12.5px;line-height:1.4}' +
      '.tn-res .tn-tips-h{display:block;margin:0 0 4px;color:#e3a82b;font:700 10.5px/1.4 "TRN Courier","Courier New",monospace;letter-spacing:.12em;text-transform:uppercase}' +
      '.tn-res .tn-tips ul{list-style:none;margin:0;padding:0}.tn-res .tn-tips li{display:flex;flex-wrap:wrap;gap:2px 10px;align-items:baseline;padding:3px 0}' +
      '.tn-res .tn-tips .tn-try{padding:1px 6px;border:1px solid #3A4570;border-radius:4px;background:#0C1020;color:#ffd77a;font:600 12px/1.5 "TRN Courier","Courier New",monospace;cursor:pointer}' +
      '.tn-res .tn-tips p{margin:6px 0 0;color:#9a8f7a;font-size:11.5px}' +
      '@media (max-width:820px){.tn-res .tn-howto{padding:12px 10px;font-size:12.5px}.tn-res .tn-tips{font-size:13.5px}.tn-res .tn-tips li{padding:5px 0}.tn-res .tn-tips .tn-try{font-size:13px;padding:4px 8px}}';
    (D.head || D.documentElement).appendChild(st);
  }
  function howtoRow() { return W.trdSyntax ? '<button type="button" class="tn-howto" aria-expanded="false">' + esc(W.trdSyntax.linkLabel(D.documentElement.lang)) + '</button>' : ''; }
  on(D, 'click', function (e) {
    var t = e.target; if (!t || !t.closest) return;
    var hb = t.closest('.tn-res .tn-howto'), tr = t.closest('.tn-res .tn-try');
    if (hb) {
      var b = box(), old = b && b.querySelector('.tn-tips');
      if (old) { old.remove(); hb.setAttribute('aria-expanded', 'false'); return; }
      var w = D.createElement('div'); w.innerHTML = W.trdSyntax.tipsHtml(D.documentElement.lang);
      hb.parentNode.insertBefore(w.firstChild, hb.nextSibling); hb.setAttribute('aria-expanded', 'true');
      return;
    }
    if (tr) { var inp = $('tn-q'); if (inp) { inp.value = tr.getAttribute('data-try'); inp.focus(); run(inp.value); } }
  });
  function ledgerReturnHref() {
    try {
      var p = new URLSearchParams(location.search);
      if (p.get('from') !== 'ledger') return '';
      var lq = p.get('lq') || p.get('q') || '';
      return '/ledger.html' + (lq ? '?q=' + encodeURIComponent(lq) : '');
    } catch (e) { return ''; }
  }
  function ledgerBackRow() {
    var href = ledgerReturnHref();
    if (!href) return '';
    return '<a class="tn-ledger-back" href="' + esc(href) + '">\u2190 Back to the Q Drop Ledger</a>';
  }
  function ensureLedgerBackStyle() {
    if (D.getElementById('tn-ledger-back-css')) return;
    var st = D.createElement('style');
    st.id = 'tn-ledger-back-css';
    st.textContent = '.tn-res .tn-ledger-back{display:block;margin:0 0 8px;padding:8px 10px;border:1px solid #00ED39;border-radius:6px;color:#00ED39;text-decoration:none;font-weight:700;letter-spacing:.04em;text-transform:uppercase;font-size:12.5px}.tn-res .tn-ledger-back:hover{background:rgba(0,255,65,.08);color:#fff}';
    (D.head || D.documentElement).appendChild(st);
  }
  /* Text inside the SCI[F] PDFs (assets/trd/scif-search.js, built by tools/scif-fulltext-build.py).
     Loaded only when someone types a search; adds up to 4 files, each with the page and a highlighted line, above the X row. */
  var SCIF = '/assets/trd/scif-search.js?v=54cf398710', scifP = null, dseq = 0;
  function scifLoad() {
    if (W.scifSearch) return Promise.resolve(W.scifSearch);
    if (scifP) return scifP;
    scifP = new Promise(function (ok, no) { var s = D.createElement('script'); s.src = SCIF; s.onload = function () { ok(W.scifSearch); }; s.onerror = function () { scifP = null; no(); }; (D.head || D.documentElement).appendChild(s); });
    return scifP;
  }
  function inDocs(q, b, sq) {
    var my = ++dseq;
    sq = sq || q;
    if (fold(sq).replace(/[^a-z0-9]/g, '').length < 3) return;
    scifLoad().then(function (S) { return S.search(sq).then(function (r) { return { S: S, r: r }; }); }).then(function (o) {
      var r = o.r, inp = $('tn-q');
      if (my !== dseq || !r.docs.length || b.hidden || !inp || inp.value.trim() !== q) return;
      var top = r.docs.slice(0, 4);
      return Promise.all(top.map(function (d) { return o.S.snippets(d, r, 1).catch(function () { return []; }); })).then(function (sn) {
        var inp2 = $('tn-q'); if (my !== dseq || b.hidden || !inp2 || inp2.value.trim() !== q) return;
        var h = '<div class="tn-docs">', n = 0;
        top.forEach(function (d, i) {
          if (r.phrases.length && !sn[i].length) return;
          var p = sn[i].length ? sn[i][0].p : d.pages[0];
          n++;
          h += '<a role="option" href="' + esc(o.S.href(d, p)) + '"><span class="tn-k">Inside</span><span class="tn-t">' + esc(d.title) + '</span><span class="tn-d">' + d.pages.length + (d.pages.length === 1 ? ' page' : ' pages') + ' match \u00b7 p. ' + p + (sn[i].length ? ' \u00b7 ' + sn[i][0].html : '') + '</span></a>';
        });
        if (!n) return;
        var empty = b.querySelector('#tn-empty'); if (empty) empty.remove();
        h += '<a role="option" href="/pdfs.html?find=' + encodeURIComponent(sq) + '"><span class="tn-k">SCI[F]</span><span class="tn-t">' + (r.phrases.length ? 'Open the room to see every match' : r.total.toLocaleString('en-US') + (r.total === 1 ? ' file contains' : ' files contain') + ' \u201c' + esc(sq) + '\u201d \u203a') + '</span></a></div>';
        if (!D.getElementById('tn-docs-css')) { var st = D.createElement('style'); st.id = 'tn-docs-css'; st.textContent = '.tn-res .tn-docs mark{background:#ffd54a;color:#000;padding:0 1px}.tn-res .tn-docs .tn-d{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}'; (D.head || D.documentElement).appendChild(st); }
        var old = b.querySelector('.tn-docs'); if (old) old.remove();
        var x = b.querySelector('.tn-x'), w = D.createElement('div'); w.innerHTML = h;
        x ? b.insertBefore(w.firstChild, x) : b.appendChild(w.firstChild);
      });
    }).catch(function () {});
  }
  function run(raw) {
    var q = raw.trim(), b = box(), inp = $('tn-q');
    if (!b) return;
    if (q.length < 2) { close(); return; }
    if (!data) { msg('Loading the archive index\u2026'); load(); return; }
    var it = W.trdIntents && W.trdIntents.match(q), res = hits(it ? it.t : q), html = ledgerBackRow();
    if (html) ensureLedgerBackStyle();
    var pw = !it && res.power;
    if (pw && res.dropOnly) html += ledgerRow(q, pw);
    html += '<div class="tn-full-slot"></div>';
    res.items.forEach(function (r) {
      html += '<a role="option" href="' + esc(r.href) + '"><span class="tn-k">' + esc(r.type) + '</span><span class="tn-t">' + esc(r.title) + '</span>' + (r.blurb ? '<span class="tn-d">' + esc(r.blurb) + '</span>' : '') + '</a>';
    });
    if (pw && !res.dropOnly) html += ledgerRow(q, pw);
    if (!res.items.length) html += '<div class="tn-msg" id="tn-empty">Nothing in the rooms, drops, PDFs, videos, recordings or memes for \u201c' + esc(q) + '\u201d.</div>';
    else if (res.total > res.items.length) html += '<div class="tn-msg">' + (res.total >= 4000 ? '4,000+' : res.total.toLocaleString('en-US')) + ' title matches; add a word to narrow it down.</div>';
    if (!pw || !res.dropOnly) html += xRow(q);
    var tipsOpen = !!b.querySelector('.tn-tips');
    html += howtoRow(); if (W.trdSyntax) tipsCss();
    b.innerHTML = html; b.hidden = false; sel = -1;
    if (tipsOpen) { var hb = b.querySelector('.tn-howto'); if (hb) hb.click(); }
    if (inp) inp.setAttribute('aria-expanded', 'true');
    if (pw) {
      if (pw.hasWords && !pw.nums) {
        var g0 = (pw.groups[0] || []).filter(function (t) { return !t.neg; }).map(function (t) { return t.phrase ? '"' + t.w + '"' : t.w; }).join(' ');
        if (g0) inDocs(q, b, g0);
        fullText(q, b);
      }
    } else { inDocs(q, b); fullText(q, b); }
  }
  var FULL = '/assets/trd/fulltext-search.js?v=20261226ng', fullP = null, fseq = 0;
  function fullLoad() {
    if (W.trdFulltext) return Promise.resolve(W.trdFulltext);
    if (fullP) return fullP;
    fullP = new Promise(function (ok, no) {
      var s = D.createElement('script');
      s.src = FULL;
      s.onload = function () { ok(W.trdFulltext); };
      s.onerror = function () { fullP = null; no(); };
      (D.head || D.documentElement).appendChild(s);
    });
    return fullP;
  }
  function fullText(q, b) {
    var my = ++fseq;
    if (fold(q).replace(/[^a-z0-9]/g, '').length < 3) return;
    fullLoad().then(function (F) {
      if (!F || my !== fseq) return;
      return F.fill(b, q, function () { return fseq === my; });
    }).catch(function () {});
  }
  function opts() { var b = box(); return b ? b.querySelectorAll('a') : []; }
  function mark(n) { var o = opts(); if (!o.length) return; sel = (n + o.length) % o.length; [].forEach.call(o, function (a, i) { a.classList.toggle('on', i === sel); }); o[sel].scrollIntoView({ block: 'nearest' }); }
  var tmr = 0;
  on(D, 'input', function (e) { if (e.target && e.target.id === 'tn-q') { clearTimeout(tmr); var v = e.target.value; tmr = setTimeout(function () { run(v); }, 110); } });
  on(D, 'focusin', function (e) { if (e.target && e.target.id === 'tn-q') { load(); if (e.target.value.trim().length > 1 && data) run(e.target.value); } });
  on(D, 'pointerover', function (e) { if (e.target && e.target.closest && e.target.closest('.tn-search')) load(); }, { passive: true });
  on(D, 'keydown', function (e) {
    if (!e.target || e.target.id !== 'tn-q') { if (e.key === 'Escape' && nav()) { nav().classList.remove('menu-open', 'search-open'); syncBtns(); close(); } return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); mark(sel + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); mark(sel - 1); }
    else if (e.key === 'Escape') { close(); }
  });
  on(D, 'submit', function (e) {
    if (!e.target || e.target.id !== 'tn-form') return;
    var o = opts(), q = $('tn-q').value.trim();
    if (!q) { e.preventDefault(); return; }
    var pick = sel >= 0 ? o[sel] : (data && o.length && !o[0].classList.contains('tn-x') ? o[0] : null);
    if (pick) { e.preventDefault(); pick.click(); }   /* else: the form goes to the X Archive search */
  });
  function syncBtns() {
    var n = nav(); if (!n) return;
    var m = $('tn-menu'), s = $('tn-sbtn');
    if (m) m.setAttribute('aria-expanded', n.classList.contains('menu-open') ? 'true' : 'false');
    if (s) s.setAttribute('aria-expanded', n.classList.contains('search-open') ? 'true' : 'false');
  }
  on(D, 'click', function (e) {
    var t = e.target, n = nav(); if (!n || !t || !t.closest) return;
    if (t.closest('#tn-menu')) { n.classList.toggle('menu-open'); n.classList.remove('search-open'); close(); syncBtns(); return; }
    if (t.closest('#tn-sbtn')) {
      n.classList.toggle('search-open'); n.classList.remove('menu-open'); syncBtns();
      if (n.classList.contains('search-open')) { load(); var q = $('tn-q'); if (q) q.focus(); } else close();
      return;
    }
    if (t.closest('.tn-res a') || t.closest('.tn-links a')) { n.classList.remove('menu-open', 'search-open'); syncBtns(); close(); return; }
    if (!t.closest('#trd-nav')) { if (n.classList.contains('menu-open') || n.classList.contains('search-open')) { n.classList.remove('menu-open', 'search-open'); syncBtns(); } close(); }
  });
  /* mark the current room */
  function current() {
    var n = nav(); if (!n) return;
    var p = location.pathname.replace(/index\.html$/, '');
    [].forEach.call(n.querySelectorAll('.tn-links a'), function (a) {
      var h = a.getAttribute('href'); if (h === p || (h === '/x/' && p.indexOf('/x/') === 0)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  current();
  var MO = W.MutationObserver; try { var pr = new MO(function () {}); if (pr.constructor) MO = pr.constructor; pr.disconnect(); } catch (x) {}
  function watch() { if (D.body) new MO(current).observe(D.body, { childList: true }); }
  if (D.readyState === 'loading') on(D, 'DOMContentLoaded', function () { current(); watch(); }); else watch();
  /* the site footer is always the last thing on the page: the suggestion section (suggest.js?v=ctxfix1) and anything
     else added to the end of <body> goes above it */
  function footLast() {
    var f = D.querySelector('footer.site-foot'), b = D.body; if (!f || !b) return;
    var sg = D.getElementById('trd-suggest');
    if (f.parentNode !== b) { b.insertBefore(f, sg && sg.parentNode === b ? sg.nextSibling : null); return; }
    if (sg && sg.parentNode === b && (f.compareDocumentPosition(sg) & 4)) b.insertBefore(f, sg.nextSibling);
  }
  if (D.body) { footLast(); new MO(footLast).observe(D.body, { childList: true }); }
  else on(D, 'DOMContentLoaded', function () { footLast(); new MO(footLast).observe(D.body, { childList: true }); });
  /* footer: 'Suggestion box' opens the same card as the corner box (suggest.js?v=ctxfix1); without it, go to the X profile */
  on(D, 'click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-sug-open]'); if (!b) return;
    if (W.trdSuggest && W.trdSuggest.open) { e.preventDefault(); W.trdSuggest.open(e); }
  });
  W.trdNav = { load: load, run: run, hits: hits };
  /* Pages with the site header: ?q= opens the existing header search on that query. */
  function bootQ() {
    if (/\/(ledger|search)\.html$/.test(location.pathname)) return;
    var inp = $('tn-q'), q;
    try { q = new URLSearchParams(location.search).get('q'); } catch (e) { return; }
    if (!inp || !q) return;
    inp.value = q;
    var n = nav(); if (n) n.classList.add('search-open');
    load(); run(q);
  }
  if (D.readyState === 'loading') on(D, 'DOMContentLoaded', bootQ); else bootQ();
})();
/* 8ch.net deep links open the 8ch.net homepage, and the Wayback Machine blocks
   8ch.net itself. assets/trd/source-link.js sends each one to the live 8kun
   thread or to a Wayback capture of the dchan archive of that same post.
   Runs on every page that loads this file, including the ledger. */
(function () {
  var W = window, D = document;
  if (W.trdArch) return;
  function boot() { if (W.trdSourceLink) W.trdSourceLink.scan(D.body); }
  if (W.trdSourceLink) { W.trdArch = { scan: W.trdSourceLink.scan }; boot(); return; }
  if (D.querySelector('script[data-trd-source]')) { W.trdArch = { scan: function () {} }; return; }
  var s = D.createElement('script');
  s.src = '/assets/trd/source-link.js?v=20261112b';
  s.setAttribute('data-trd-source', '');
  s.onload = function () { W.trdArch = { scan: W.trdSourceLink ? W.trdSourceLink.scan : function () {} }; boot(); };
  (D.head || D.documentElement).appendChild(s);
})();

/* Footer language switcher. No geo-redirects. Locale pages live under /fr/, /fr-ca/, /de/, /es/, /ja/, /nl/, /en-au/. */
(function () {
  var W = window, D = document;
  if (W.trdLangSwitch) return;
  W.trdLangSwitch = true;
  var LOCALES = [
    { prefix: '', lang: 'en', hreflang: 'en', label: 'English' },
    { prefix: 'en-au', lang: 'en-AU', hreflang: 'en-AU', label: 'English (Australia)' },
    { prefix: 'es', lang: 'es', hreflang: 'es', label: 'Español' },
    { prefix: 'fr', lang: 'fr-FR', hreflang: 'fr-FR', label: 'Français' },
    { prefix: 'fr-ca', lang: 'fr-CA', hreflang: 'fr-CA', label: 'Français (Canada)' },
    { prefix: 'de', lang: 'de', hreflang: 'de', label: 'Deutsch' },
    { prefix: 'nl', lang: 'nl-NL', hreflang: 'nl-NL', label: 'Nederlands' },
    { prefix: 'ja', lang: 'ja', hreflang: 'ja', label: '日本語' }
  ];
  var TRANSLATED = {
    '/': 1, '/merch.html': 1, '/sponsor.html': 1, '/join.html': 1, '/process.html': 1,
    '/shop/duck-dad-hat/': 1, '/shop/duck-koozie/': 1, '/shop/duck-koozie-6-pack/': 1,
    '/shop/duck-magnet/': 1, '/shop/duck-mug/': 1, '/shop/duck-patch/': 1,
    '/shop/duck-sticker/': 1, '/shop/duck-tee/': 1, '/shop/duck-trucker-hat/': 1,
    '/shop/premium-wool-cap/': 1, '/shop/signed-dad-hat/': 1, '/shop/signed-tee/': 1,
    '/shop/signed-trucker-hat/': 1
  };
  function stripLocale(path) {
    return path.replace(/^\/(fr-ca|en-au|fr|de|es|ja|nl)(?=\/|$)/, '') || '/';
  }
  function currentPrefix() {
    var m = location.pathname.match(/^\/(fr-ca|en-au|fr|de|es|ja|nl)(?=\/|$)/);
    return m ? m[1] : '';
  }
  function enPath() {
    var p = stripLocale(location.pathname);
    if (p.length > 1 && !p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) p += '/';
    if (p.endsWith('/index.html')) p = p.slice(0, -10);
    return p || '/';
  }
  function hrefFor(prefix) {
    var en = enPath();
    var has = TRANSLATED[en] || TRANSLATED[en.replace(/\/$/, '') + '/'] || TRANSLATED[en.replace(/\/$/, '')];
    if (en === '/') return prefix ? '/' + prefix + '/' : '/';
    if (has) return (prefix ? '/' + prefix : '') + en;
    return prefix ? '/' + prefix + '/' : '/';
  }
  function ensureCss() {
    if (D.querySelector('link[href*="i18n.css"]')) return;
    var l = D.createElement('link');
    l.rel = 'stylesheet';
    l.href = '/assets/trd/i18n.css?v=2ff883709c';
    (D.head || D.documentElement).appendChild(l);
  }
  function build() {
    var foot = D.querySelector('footer.site-foot');
    if (!foot) return;
    if (foot.querySelector('.sf-langs')) return;
    ensureCss();
    var nav = D.createElement('nav');
    nav.className = 'sf-langs';
    nav.setAttribute('aria-label', 'Language');
    var cur = currentPrefix();
    LOCALES.forEach(function (loc) {
      var a = D.createElement('a');
      a.href = hrefFor(loc.prefix);
      a.lang = loc.lang;
      a.setAttribute('hreflang', loc.hreflang);
      a.textContent = loc.label;
      if (loc.prefix === cur) a.setAttribute('aria-current', 'page');
      nav.appendChild(a);
    });
    var legal = foot.querySelector('.sf-legal');
    if (legal) foot.insertBefore(nav, legal);
    else foot.appendChild(nav);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', build);
  else build();
})();

/* Bold Substack signup pop-up: load once on every page that already uses the site nav. */
(function () {
  var D = document, W = window;
  if (W.trdSignupPopBoot) return;
  W.trdSignupPopBoot = true;
  function add(tag, attrs) {
    var el = D.createElement(tag);
    for (var k in attrs) el.setAttribute(k, attrs[k]);
    el.setAttribute('data-trd-keep', '');
    (D.head || D.documentElement).appendChild(el);
    return el;
  }
  if (!D.querySelector('link[href*="signup-pop.css"]')) {
    add('link', { rel: 'stylesheet', href: '/assets/trd/signup-pop.css?v=20261123f2' });
  }
  if (!D.querySelector('script[src*="signup-pop.js"]')) {
    add('script', { src: '/assets/trd/signup-pop.js?v=20270101quiet', defer: '' });
  }
  // --- Swap Shop "before you leave" note (PREVIEW 2026-12-21, preview/swap-shop-open-badge) ---
  if (!document.querySelector('script[src*="/assets/trd/swap-shop-note.js"]')) {
    var sn = document.createElement('script');
    sn.src = '/assets/trd/swap-shop-note.js?v=20261227mb';
    sn.defer = true;
    sn.setAttribute('data-trd-keep', '');
    (document.head || document.documentElement).appendChild(sn);
  }
})();
