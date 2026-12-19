/* Power search syntax for the header search box and /search.html (the same words The Q-drop Ledger understands).
   Pure logic plus the small "How to search" card. Runs in the browser; no analytics, no query logging.
     "exact phrase"            words in quotes, side by side
     trump OR potus  /  a | b  either one (OR in capitals, so a title word "or" stays a word)
     storm AND trump           both (the default anyway)
     storm -military / NOT x   leave a word out
     2018-01-01..2018-02-01    a date or a date range (also Oct 2018, 10/24/2018, Jan 2018 to Mar 2018)
     #10-20, 3500  /  ##10-20  drop numbers, lists and ranges
   A query with none of these is not "power" and the header runs exactly as before.                       */
(function (W) {
  'use strict';
  if (W.trdSyntax) return;
  var MON = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
  var MONF = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function fold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D\u201E]/g, '"').replace(/[\u2013\u2014]/g, '-'); }
  function dim(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function key(y, m, d) { return y * 10000 + m * 100 + d; }
  /* one date: {y,m,d|null} or null */
  function one(s) {
    s = fold(s).replace(/,/g, ' ').replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/\s+/g, ' ').trim();
    var m;
    if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/))) return ok(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) return ok(+m[1], +m[2], null);
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/))) return ok(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
    if ((m = s.match(/^([a-z]+)\.? (\d{1,2}) (\d{4})$/)) && MON[m[1]]) return ok(+m[3], MON[m[1]], +m[2]);
    if ((m = s.match(/^(\d{1,2}) ([a-z]+)\.? (\d{4})$/)) && MON[m[2]]) return ok(+m[3], MON[m[2]], +m[1]);
    if ((m = s.match(/^([a-z]+)\.? (\d{4})$/)) && MON[m[1]]) return ok(+m[2], MON[m[1]], null);
    return null;
    function ok(y, mo, d) { return (y >= 1990 && y <= 2099 && mo >= 1 && mo <= 12 && (d === null || (d >= 1 && d <= dim(y, mo)))) ? { y: y, m: mo, d: d } : null; }
  }
  function yearOnly(s) { s = String(s).trim(); return /^(19|20)\d{2}$/.test(s) ? { y: +s, m: null, d: null } : null; }
  function lo(o) { return key(o.y, o.m || 1, o.d || 1); }
  function hi(o) { var m = o.m || 12; return key(o.y, m, o.d || dim(o.y, m)); }
  /* the whole string as a date or a date range: {from,to,label} or null */
  function dateOf(s) {
    s = fold(s).trim().replace(/^from\s+/, '');
    var r = s.match(/^(.+?)\s*(?:\.\.|\s-\s|\s+to\s+|\s+through\s+|\s+thru\s+)\s*(.+)$/);
    if (r) {
      var A = one(r[1]) || yearOnly(r[1]), B = one(r[2]) || yearOnly(r[2]);
      if (A && B) { var f = lo(A), t = hi(B); if (t < f) { f = lo(B); t = hi(A); } return { from: f, to: t }; }
      return null;
    }
    var o = one(s);
    return o ? { from: lo(o), to: hi(o) } : null;
  }
  function numsOf(s) {
    s = fold(s).trim().replace(/\s+to\s+/g, '-').replace(/\s*-\s*/g, '-');
    if (!/^#/.test(s)) return null;
    var parts = s.replace(/^#+\s*/, '').split(/\s*(?:,|\||\s)\s*/).filter(Boolean), out = [];
    for (var i = 0; i < parts.length; i++) {
      var m = parts[i].replace(/^#+/, '').match(/^(\d{1,5})(?:-#*(\d{1,5}))?$/);
      if (!m) return null;
      var a = +m[1], b = m[2] != null ? +m[2] : a; if (b < a) { var t = a; a = b; b = t; }
      out.push({ a: a, b: b });
    }
    if (!out.length || (out.length === 1 && out[0].a === out[0].b)) return null;   /* a single #n stays on the old path */
    return out;
  }
  /* words: OR-groups of AND-terms */
  function words(q) {
    var groups = [[]], re = /(-?)"([^"]*)"|(\|)|(\S+)/g, m, s = String(q).replace(/[\u201C\u201D\u201E]/g, '"').replace(/&&/g, ' ');
    var notNext = false;
    while ((m = re.exec(s))) {
      if (m[3] || m[4] === 'OR') { groups.push([]); continue; }
      if (m[4] === 'AND') continue;
      if (m[4] === 'NOT') { notNext = true; continue; }
      var neg = !!m[1] || notNext; notNext = false;
      if (m[2] !== undefined) { var ph = fold(m[2]).trim(); if (ph) groups[groups.length - 1].push({ w: ph, neg: neg, phrase: /\s/.test(ph) }); continue; }
      var w = m[4];
      if (w.charAt(0) === '-' && w.length > 1 && !/^-\d/.test(w)) { neg = true; w = w.slice(1); }
      w = fold(w).replace(/^[^a-z0-9#\[]+|[^a-z0-9\]]+$/g, '');
      if (w) groups[groups.length - 1].push({ w: w, neg: neg, phrase: false });
    }
    return groups.filter(function (g) { return g.some(function (t) { return !t.neg; }) || g.length; });
  }
  function isPower(q) {
    return /"|\u201C|\||&&|\bOR\b|\bAND\b|\bNOT\b|(^|\s)-[^\s\d-]|\.\./.test(q) || !!numsOf(q) || !!dateTail(q);
  }
  /* a date phrase as the whole query, at its end or at its start ("storm Oct 2018", "2018-01-01..2018-02-01 storm") */
  function dateTail(q) {
    var w = String(q).trim().split(/\s+/), d = dateOf(q);
    if (d && !yearOnly(q)) return { date: d, rest: '' };
    for (var cut = Math.min(5, w.length - 1); cut >= 1; cut--) {
      var tail = w.slice(w.length - cut).join(' '), dt = yearOnly(tail) ? null : dateOf(tail);
      if (dt) return { date: dt, rest: w.slice(0, w.length - cut).join(' ') };
      var head = w.slice(0, cut).join(' '), dh = yearOnly(head) ? null : dateOf(head);
      if (dh) return { date: dh, rest: w.slice(cut).join(' ') };
    }
    return null;
  }
  function parse(q) {
    q = String(q || '').trim();
    var P = { q: q, power: false, groups: [], nums: null, date: null, hasWords: false };
    if (!q || !isPower(q)) return P;
    P.power = true;
    P.nums = numsOf(q);
    if (P.nums) return P;
    var dt = dateTail(q), rest = q;
    if (dt) { P.date = dt.date; rest = dt.rest; }
    P.groups = words(rest);
    P.hasWords = P.groups.some(function (g) { return g.some(function (t) { return !t.neg; }); });
    return P;
  }
  /* does folded text h match the word groups? (a lone q is the word Q, never Iraq or queen) */
  var QW = /(^|[^a-z0-9])q([^a-z0-9]|$)/;
  function has(h, t) {
    if (t.w === 'q') return QW.test(h);
    if (t.phrase) return h.indexOf(t.w) >= 0;
    return h.indexOf(t.w) >= 0;
  }
  function test(h, groups) {
    if (!groups.length) return true;
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i], ok = true;
      for (var k = 0; k < g.length; k++) { if (has(h, g[k]) === g[k].neg) { ok = false; break; } }
      if (ok) return true;
    }
    return false;
  }
  /* "Q Drop #12, October 30, 2017" -> 20171030 */
  function dropDay(title) {
    var m = String(title).match(/([A-Za-z]+) (\d{1,2}), (\d{4})\s*$/);
    var mo = m && MON[m[1].toLowerCase()];
    return mo ? key(+m[3], mo, +m[2]) : 0;
  }
  function inNums(n, L) { for (var i = 0; i < L.length; i++) if (n >= L[i].a && n <= L[i].b) return true; return false; }
  function fmtKey(k) { return MONF[(Math.floor(k / 100) % 100) - 1] + ' ' + (k % 100) + ', ' + Math.floor(k / 10000); }
  function describe(P) {
    if (P.nums) return 'drops ' + P.nums.map(function (x) { return x.a === x.b ? '#' + x.a : '#' + x.a + '\u2013' + x.b; }).join(', ');
    var s = P.groups.map(function (g) { return g.map(function (t) { return (t.neg ? 'not ' : '') + '\u201c' + t.w + '\u201d'; }).join(' + '); }).join(' or ');
    if (P.date) s = (s ? s + ', ' : '') + (P.date.from === P.date.to ? 'on ' + fmtKey(P.date.from) : fmtKey(P.date.from) + ' to ' + fmtKey(P.date.to));
    return s;
  }
  /* What the full-text index should look for: positive words per OR group, words to leave out, and phrases to check. */
  function fulltextPlan(P) {
    var any = [], not = [], phrases = [];
    P.groups.forEach(function (g) {
      var pos = g.filter(function (t) { return !t.neg; });
      if (pos.length) any.push(pos.map(function (t) { return t.w; }).join(' '));
      g.forEach(function (t) { if (t.neg) not.push(t.w); else if (t.phrase) phrases.push(t.w); });
    });
    return { any: any, not: not, phrases: phrases };
  }
  /* the How to search card (English; other languages can be added to TIPS by the page language) */
  var TIPS = {
    en: { h: 'How to search', x: 'Close', rows: [
      ['storm trump', 'both words'],
      ['"future proves past"', 'the exact phrase'],
      ['trump OR potus', 'either word (also |)'],
      ['storm -military', 'leave a word out (also NOT)'],
      ['2018-01-01..2018-02-01', 'drops in a date range (also Oct 2018)'],
      ['#10-20, 3500', 'drop numbers, lists and ranges'],
      ['who is q', 'a question gets an answer card']
    ], foot: 'Searches run in your browser. Nothing you type is stored.' }
  };
  function tipsHtml(lang) {
    var T = TIPS[String(lang || 'en').slice(0, 2)] || TIPS.en, h = '<div class="tn-tips" role="note"><b class="tn-tips-h">' + T.h + '</b><ul>';
    T.rows.forEach(function (r) { h += '<li><button type="button" class="tn-try" data-try="' + r[0].replace(/"/g, '&quot;') + '">' + r[0].replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</button><span>' + r[1] + '</span></li>'; });
    return h + '</ul><p>' + T.foot + '</p></div>';
  }
  function linkLabel(lang) { return (TIPS[String(lang || 'en').slice(0, 2)] || TIPS.en).h; }
  W.trdSyntax = { parse: parse, test: test, fold: fold, dropDay: dropDay, inNums: inNums, describe: describe, fulltextPlan: fulltextPlan, tipsHtml: tipsHtml, linkLabel: linkLabel, TIPS: TIPS };
})(typeof window !== 'undefined' ? window : globalThis);
