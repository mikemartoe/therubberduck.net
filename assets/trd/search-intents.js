/* Search intents: the questions people type about Q, matched as a WHOLE query before any stopwords are dropped.
   A match shows an answer card (Q's own words, deep-linked, beside named outside views; no verdict) and tells the
   header search (sitenav.js) and the full-text search (fulltext-search.js) what to look for instead.
   A query that matches nothing is untouched: both searches behave exactly as before.
   Demand evidence: /workspace/trd-reports/qanon-search-demand-2026-11-29/REPORT.md (Nov 29, 2026).
   No analytics, no query logging. */
(function () {
  'use strict';
  var W = window;
  if (W.trdIntents) return;
  function fold(s) {
    return String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
      .replace(/[\u2018\u2019\u201c\u201d'`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');
  }
  /* t: title search to run (header); ft: full-text searches, any of which may match; rooms: limit full-text rooms */
  var I = [
    { id: 'what-is-qanon', t: 'qanon', ft: ['qanon', 'anons', 'q clearance patriot'],
      k: ['what is qanon', 'what is q anon', 'whats qanon', 'whats q anon', 'what is a qanon', 'qanon meaning', 'q anon meaning', 'qanon definition', 'qanon what is it', 'what does qanon mean', 'what does qanon stand for', 'qanon explained', 'qanon', 'q anon', 'кьюанон', 'кью анон', 'qanon что это', 'что такое qanon', 'кьюанон что это', 'что такое кьюанон', 'кью анон что это', 'was ist qanon', 'was ist q anon', 'quest ce que qanon', 'que es qanon'],
      q: 'What is QAnon?',
      rec: [['Q drop #4881 \u00b7 Oct 17, 2020', '\u201cThere is \u2018Q\u2019. There are \u2018Anons\u2019. There is no \u2018Qanon\u2019. Media labeling as \u2018Qanon\u2019 is a method [deliberate]\u2026\u201d', '/drops/4881/'],
            ['Q drop #2598 \u00b7 Dec 12, 2018', '\u201cConfirmed. \u2018QA\u2019 > \u2018QAnon\u2019 > Hammer\u201d', '/drops/2598/'],
            ['Q drop #2687 \u00b7 Feb 10, 2019', '\u201cDid you know there\u2019s been 1,000+ articles written about this movement by the FAKE NEWS media machine?\u201d', '/drops/2687/'],
            ['Song \u00b7 There is no Qanon \u00b7 0:10', 'The Red Pill Album, synced lyrics', '/album/there-is-no-qanon/#t=10.96']],
      out: [['Wikipedia', '\u201ca far-right American political conspiracy myth and political movement that originated in 2017\u201d', 'https://en.wikipedia.org/wiki/QAnon'],
            ['BBC News (Jan 6, 2021)', '\u201ca wide-ranging, completely unfounded theory\u201d', 'https://www.bbc.com/news/53498434'],
            ['CSIS (Jun 10, 2021)', 'a \u201cbig tent\u201d conspiracy theory that emerged in 2017', 'https://www.csis.org/blogs/examining-extremism/examining-extremism-qanon']],
      ru: ['\u0427\u0442\u043e \u0442\u0430\u043a\u043e\u0435 QAnon? (\u043f\u043e-\u0440\u0443\u0441\u0441\u043a\u0438)', '/ru/what-is-qanon/'],
      more: [['What is QAnon? The explainer', '/what-is-qanon/'], ['Every drop, searchable', '/ledger.html'], ['Board history and method', '/Qdrops/']] },
    { id: 'who-is-q', t: 'q clearance', ft: ['q clearance patriot', 'military intelligence', 'tripcode'],
      k: ['who is q', 'who is qanon', 'who is q anon', 'who is behind qanon', 'who was q', 'who is the q', 'who is q qanon', 'is q one person', 'was qanon a person', 'was qanon ever identified', 'who wrote the q drops', 'q clearance', 'q clearance patriot', 'кто такой q', 'кто такой кьюанон', 'wer ist q'],
      q: 'Who is Q?',
      rec: [['Q drop #34 \u00b7 Nov 1, 2017', 'Signed \u201cQ Clearance Patriot\u201d', '/drops/34/'],
            ['Q drop #1777 \u00b7 Jul 31, 2018', '\u201cWE ARE Q.\u201d', '/drops/1777/'],
            ['Q drop #4881 \u00b7 Oct 17, 2020', '\u201cThere is \u2018Q\u2019. There are \u2018Anons\u2019. There is no \u2018Qanon\u2019.\u201d', '/drops/4881/']],
      out: [['Oxford, Digital Scholarship in the Humanities (Oct 18, 2023)', 'stylometry study: the closest matches were two social-media activists, not senior officials', 'https://academic.oup.com/dsh/article-abstract/38/4/1418/7321646'],
            ['PolitiFact (Apr 9, 2021)', 'on HBO\u2019s Q: Into the Storm: the evidence is \u201cstill circumstantial\u201d', 'https://www.politifact.com/article/2021/apr/09/what-hbo-qanon-documentary-series-revealed-about-i/']],
      more: [['How each post was dated and sourced', '/process.html']] },
    { id: 'is-q-real', t: 'proof', ft: ['larp', 'disinformation is necessary', 'future proves past', 'proof'],
      k: ['is q real', 'is qanon real', 'is q fake', 'is qanon fake', 'is q legit', 'is q fake or real', 'is q real or fake', 'was qanon debunked', 'is q a larp', 'q larp', 'larp'],
      q: 'Is Q real?',
      rec: [['Q Proofs \u00b7 81 pages', 'Each drop set beside the public record that answered it', '/q-proofs/'],
            ['The Book of Q Proofs \u00b7 v1.5', '609 pages, 99 proofs', '/library/book-of-q-proofs/'],
            ['Q drop #1685 \u00b7 Jul 24, 2018', '\u201cNow do you understand why mirrors and disinformation is necessary?\u201d', '/drops/1685/']],
      out: [['BBC News (Jan 6, 2021)', 'believers say misinformation is sown into the drops on purpose, which makes the theory impossible to disprove', 'https://www.bbc.com/news/53498434'],
            ['Wikipedia', 'calls Q\u2019s claims fabrications', 'https://en.wikipedia.org/wiki/QAnon']],
      more: [['Check any drop by date or number', '/ledger.html']] },
    { id: 'is-q-a-psyop', t: 'psyop', ft: ['psyop', 'psychological operations', 'mindwar'],
      k: ['is q a psyop', 'is qanon a psyop', 'q psyop', 'qanon psyop', 'q psy op', 'is q a psy op', 'was qanon a psyop', 'was q a psyop', 'is q an op', 'q op'],
      q: 'Is Q a psyop?',
      rec: [['Q drop #632 \u00b7 Jan 27, 2018', '\u201cWhat is a PSYOP? Conspiracy PUSH/LABEL [awake]?\u201d', '/drops/632/'],
            ['Q drop #4734 \u00b7 Sep 17, 2020', '\u201cDrop all references re: \u2018Q\u2019 \u2018Qanon\u2019 etc. to avoid ban/termination\u201d', '/drops/4734/'],
            ['SCI[F] \u00b7 From PSYOP to MindWar', 'the paper, full text', '/library/from-psyop-to-mindwar-the-psychology-of-victory/'],
            ['SCI[F] \u00b7 FM 3-05.30 Psychological Operations', 'the Army field manual, page 1', '/pdfs.html?open=TRD-0002&p=1']],
      out: [['Wikipedia', 'records Steve Bannon and Bill Still calling QAnon a psyop by US intelligence or the FBI', 'https://en.wikipedia.org/wiki/QAnon'],
            ['Q Origins Project, interviewed by The Editorial Board (Feb 8, 2021)', 'argues Q grew out of 4chan \u201cLARP\u201d culture, not an intelligence operation', 'https://www.editorialboard.com/who-needs-russia-when-theres-huge/']],
      more: [] },
    { id: 'q-drops', t: 'q drop', ft: ['drop'], rooms: ['drop', 'scif', 'lyric', 'ducksauce'],
      k: ['q drops', 'q drop', 'qanon drops', 'q anon drops', 'what are q drops', 'all q drops', 'list of q drops', 'new q drops', 'latest q drops', 'q posts', 'q anon posts', 'qanon posts', 'q breadcrumbs', 'qdrops', 'every q drop'],
      q: 'What are Q drops?',
      rec: [['The Q-drop Ledger', 'All 4,966 drops, dated, searchable', '/ledger.html'],
            ['Every drop by month', '#1 to #4966, full text', '/drops/'],
            ['Q drop #1 \u00b7 Oct 28, 2017, 4:44 PM ET', 'the first, 4chan /pol', '/drops/1/'],
            ['Q drop #4966 \u00b7 Nov 27, 2022, 8:06 PM ET', 'the last, 8kun /qresearch', '/drops/4966/'],
            ['SCI[F] \u00b7 The complete Q Alerts printout', 'every drop on paper', '/pdfs.html?open=TRD-0008&p=1']],
      out: [['BBC News (Jan 6, 2021)', 'the posts \u201cbecame known as \u2018Q drops\u2019 or \u2018breadcrumbs\u2019\u201d', 'https://www.bbc.com/news/53498434']],
      more: [['Board history', '/Qdrops/']] },
    { id: 'wwg1wga', t: 'wwg1wga', ft: ['wwg1wga'],
      k: ['wwg1wga', 'wwg1wga meaning', 'what does wwg1wga mean', 'what is wwg1wga', 'wwg1wga stands for', 'wwg1wga stand for', 'where we go one we go all', 'where we go 1 we go all', 'wwg1wga song', 'wwg1wga lyrics', 'wwg1wga что это'],
      q: 'WWG1WGA: what does it mean?',
      rec: [['Q drop #513 \u00b7 Jan 8, 2018', 'the first drop to sign off \u201cWHERE WE GO ONE, WE GO ALL\u201d (197 drops use it)', '/drops/513/'],
            ['Q drop #703 \u00b7 Feb 10, 2018', 'pairs it with JFK: \u201cring the bell of FREEDOM \u2026 Where we go one, we go all\u201d', '/drops/703/'],
            ['THE SIGNAL \u00b7 QPROOF: IRAN DELTA-2019', 'a drop signed WWG1WGA, beside the record', '/newsroom/qproof-iran-delta-2019/']],
      out: [['Wiktionary', 'traces the phrase to a ship\u2019s bell in the 1996 film White Squall', 'https://en.wiktionary.org/wiki/WWG1WGA'],
            ['Los Angeles Times (Dec 7, 2021)', 'interviews the White Squall screenwriter who wrote the line', 'https://www.latimes.com/california/story/2021-12-07/how-qanon-has-hijacked-hollywood-movies-for-conspiracy-theories']],
      more: [] },
    { id: 'qanon-epstein', t: 'epstein', ft: ['epstein'], rooms: ['drop', 'scif', 'ducksauce', 'lyric'],
      k: ['qanon epstein', 'q anon epstein', 'epstein qanon', 'qanon epstein files', 'what is qanon saying about epstein', 'what is qanon saying about the epstein files', 'q epstein', 'q drops epstein'],
      q: 'QAnon and Epstein',
      rec: [['37 drops name Epstein', 'open the Q Drop Ledger filtered to them', '/ledger.html?q=epstein'],
            ['THE SIGNAL \u00b7 Why was a dentist chair found inside Epstein\u2019s mansion?', 'Daily Mail, 2016', '/newsroom/epstein-dentist-chair-daily-mail-2016/'],
            ['Song \u00b7 Welcome To Epstein Island', 'The Red Pill Album', '/album/welcome-to-epstein-island/']],
      out: [['Wikipedia', 'mainstream overview of QAnon and its claims', 'https://en.wikipedia.org/wiki/QAnon']],
      more: [] },
    { id: 'still-posting', t: 'q drop', ft: ['last drop'],
      k: ['is q still posting', 'is qanon still posting', 'is qanon still a thing', 'is qanon still active', 'is qanon still around', 'is q still active', 'what happened to q', 'what happened to qanon', 'what happened to q anon', 'where did qanon go', 'where did q go', 'why did qanon stop posting', 'why did q stop posting', 'when did qanon stop posting', 'when did q stop posting', 'last q drop', 'q last drop', 'when did qanon start', 'when did q start', 'first q drop'],
      q: 'Is Q still posting?',
      rec: [['Q drop #4953 \u00b7 Dec 8, 2020', 'the last post before an 18-month gap', '/drops/4953/'],
            ['Q drop #4954 \u00b7 Jun 24, 2022, 9:26 PM ET', '\u201cShall we play a game once more?\u201d', '/drops/4954/'],
            ['Q drop #4964 \u00b7 Nov 27, 2022', '\u201cBe aware of false prophets.\u201d', '/drops/4964/'],
            ['Q drop #4966 \u00b7 Nov 27, 2022, 8:06 PM ET', 'the last numbered drop in the archive', '/drops/4966/'],
            ['Q drop #1 \u00b7 Oct 28, 2017, 4:44 PM ET', 'where it started', '/drops/1/']],
      out: [['CSIS (Jun 10, 2021)', 'wrote that there had been no drops since December 2020 (before the 2022 return)', 'https://www.csis.org/blogs/examining-extremism/examining-extremism-qanon']],
      more: [] },
    { id: 'was-q-right', t: 'proof', ft: ['future proves past', 'proof'],
      k: ['was qanon right', 'was q right', 'did q predictions come true', 'what did qanon predict', 'what did q predict', 'q proofs', 'q proof', 'qproof', 'qproofs', 'proofs', 'book of q proofs', 'future proves past'],
      q: 'Was Q right?',
      rec: [['Q Proofs \u00b7 81 pages', 'each drop beside the public record that answered it', '/q-proofs/'],
            ['The Book of Q Proofs \u00b7 v1.5', '609 pages, 99 proofs', '/library/book-of-q-proofs/'],
            ['Q Drop Deltas', 'every drop by calendar date', '/deltas/']],
      out: [['Wikipedia', 'calls Q\u2019s claims fabrications', 'https://en.wikipedia.org/wiki/QAnon'],
            ['BBC News (Jan 6, 2021)', 'calls the theory \u201ccompletely unfounded\u201d', 'https://www.bbc.com/news/53498434']],
      more: [] },
    { id: 'qanon-conspiracy', t: 'qanon', ft: ['qanon', 'conspiracy'],
      k: ['qanon conspiracy', 'qanon conspiracy theory', 'qanon theory', 'qanon theories', 'qanon movement', 'qanon conspiracy movement', 'qanon beliefs', 'q anon conspiracy', 'q anon theory', 'теория заговора qanon', 'qanon теория заговора', 'qanon теория', 'движение qanon', 'сообщество qanon'],
      q: 'The QAnon \u201cconspiracy theory\u201d',
      rec: [['Q drop #4881 \u00b7 Oct 17, 2020', '\u201cMedia labeling as \u2018Qanon\u2019 is a method [deliberate]\u2026\u201d', '/drops/4881/'],
            ['Q drop #632 \u00b7 Jan 27, 2018', '\u201cConspiracy PUSH/LABEL [awake]?\u201d', '/drops/632/'],
            ['Q drop #2687 \u00b7 Feb 10, 2019', '\u201cWhy does the FAKE NEWS media continue to attack a so-called \u2018conspiracy\u2019?\u201d', '/drops/2687/']],
      out: [['CSIS (Jun 10, 2021)', 'backgrounder on the movement\u2019s history and ideology', 'https://www.csis.org/blogs/examining-extremism/examining-extremism-qanon'],
            ['Wikipedia', 'mainstream overview', 'https://en.wikipedia.org/wiki/QAnon']],
      ru: ['\u0427\u0442\u043e \u0442\u0430\u043a\u043e\u0435 QAnon? (\u043f\u043e-\u0440\u0443\u0441\u0441\u043a\u0438)', '/ru/what-is-qanon/'],
      more: [['What is QAnon? The explainer', '/what-is-qanon/'], ['Board history and method', '/Qdrops/']] }
  ];
  var BY = Object.create(null);
  I.forEach(function (it) { it.k.forEach(function (k) { BY[fold(k)] = it; }); });
  function match(q) { return BY[fold(q)] || null; }
  /* The "q" rule: a lone "q" is a keyword only when it is the whole query or sits next to drop/post/clearance/anon. */
  function loneQ(q) {
    var w = fold(q).split(' ');
    if (w.length < 2 || w.indexOf('q') < 0) return false;
    return !w.some(function (x) { return /^(drops?|posts?|clearance|anons?|proofs?)$/.test(x); });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function css() {
    if (document.getElementById('trd-intent-css')) return;
    var st = document.createElement('style');
    st.id = 'trd-intent-css';
    st.textContent = [
      '@media (min-width:821px){',
      '.trd-card{margin:4px 0 8px;padding:10px 12px 8px;border:1px solid #e3a82b;border-radius:8px;background:#151B33;color:#f3e6c8;font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}',
      '.trd-card .trd-card-q{margin:0 0 6px;color:#ffd77a;font:700 15px/1.25 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
      '.trd-card .trd-card-h{margin:8px 0 2px;color:#e3a82b;font:700 10px/1.4 "TRN Courier","Courier New",monospace;letter-spacing:.12em;text-transform:uppercase}',
      '.trd-card a{display:block;padding:4px 6px;border-radius:5px;color:#f3e6c8;text-decoration:none}',
      '.trd-card a:hover,.trd-card a.on{background:#2A3358}',
      '.trd-card a b{color:#fff;font-weight:700}',
      '.trd-card a span{display:block;color:#d8cbb2;font-size:13px}',
      '.trd-card .trd-card-more{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:6px}',
      '.trd-card .trd-card-more a{display:inline;padding:2px 0;color:#ffd77a;font-weight:700}',
      '.trd-card .trd-card-note{margin:6px 0 0;color:#a8956f;font-size:12px}',
      '.trd-qhint{margin:4px 0 6px;padding:6px 10px;color:#c9b48e;font-size:12.5px}',
      '.trd-qhint a{color:#ffd77a;margin-right:10px}',
      '}',
      '@media (max-width:820px){',
      '.trd-card{margin:6px 0 10px;padding:12px 12px 10px;border:1px solid #e3a82b;border-radius:10px;background:#151B33;color:#f3e6c8;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:left}',
      '.trd-card .trd-card-q{margin:0 0 8px;color:#ffd77a;font:700 17px/1.25 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}',
      '.trd-card .trd-card-h{margin:10px 0 4px;color:#e3a82b;font:700 11px/1.4 "TRN Courier","Courier New",monospace;letter-spacing:.12em;text-transform:uppercase}',
      '.trd-card a{display:block;padding:9px 8px;border-radius:6px;color:#f3e6c8;text-decoration:none;border-top:1px solid #2A3358}',
      '.trd-card a b{color:#fff;font-weight:700;font-size:14px}',
      '.trd-card a span{display:block;color:#d8cbb2;font-size:14px}',
      '.trd-card .trd-card-more{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px}',
      '.trd-card .trd-card-more a{display:inline-block;padding:8px 0;border-top:0;color:#ffd77a;font-weight:700}',
      '.trd-card .trd-card-note{margin:8px 0 0;color:#a8956f;font-size:12.5px}',
      '.trd-qhint{margin:6px 0 8px;padding:8px 10px;color:#c9b48e;font-size:13.5px}',
      '.trd-qhint a{display:inline-block;color:#ffd77a;margin:4px 12px 4px 0}',
      '}'
    ].join('');
    (document.head || document.documentElement).appendChild(st);
  }
  function card(it, q) {
    css();
    var more = it.more;
    /* a Russian query gets the Russian explainer first */
    if (it.ru && /[\u0400-\u04FF]/.test(String(q || ''))) more = [it.ru].concat(more.filter(function (r) { return r[1] !== '/what-is-qanon/'; }));
    var h = '<div class="trd-card" data-intent="' + esc(it.id) + '"><p class="trd-card-q">' + esc(it.q) + '</p><div class="trd-card-h">In Q\u2019s words \u00b7 the record</div>';
    it.rec.forEach(function (r) { h += '<a role="option" href="' + esc(r[2]) + '"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></a>'; });
    if (it.out.length) {
      h += '<div class="trd-card-h">What others say</div>';
      it.out.forEach(function (r) { h += '<a role="option" href="' + esc(r[2]) + '" target="_blank" rel="noopener nofollow"><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + ' \u2197</span></a>'; });
    }
    if (more.length) {
      h += '<div class="trd-card-more">';
      more.forEach(function (r) { h += '<a role="option" href="' + esc(r[1]) + '">' + esc(r[0]) + ' \u203a</a>'; });
      h += '</div>';
    }
    return h + '<p class="trd-card-note">The record beside the public record. You decide.</p></div>';
  }
  function qHint() {
    css();
    return '<div class="trd-qhint">Searching for Q? Try: <a href="/search.html?q=what%20is%20qanon">what is qanon</a><a href="/search.html?q=who%20is%20q">who is q</a><a href="/search.html?q=is%20q%20real">is q real</a><a href="/search.html?q=q%20drops">q drops</a></div>';
  }
  W.trdIntents = { match: match, card: card, loneQ: loneQ, qHint: qHint, fold: fold, list: I };
})();
