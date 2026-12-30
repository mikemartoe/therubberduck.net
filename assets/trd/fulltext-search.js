/* Unified full-text search. Runs in the browser. No analytics, no query logging.
   ONE constant: TRD_FULLTEXT_BASE is where the index files live (trailing slash).
   Production files are on R2 at this version. Token rules match tools/search/tokens.mjs.
   TRD-0087 and TRD-0129 are not in this index. */
(function () {
  'use strict';
  var W = window;
  if (W.trdFulltext) return;
  var TRD_FULLTEXT_BASE = 'https://scif-search.therubberduck.net/fulltext/bd4e851911/';
  var BASE = TRD_FULLTEXT_BASE;
  var man = null, manP = null, stopSet = null, splitSet = null, shardSet = null;
  var cache = Object.create(null);
  var net = { fetches: 0, bytes: 0 };
  var TOKEN = /[a-z0-9]{2,30}/g;

  function fold(s) {
    return String(s || '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\u2018\u2019\u201c\u201d']/g, '');
  }
  function rawTokens(s) {
    var m = fold(s).match(TOKEN);
    if (!m) return [];
    var seen = {}, out = [], i, t;
    for (i = 0; i < m.length; i++) {
      t = m[i];
      if (t.length < 3 && !/^[0-9]{2}$/.test(t)) continue;
      if (seen[t]) continue;
      seen[t] = 1;
      out.push(t);
    }
    return out;
  }
  function flatText(s) { var f = fold(s).replace(/[^a-z0-9]+/g, ' ').trim(); return f ? ' ' + f + ' ' : ''; }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function rx(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function get(rel) {
    if (cache[rel]) return cache[rel];
    var p = fetch(BASE + rel).then(function (r) {
      if (!r.ok) throw new Error(rel);
      return r.arrayBuffer();
    }).then(function (buf) {
      net.fetches++;
      net.bytes += buf.byteLength;
      return JSON.parse(new TextDecoder('utf-8').decode(buf));
    });
    p.catch(function () { delete cache[rel]; });
    cache[rel] = p;
    return p;
  }
  function manifest() {
    if (manP) return manP;
    manP = get('manifest.json').then(function (m) {
      man = m;
      stopSet = {};
      (m.stop || []).forEach(function (s) { stopSet[s] = 1; });
      splitSet = {};
      (m.split || []).forEach(function (s) { splitSet[s] = 1; });
      shardSet = {};
      (m.shards || []).forEach(function (s) { shardSet[s] = 1; });
      return m;
    });
    manP.catch(function () { manP = null; });
    return manP;
  }
  function shardName(w) {
    var p = (w + '_____').slice(0, 2);
    while (splitSet[p] && p.length < 5) p = (w + '_____').slice(0, p.length + 1);
    return p;
  }
  function decode(s) {
    if (!s) return new Int32Array(0);
    var p = s.split('.'), out = new Int32Array(p.length), prev = -1, i;
    for (i = 0; i < p.length; i++) { prev += parseInt(p[i], 36) + 1; out[i] = prev; }
    return out;
  }
  function postings(word) {
    if (stopSet[word]) return Promise.resolve(new Int32Array(0));
    var name = shardName(word);
    if (!shardSet[name]) return Promise.resolve(new Int32Array(0));
    return get('s/' + name + '.json').then(function (sh) { return decode(sh[word]); });
  }
  function intersect(a, b) {
    var out = [], i = 0, j = 0;
    while (i < a.length && j < b.length) {
      if (a[i] < b[j]) i++;
      else if (a[i] > b[j]) j++;
      else { out.push(a[i]); i++; j++; }
    }
    return Int32Array.from(out);
  }
  function roomOf(id) {
    var rs = man.rooms, lo = 0, hi = rs.length - 1, mid, r;
    while (lo < hi) {
      mid = (lo + hi + 1) >> 1;
      if (rs[mid].from <= id) lo = mid;
      else hi = mid - 1;
    }
    r = rs[lo];
    return id >= r.from && id < r.to ? r : null;
  }
  function fileOf(id) {
    var s = man.starts, lo = 0, hi = s.length - 1, mid;
    while (lo < hi) {
      mid = (lo + hi + 1) >> 1;
      if (s[mid] <= id) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
  function termPattern(terms) {
    return terms.map(function (t) {
      return t.split('').map(rx).join("['\u2019]?");
    }).join('|');
  }
  function excerpt(text, terms) {
    var flat = String(text || '').replace(/\s+/g, ' ').trim();
    if (!flat) return '';
    var re = new RegExp('(^|[^A-Za-z0-9])(' + termPattern(terms) + ')(?![A-Za-z0-9])', 'gi');
    var m = re.exec(flat);
    var pos = m ? m.index + m[1].length : 0;
    var start = Math.max(0, pos - 70);
    var end = Math.min(flat.length, (m ? pos : 0) + 160);
    if (start > 0) { var sp = flat.lastIndexOf(' ', start + 12); if (sp > start - 20 && sp < start + 24) start = sp + 1; }
    var slice = flat.slice(start, end);
    var re2 = new RegExp('(^|[^A-Za-z0-9])(' + termPattern(terms) + ')(?![A-Za-z0-9])', 'gi');
    var html = '', last = 0, hit;
    while ((hit = re2.exec(slice))) {
      var a = hit.index + hit[1].length;
      html += esc(slice.slice(last, a)) + '<mark>' + esc(hit[2]) + '</mark>';
      last = a + hit[2].length;
      if (!hit[2].length) re2.lastIndex++;
    }
    html += esc(slice.slice(last));
    return (start > 0 ? '\u2026' : '') + html + (end < flat.length ? '\u2026' : '');
  }
  function score(rec, terms) {
    var title = fold(rec[0]), text = fold(rec[2]), s = 0, i, at;
    for (i = 0; i < terms.length; i++) {
      if (title.indexOf(terms[i]) >= 0) s += 40;
      at = text.indexOf(terms[i]);
      if (at >= 0) s += Math.max(0, 80 - at / 40);
    }
    return s;
  }
  function idsFor(terms) {
    return Promise.all(terms.map(postings)).then(function (lists) {
      lists.sort(function (a, b) { return a.length - b.length; });
      var ids = lists[0];
      for (var i = 1; i < lists.length && ids.length; i++) ids = intersect(ids, lists[i]);
      return ids;
    });
  }
  function union(sets) {
    if (sets.length === 1) return sets[0];
    var seen = {}, out = [];
    sets.forEach(function (s) { for (var i = 0; i < s.length; i++) if (!seen[s[i]]) { seen[s[i]] = 1; out.push(s[i]); } });
    out.sort(function (a, b) { return a - b; });
    return Int32Array.from(out);
  }
  /* Common compounds that are written both as one word and as two. */
  var COMPOUNDS = Object.assign(Object.create(null), {"clockwork":"clock work","deepstate":"deep state","whistleblower":"whistle blower","whistleblowing":"whistle blowing","blackmail":"black mail","offline":"off line","website":"web site","timeline":"time line","timestamp":"time stamp","brainwash":"brain wash","brainwashing":"brain washing","newsletter":"news letter","newspaper":"news paper","headquarters":"head quarters","homeland":"home land","underground":"under ground","oversight":"over sight","falseflag":"false flag","checkpoint":"check point","checklist":"check list","airforce":"air force","aircraft":"air craft","airport":"air port","battlefield":"battle field","battleship":"battle ship","lifetime":"life time","lifestyle":"life style","workforce":"work force","worldwide":"world wide","worldview":"world view","mindcontrol":"mind control","mindwar":"mind war","database":"data base","datacenter":"data center","password":"pass word","passcode":"pass code","feedback":"feed back","background":"back ground","backdoor":"back door","frontline":"front line","frontpage":"front page","nonprofit":"non profit","counterintelligence":"counter intelligence","counterinsurgency":"counter insurgency","geopolitical":"geo political","bioweapon":"bio weapon","bioweapons":"bio weapons","biowarfare":"bio warfare","eyewitness":"eye witness","eyewitnesses":"eye witnesses","fundraising":"fund raising","fundraiser":"fund raiser","lawenforcement":"law enforcement","lawmaker":"law maker","lawmakers":"law makers","policymaker":"policy maker","policymakers":"policy makers","taxpayer":"tax payer","taxpayers":"tax payers","teamwork":"team work","network":"net work","networks":"net works","earthquake":"earth quake","massmedia":"mass media","mainstream":"main stream","southwest":"south west","southeast":"south east","northwest":"north west","northeast":"north east","mideast":"mid east","midnight":"mid night","midday":"mid day","weekend":"week end","weekday":"week day","yearbook":"year book","handbook":"hand book","notebook":"note book","bookstore":"book store","stopwatch":"stop watch","watchdog":"watch dog","watchdogs":"watch dogs","warroom":"war room","wartime":"war time","peacetime":"peace time","powerpoint":"power point","powerplant":"power plant","powerplants":"power plants","safeguard":"safe guard","safeguards":"safe guards","slideshow":"slide show","screenshot":"screen shot","screenshots":"screen shots","download":"down load","microphone":"micro phone","television":"tele vision","telephone":"tele phone","internet":"inter net","cybersecurity":"cyber security","cyberattack":"cyber attack","cyberattacks":"cyber attacks","cyberwar":"cyber war","superpower":"super power","superpowers":"super powers","supernatural":"super natural","superhero":"super hero","overtime":"over time","overthrow":"over throw","undercover":"under cover","underwater":"under water","overhead":"over head","overlook":"over look","outlaw":"out law","halfway":"half way","highway":"high way","railroad":"rail road","railway":"rail way","roadmap":"road map","roadblock":"road block","seaport":"sea port","spacecraft":"space craft","spaceship":"space ship","starship":"star ship","sunlight":"sun light","moonlight":"moon light","daylight":"day light","sunrise":"sun rise","sunset":"sun set","anywhere":"any where","everywhere":"every where","somewhere":"some where","goodbye":"good bye","healthcare":"health care","childcare":"child care","childhood":"child hood","adulthood":"adult hood","brotherhood":"brother hood","neighborhood":"neighbor hood","fatherhood":"father hood","motherhood":"mother hood","kingdom":"king dom","freedom":"free dom","blackout":"black out","shutdown":"shut down","lockdown":"lock down","lockdowns":"lock downs","lockstep":"lock step","breakthrough":"break through","breakdown":"break down","breakout":"break out","fallout":"fall out","standoff":"stand off","standpoint":"stand point","building":"build ing","takeover":"take over","takedown":"take down","turnover":"turn over","turnout":"turn out","pullout":"pull out","pushback":"push back","backlash":"back lash","backbone":"back bone","blueprint":"blue print","hashtag":"hash tag","hashtags":"hash tags","newcomer":"new comer","newcomers":"new comers","gatekeeper":"gate keeper","gatekeepers":"gate keepers","gatekeeping":"gate keeping","dealmaker":"deal maker","peacekeeper":"peace keeper","peacekeepers":"peace keepers","peacekeeping":"peace keeping","warmonger":"war monger","warmongers":"war mongers","warlords":"war lords","warlord":"war lord","gunman":"gun man","gunmen":"gun men","gunpowder":"gun powder","firearms":"fire arms","firearm":"fire arm","firewall":"fire wall","fireworks":"fire works","firefighter":"fire fighter","homepage":"home page","household":"house hold","workplace":"work place","workshop":"work shop","workload":"work load","sometimes":"some times","anytime":"any time","nightmare":"night mare","nightmares":"night mares","overnight":"over night","overseas":"over seas","underline":"under line","understand":"under stand","highlight":"high light","highlights":"high lights","lighthouse":"light house","lightweight":"light weight","heavyweight":"heavy weight","longtime":"long time","handshake":"hand shake","footprint":"foot print","footprints":"foot prints","fingerprint":"finger print","fingerprints":"finger prints","bloodline":"blood line","bloodlines":"blood lines","bloodshed":"blood shed","deathbed":"death bed","birthday":"birth day","birthplace":"birth place","grandfather":"grand father","grandmother":"grand mother","grandparents":"grand parents","boyfriend":"boy friend","girlfriend":"girl friend","girlfriends":"girl friends","boyfriends":"boy friends","classroom":"class room","courtroom":"court room","courthouse":"court house","bedroom":"bed room","bathroom":"bath room","baseball":"base ball","football":"foot ball","basketball":"basket ball","mastermind":"master mind","masterminds":"master minds","masterpiece":"master piece","masterpieces":"master pieces","playbook":"play book","playground":"play ground","playlist":"play list","personality":"person ality","drugstore":"drug store","stockmarket":"stock market","shareholder":"share holder","shareholders":"share holders","stockholder":"stock holder","stockholders":"stock holders","stakeholder":"stake holder","stakeholders":"stake holders","businessman":"business man","businessmen":"business men","congressman":"congress man","congressmen":"congress men","congresswoman":"congress woman","spokesman":"spokes man","spokesperson":"spokes person","chairman":"chair man","headline":"head line","headlines":"head lines","factcheck":"fact check","factchecking":"fact checking","crowdfund":"crowd fund","crowdfunding":"crowd funding","crosscheck":"cross check","crossroad":"cross road","crossroads":"cross roads","crosstalk":"cross talk","typewriter":"type writer","newscast":"news cast","broadcast":"broad cast","broadcasting":"broad casting","podcast":"pod cast","podcasts":"pod casts","webcast":"web cast","livestream":"live stream","livestreaming":"live streaming","moviemaker":"movie maker","filmmaker":"film maker","filmmakers":"film makers","autopilot":"auto pilot","autograph":"auto graph","photoshop":"photo shop","photograph":"photo graph","printout":"print out","printouts":"print outs","dropout":"drop out","dropouts":"drop outs","runaway":"run away","runoff":"run off","runway":"run way","walkway":"walk way","sidewalk":"side walk","sideeffect":"side effect","airline":"air line","airlines":"air lines","airplane":"air plane","airplanes":"air planes","airspace":"air space","seashore":"sea shore","coastline":"coast line","shoreline":"shore line","landmark":"land mark","landmarks":"land marks","landowner":"land owner","landowners":"land owners","homeowner":"home owner","homeowners":"home owners","landlord":"land lord","bookmark":"book mark","bookmarks":"book marks","wordlist":"word list","keyboard":"key board","keyword":"key word","keywords":"key words","keynote":"key note","keystone":"key stone","passport":"pass port","passports":"pass ports","passphrase":"pass phrase","username":"user name","usernames":"user names","nickname":"nick name","nicknames":"nick names","surname":"sur name","codename":"code name","codenames":"code names","codeword":"code word","codewords":"code words","hotline":"hot line","hotspot":"hot spot","hotspots":"hot spots","deadline":"dead line","deadlines":"dead lines","lifeline":"life line","skyline":"sky line","skyscraper":"sky scraper","groundzero":"ground zero","outbreak":"out break","outbreaks":"out breaks","outcome":"out come","outcomes":"out comes","output":"out put","outlet":"out let","downstream":"down stream","downtown":"down town","downfall":"down fall","downturn":"down turn","override":"over ride","overdue":"over due","overview":"over view","overall":"over all","underlying":"under lying","innermost":"inner most","otherwise":"other wise","nevertheless":"never theless","nonetheless":"none theless","meanwhile":"mean while","meantime":"mean time","therefore":"there fore","thereafter":"there after","hereafter":"here after","without":"with out","altogether":"alto gether","allready":"all ready","someday":"some day","anyday":"any day","oneway":"one way","twoway":"two way","threeway":"three way","firstclass":"first class","highclass":"high class","middleclass":"middle class","workingclass":"working class","upperclass":"upper class","lowerclass":"lower class","wholesale":"whole sale","wholesome":"whole some","wholehearted":"whole hearted"});
  /* Plain searches also match compounds written as separate, hyphenated or joined words.
     Quoted phrases, exclusions, OR queries and search intents keep their original behavior. */
  function plainQuery(q, opt) {
    if (opt.any || (opt.not && opt.not.length) || (opt.phrases && opt.phrases.length)) return false;
    if (W.trdSyntax && W.trdSyntax.parse(q).power) return false;
    return !/["\u201c\u201d|]/.test(String(q || ''));
  }
  function queryWords(q) {
    return flatText(q).trim().split(' ').filter(Boolean);
  }
  function optional(p) {
    return p.catch(function () { return new Int32Array(0); });
  }
  function compoundVariants(q, reverse, allowStop) {
    var ws = queryWords(q), variants = [], seen = {};
    if (!ws.length || ws.length > 8) return Promise.resolve([]);
    function add(parts) {
      if (parts.length !== ws.length && parts.join(' ') === ws.join(' ')) return;
      var joined = parts.join(' ');
      if (seen[joined]) return;
      seen[joined] = 1;
      variants.push(parts);
    }
    if (ws.length > 1) {
      for (var i = 0; i < ws.length - 1; i++) {
        for (var n = 2; n <= 3 && i + n <= ws.length; n++) {
          var part = ws.slice(i, i + n), joined = part.join('');
          if (!part.every(function (w) { return /^[a-z0-9]+$/.test(w); })) continue;
          if (!/^[a-z]/.test(joined) || joined.length < 5 || joined.length > 30) continue;
          if (part.some(function (w) { return stopSet[w]; }) && !allowStop) continue;
          add(ws.slice(0, i).concat([joined], ws.slice(i + n)));
        }
      }
    } else if (reverse && /^[a-z]{6,24}$/.test(ws[0])) {
      var word = ws[0];
      if (COMPOUNDS[word]) add(COMPOUNDS[word].split(' '));
      else for (var cut = 3; cut <= word.length - 3; cut++) {
        var a = word.slice(0, cut), b = word.slice(cut);
        if (!stopSet[a] && !stopSet[b]) add([a, b]);
      }
    }
    return Promise.all(variants.map(function (v) {
      var ts = rawTokens(v.join(' ')).filter(function (t) { return !stopSet[t]; });
      if (!ts.length) return null;
      return Promise.all(ts.map(function (t) { return optional(postings(t)); })).then(function (lists) {
        lists.sort(function (a, b) { return a.length - b.length; });
        var ids = lists[0];
        for (var j = 1; j < lists.length && ids.length; j++) ids = intersect(ids, lists[j]);
        if (!ids.length) return null;
        return { words: v, terms: ts, ids: ids, verify: ws.length === 1 };
      });
    })).then(function (list) { return list.filter(Boolean); });
  }

  /* opt.any (search intents): an array of searches; a passage matching any one of them counts. opt.rooms limits the rooms. */
  function search(q, opt) {
    opt = opt || {};
    var sample = opt.sample || 4;
    var show = opt.show || sample;
    var only = opt.only || '';
    var before = { fetches: net.fetches, bytes: net.bytes };
    return manifest().then(function () {
      var groups = (opt.any || [q]).map(function (s) { return rawTokens(s).filter(function (t) { return !stopSet[t]; }); }).filter(function (g) { return g.length; });
      var terms = [];
      groups.forEach(function (g) { g.forEach(function (t) { if (terms.indexOf(t) < 0) terms.push(t); }); });
      var empty = { q: q, terms: terms, total: 0, rooms: [], fetches: 0, bytes: 0 };
      var plain = plainQuery(q, opt);
      if (!terms.length) {
        if (plain && queryWords(q).length > 1) {
          return compoundVariants(q, false, true).then(function (vs) {
            if (!vs.length) return empty;
            return search(vs[0].words.join(' '), { sample: sample, show: show, only: only, rooms: opt.rooms });
          });
        }
        empty.fetches = net.fetches - before.fetches;
        empty.bytes = net.bytes - before.bytes;
        return empty;
      }
      /* opt.not (power syntax): passages with any of these words are left out. */
      var notG = (opt.not || []).map(function (s) { return rawTokens(s).filter(function (t) { return !stopSet[t]; }); }).filter(function (g) { return g.length; });
      var phr = (opt.phrases || []).map(flatText).filter(Boolean);
      if (phr.length) sample = Math.max(sample * 4, 12);
      var originalIds = new Int32Array(0), variantIds = {}, extraTerms = [];
      var qw = queryWords(q), phrase = plain && qw.length > 1 && qw.filter(function (w) { return !stopSet[w]; }).length > 0 ? ' ' + qw.join(' ') + ' ' : '';
      var baseGroups = Promise.all(groups.map(idsFor));
      var variantPromise = !plain ? Promise.resolve([]) : qw.length > 1 ? baseGroups.then(function (base) {
        var none = !base.some(function (b) { return b.length; });
        return compoundVariants(q, false, none);
      }) :
        baseGroups.then(function (base) {
          /* Joined -> separate: if the joined spelling has no passages, try the separate words. */
          if (base.some(function (b) { return b.length; }) && !COMPOUNDS[qw[0]]) return [];
          return compoundVariants(q, true).then(function (vs) {
            if (base.some(function (b) { return b.length; })) return vs.filter(function (v) { return v.words.join(' ') === COMPOUNDS[qw[0]]; });
            return vs;
          });
        });
      return Promise.all([baseGroups, Promise.all(notG.map(idsFor)), variantPromise]).then(function (two) {
        var ids = union(two[0]);
        originalIds = ids;
        if (two[2].length) {
          var sets = [ids];
          two[2].forEach(function (v) {
            sets.push(v.ids);
            v.terms.forEach(function (t) { if (terms.indexOf(t) < 0 && extraTerms.indexOf(t) < 0) extraTerms.push(t); });
            for (var j = 0; j < v.ids.length; j++) {
              var vid = v.ids[j];
              if (!variantIds[vid]) variantIds[vid] = [];
              variantIds[vid].push(v);
            }
          });
          ids = union(sets);
        }
        if (two[1].length) { var no = {}, nx = union(two[1]); for (var z = 0; z < nx.length; z++) no[nx[z]] = 1; ids = Int32Array.from(Array.prototype.filter.call(ids, function (x) { return !no[x]; })); }
        var buckets = {}, counts = {}, order = [], allByRoom = {};
        var enhanced = plain && (qw.length > 1 || two[2].length > 0);
        var original = new Set(originalIds);
        for (var k = 0; k < ids.length; k++) {
          var id = ids[k], room = roomOf(id);
          if (!room || (opt.rooms && opt.rooms.indexOf(room.id) < 0)) continue;
          counts[room.id] = (counts[room.id] || 0) + 1;
          if (only && room.id !== only) continue;
          var b = buckets[room.id];
          if (!b) { b = buckets[room.id] = []; order.push(room); if (enhanced) allByRoom[room.id] = []; }
          if (b.length < sample && (!enhanced || original.has(id))) b.push(id);
          if (enhanced) allByRoom[room.id].push(id);
        }
        var files = {}, need = [], byFile = {};
        function want(id) {
          var f = fileOf(id);
          if (!files[f]) { files[f] = 1; need.push(f); }
        }
        order.forEach(function (room) {
          buckets[room.id].forEach(want);
          /* Give joined-word matches their own sample, even when loose word matches occur earlier. */
          if (enhanced) {
            var added = 0;
            var all = allByRoom[room.id];
            for (var j = 0; j < all.length && added < sample; j++) {
              if (variantIds[all[j]]) { want(all[j]); added++; }
            }
          }
        });
        function loadFile(f, optionalLoad) {
          var pr = get('r/' + f + '.json').then(function (rows) { byFile[f] = rows; });
          return optionalLoad ? pr.catch(function () {}) : pr;
        }
        function recAt(id) {
          var f = fileOf(id);
          var rows = byFile[f];
          if (!rows) return null;
          return rows[id - man.starts[f]] || null;
        }
        var joinedWhole = qw.join('');
        var reversePhrases = two[2].filter(function (v) { return v.verify; }).map(function (v) { return ' ' + v.words.join(' ') + ' '; });
        function relation(rec, id) {
          var title = flatText(rec[0]), body = flatText(rec[2]);
          var both = title + body.slice(1);
          var exact = false;
          if (phrase && (title.indexOf(phrase) >= 0 || body.indexOf(phrase) >= 0)) exact = true;
          if (qw.length > 1 && joinedWhole.length >= 5 && both.indexOf(' ' + joinedWhole + ' ') >= 0) exact = true;
          if (qw.length === 1 && reversePhrases.some(function (r) { return title.indexOf(r) >= 0 || body.indexOf(r) >= 0; })) exact = true;
          var vs = variantIds[id] || [], validVariant = false;
          vs.forEach(function (v) {
            if (!v.verify) validVariant = true;
            else {
              var vp = ' ' + v.words.join(' ') + ' ';
              if (title.indexOf(vp) >= 0 || body.indexOf(vp) >= 0) validVariant = true;
            }
          });
          var rank = 0;
          if (qw.length === 1 && original.has(id)) {
            /* The spelling the visitor typed stays ahead of its separated form. */
            return { rank: 4, valid: true, exact: true };
          }
          if (exact) {
            rank = 3;
            if (phrase && title.indexOf(phrase) >= 0) rank = 4;
            if (qw.length > 1 && title.indexOf(' ' + joinedWhole + ' ') >= 0) rank = 4;
          } else if (validVariant) rank = 2;
          return { rank: rank, valid: original.has(id) || validVariant, exact: exact };
        }
        return Promise.all(need.map(function (f) { return loadFile(f, false); })).then(function () {
          if (!enhanced) return;
          /* The first passages are not always the best ones. Look for the exact phrase in
             additional files, preferring files that contain several of the matching passages.
             Keep this bounded so typing in the header does not download the whole archive. */
          var perRoom = {};
          order.forEach(function (room) {
            var exactCount = 0, groups = {};
            allByRoom[room.id].forEach(function (id) {
              var rec = recAt(id);
              if (rec) {
                if (relation(rec, id).exact) exactCount++;
              } else {
                var f = fileOf(id);
                groups[f] = (groups[f] || 0) + 1;
              }
            });
            if (exactCount >= show) return;
            if (qw.length === 1) {
              /* Check a bounded number of reverse-variant candidates without losing literal matches. */
              var reverseFiles = {};
              allByRoom[room.id].forEach(function (id) {
                if (!original.has(id) && !recAt(id)) reverseFiles[fileOf(id)] = 1;
              });
              groups = {};
              Object.keys(reverseFiles).forEach(function (f) { groups[f] = 1; });
            }
            var list = Object.keys(groups).map(Number).sort(function (a, b) { return groups[b] - groups[a] || a - b; });
            perRoom[room.id] = list.slice(0, 2);
          });
          var extra = {}, wanted = [];
          for (var round = 0; round < 2; round++) {
            order.forEach(function (room) {
              var l = perRoom[room.id] || [], f = l[round];
              if (f !== undefined && !extra[f] && !byFile[f] && wanted.length < (show > 1 ? 12 : 8)) {
                extra[f] = 1; wanted.push(f);
              }
            });
          }
          return Promise.all(wanted.map(function (f) { return loadFile(f, true); }));
        }).then(function () {
          var rooms = order.map(function (room) {
            var source = enhanced ? allByRoom[room.id] : buckets[room.id];
            var highlight = terms.concat(extraTerms);
            var hits = source.map(function (id) {
              var rec = recAt(id);
              if (!rec) return null;
              if (phr.length) { var ft = flatText(rec[0] + ' ' + rec[2]); if (!phr.every(function (p) { return ft.indexOf(p) >= 0; })) return null; }
              if (!enhanced) return { title: rec[0], url: rec[1], excerpt: excerpt(rec[2], terms), score: score(rec, terms) };
              var rel = relation(rec, id);
              if (!rel.valid) return null;
              var exTerms = highlight;
              if (rel.exact && phrase) {
                /* Start the excerpt at the exact phrase when the passage itself contains it. */
                var body = fold(rec[2]);
                if (body.indexOf(qw.join(' ')) >= 0) exTerms = [qw.join(' ')];
                else if (body.indexOf(joinedWhole) >= 0) exTerms = [joinedWhole];
                else if (mergedHighlight(rec)) exTerms = [mergedHighlight(rec)];
              } else if (rel.exact && reversePhrases.length) {
                for (var j = 0; j < reversePhrases.length; j++) {
                  var rp = reversePhrases[j].trim();
                  if (fold(rec[2]).indexOf(rp) >= 0) { exTerms = [rp]; break; }
                }
              }
              return { title: rec[0], url: rec[1], excerpt: excerpt(rec[2], exTerms), score: score(rec, highlight) + rel.rank * 1000, exact: rel.exact };
            }).filter(Boolean).sort(function (a, b) { return b.score - a.score; }).slice(0, show);
            return { id: room.id, label: room.label, total: counts[room.id] || 0, hits: hits };
          }).filter(function (r) { return r.hits.length; });
          function mergedHighlight(rec) {
            var body = fold(rec[2]), vs = two[2];
            for (var j = 0; j < vs.length; j++) {
              if (vs[j].verify) continue;
              for (var k = 0; k < vs[j].words.length; k++) {
                var w = vs[j].words[k];
                if (qw.indexOf(w) < 0 && body.indexOf(w) >= 0) return w;
              }
            }
            return '';
          }
          var reverseUnverified = false;
          if (enhanced && reversePhrases.length) {
            for (var ri = 0; ri < ids.length; ri++) {
              var rid = ids[ri];
              if (original.has(rid)) continue;
              var rr = roomOf(rid), rc = recAt(rid);
              if (!rr || (opt.rooms && opt.rooms.indexOf(rr.id) < 0)) continue;
              /* Count only reverse variants that were actually verified as adjacent words. */
              if (!rc || !relation(rc, rid).valid) counts[rr.id]--;
            }
            rooms.forEach(function (rm) { rm.total = counts[rm.id] || 0; });
          }
          var totalAll = 0;
          man.rooms.forEach(function (r) { totalAll += counts[r.id] || 0; });
          var total = only ? (counts[only] || 0) : totalAll;
          return {
            q: q,
            terms: terms,
            approx: phr.length > 0 || reverseUnverified,
            total: total,
            rooms: rooms,
            fetches: net.fetches - before.fetches,
            bytes: net.bytes - before.bytes
          };
        });
      });
    });
  }

  function ensureCss() {
    if (document.getElementById('tn-full-css')) return;
    var st = document.createElement('style');
    st.id = 'tn-full-css';
    st.textContent = [
      '@media (min-width:821px){',
      '.tn-res .tn-full{margin-top:4px;border-top:1px solid #2A3358;padding-top:4px}',
      '.tn-res .tn-full-h{padding:4px 10px 2px;color:#e3a82b;font:700 10px/1.4 "TRN Courier","Courier New",monospace;letter-spacing:.12em;text-transform:uppercase}',
      '.tn-res .tn-full .tn-d{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
      '.tn-res .tn-full mark{background:#ffd54a;color:#000;padding:0 1px}',
      '.tn-res .tn-full-all{color:#ffd77a;font-weight:700}',
      '}',
      '@media (max-width:820px){',
      '.tn-res .tn-full{margin-top:6px;border-top:1px solid #2A3358;padding-top:6px}',
      '.tn-res .tn-full-h{padding:6px 10px 4px;color:#e3a82b;font:700 11px/1.4 "TRN Courier","Courier New",monospace;letter-spacing:.12em;text-transform:uppercase}',
      '.tn-res .tn-full a{padding:10px 10px}',
      '.tn-res .tn-full .tn-d{white-space:normal;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;font-size:13px}',
      '.tn-res .tn-full mark{background:#ffd54a;color:#000;padding:0 1px}',
      '.tn-res .tn-full-all{color:#ffd77a;font-weight:700;padding-top:12px;padding-bottom:12px}',
      '}'
    ].join('');
    (document.head || document.documentElement).appendChild(st);
  }
  function blockHtml(res, q) {
    if (!res || !res.total) return '';
    var h = '<div class="tn-full"><div class="tn-full-h">In the text</div>';
    var rooms = res.rooms.slice();
    var phrase = flatText(q).trim();
    if (phrase.split(' ').length > 1 && plainQuery(q, {})) {
      rooms.sort(function (a, b) {
        var ah = a.hits[0], bh = b.hits[0];
        return (bh && bh.exact ? 1 : 0) - (ah && ah.exact ? 1 : 0);
      });
    }
    rooms.forEach(function (room) {
      var hit = room.hits[0];
      if (!hit) return;
      h += '<a role="option" href="' + esc(hit.url) + '"><span class="tn-k">' + esc(room.label) + '</span><span class="tn-t">' + esc(hit.title) + '</span><span class="tn-d">' + hit.excerpt + '</span></a>';
    });
    h += '<a class="tn-full-all" role="option" href="/search.html?q=' + encodeURIComponent(q) + '">' + (res.approx ? 'Up to ' : 'All ') + res.total.toLocaleString('en-US') + ' full-text matches</a></div>';
    return h;
  }
  /* Search intents (assets/trd/search-intents.js): whole-query questions like "is q real" get an answer card and a
     better search. A query that matches no intent runs exactly as before. */
  var INTENTS = '/assets/trd/search-intents.js?v=signal1', intP = null;
  function intents() {
    if (W.trdIntents) return Promise.resolve(W.trdIntents);
    if (intP) return intP;
    intP = new Promise(function (ok) {
      if (typeof document === 'undefined' || !document.createElement) { ok(null); return; }
      var s = document.createElement('script');
      s.src = INTENTS;
      s.onload = function () { ok(W.trdIntents || null); };
      s.onerror = function () { intP = null; ok(null); };
      (document.head || document.documentElement).appendChild(s);
    });
    return intP;
  }
  var SYNTAX = '/assets/trd/search-syntax.js?v=d2c4c4598c', synP = null;
  function syntax() {
    if (W.trdSyntax) return Promise.resolve(W.trdSyntax);
    if (synP) return synP;
    synP = new Promise(function (ok) {
      if (typeof document === 'undefined' || !document.createElement) { ok(null); return; }
      var s = document.createElement('script'); s.src = SYNTAX;
      s.onload = function () { ok(W.trdSyntax || null); }; s.onerror = function () { synP = null; ok(null); };
      (document.head || document.documentElement).appendChild(s);
    });
    return synP;
  }
  function intentSearch(q, opt) {
    return Promise.all([intents(), syntax()]).then(function (two) { return two[0]; }).then(function (I) {
      var it = I && I.match(q);
      if (it) { opt.any = it.ft; if (it.rooms && !opt.only) opt.rooms = it.rooms; }
      else if (W.trdSyntax) {
        var P = W.trdSyntax.parse(q);
        if (P.power) { var plan = W.trdSyntax.fulltextPlan(P); opt.any = plan.any.length ? plan.any : ['']; opt.not = plan.not; opt.phrases = plan.phrases; }
      }
      return search(q, opt).then(function (res) { return { res: res, I: I, it: it }; });
    });
  }
  function titleRank(title, blurb, phrase) {
    var t = flatText(title), d = flatText(blurb), p = ' ' + phrase + ' ';
    if (t.trim() === phrase) return 5;
    if (t.indexOf(p) === 0) return 4;
    if (t.indexOf(p) >= 0) return 3;
    if (d.indexOf(p) >= 0) return 2;
    var joined = phrase.replace(/ /g, '');
    if (joined.length >= 5 && t.indexOf(' ' + joined + ' ') >= 0) return 3;
    if (joined.length >= 5 && d.indexOf(' ' + joined + ' ') >= 0) return 2;
    return 0;
  }
  var titleIndexP = null;
  function titleIndex() {
    if (!titleIndexP) {
      titleIndexP = fetch('/assets/search/site-index.v.json', { cache: 'no-cache' })
        .then(function (r) { if (!r.ok) throw new Error('index pointer'); return r.json(); })
        .then(function (v) {
          if (!v || !/^[0-9a-f]{6,16}$/.test(v.h)) throw new Error('index pointer');
          return fetch('/assets/search/site-index.json?h=' + v.h);
        })
        .then(function (r) { if (!r.ok) throw new Error('index'); return r.json(); })
        .catch(function () { titleIndexP = null; return null; });
    }
    return titleIndexP;
  }
  /* Reorder the existing title rows without changing the protected navigation script.
     Exact phrases omitted by the category limit can replace weaker displayed rows. */
  function rankHeaderTitles(box, q, current) {
    var phrase = flatText(q).trim();
    if (phrase.split(' ').filter(Boolean).length < 2 || !plainQuery(q, {})) return Promise.resolve();
    function apply(index) {
      if (!current()) return;
      var slot = box.querySelector('.tn-full-slot');
      if (!slot) return;
      var nodes = [], n = slot.nextElementSibling;
      while (n && n.tagName === 'A' && n.querySelector('.tn-k') && n.querySelector('.tn-t') &&
             !n.classList.contains('tn-x') && !n.classList.contains('tn-lg')) {
        nodes.push(n); n = n.nextElementSibling;
      }
      var entries = nodes.map(function (a, i) {
        var title = a.querySelector('.tn-t').textContent;
        var d = a.querySelector('.tn-d');
        return { node: a, i: i, rank: titleRank(title, d ? d.textContent : '', phrase), key: a.getAttribute('href') + '\n' + title };
      });
      if (index && index.rows) {
        var seen = new Set(entries.map(function (e) { return e.key; }));
        var candidates = [];
        index.rows.forEach(function (r, i) {
          var rank = titleRank(r[1], r[3] || '', phrase);
          var key = String(r[2]) + '\n' + String(r[1]);
          if (rank && !seen.has(key)) {
            candidates.push({ r: r, i: i, rank: rank, key: key });
            seen.add(key);
          }
        });
        candidates.sort(function (a, b) { return b.rank - a.rank || a.i - b.i; });
        /* Only bring in exact matches when weaker title rows are displayed. */
        candidates.forEach(function (c) {
          var full = entries.length >= 10;
          if (!full) {
            entries.push(makeEntry(c, entries.length));
          } else {
            var worst = -1;
            entries.forEach(function (e, i) {
              if (!e.rank && (worst < 0 || e.i > entries[worst].i)) worst = i;
            });
            if (worst >= 0) entries[worst] = makeEntry(c, entries[worst].i);
          }
        });
      }
      entries.sort(function (a, b) {
        /* Keep the existing order among equally strong groups, apart from title-before-description. */
        return b.rank - a.rank || a.i - b.i;
      });
      if (document.activeElement && nodes.indexOf(document.activeElement) >= 0) return;
      var changed = entries.length !== nodes.length || entries.some(function (e, i) { return e.node !== nodes[i]; });
      if (changed) {
        entries.forEach(function (e) { box.insertBefore(e.node, n); });
        nodes.forEach(function (old) {
          if (!entries.some(function (e) { return e.node === old; }) && old.parentNode === box) old.remove();
        });
        var emptyTitle = box.querySelector('#tn-empty');
        if (entries.length && emptyTitle) emptyTitle.remove();
      }
      function makeEntry(c, i) {
        var a = document.createElement('a');
        a.setAttribute('role', 'option');
        a.setAttribute('href', c.r[2]);
        a.innerHTML = '<span class="tn-k">' + esc(index.types[c.r[0]]) + '</span><span class="tn-t">' + esc(c.r[1]) + '</span>' +
          (c.r[3] ? '<span class="tn-d">' + esc(c.r[3]) + '</span>' : '');
        return { node: a, i: i, rank: c.rank, key: c.key };
      }
    }
    apply(null);
    return titleIndex().then(function (index) { if (index) apply(index); });
  }

  function fill(box, q, still) {
    ensureCss();
    return intentSearch(q, { sample: 3, show: 1 }).then(function (o) {
      var res = o.res;
      if (still && !still()) return res;
      var inp = document.getElementById('tn-q');
      if (!box || !inp || inp.value.trim() !== String(q).trim()) return res;
      var slot = box.querySelector('.tn-full-slot');
      if (!slot) return res;
      slot.innerHTML = (o.it ? o.I.card(o.it, q) : '') + blockHtml(res, q) + (!o.it && o.I && o.I.loneQ(q) ? o.I.qHint() : '');
      if (res.total || o.it) { var empty = box.querySelector('#tn-empty'); if (empty) empty.remove(); }
      if (!o.it) {
        var current = function () {
          return (!still || still()) && box.querySelector('.tn-full-slot') === slot && !!document.getElementById('tn-q') &&
            document.getElementById('tn-q').value.trim() === String(q).trim();
        };
        /* Keyboard selection in the existing header is index-based; leave its rows alone once selected. */
        if (!box.querySelector('a.on')) return rankHeaderTitles(box, q, function () { return current() && !box.querySelector('a.on'); }).then(function () { return res; });
      }
      return res;
    }).catch(function () { return null; });
  }
  function pageHtml(res, q, only) {
    var chips = '<div class="ft-chips"><button type="button" data-room=""' + (only ? '' : ' aria-pressed="true"') + '>All rooms</button>';
    (man.rooms || []).forEach(function (r) {
      chips += '<button type="button" data-room="' + esc(r.id) + '"' + (only === r.id ? ' aria-pressed="true"' : '') + '>' + esc(r.label) + '</button>';
    });
    chips += '</div>';
    if (!res.terms.length) {
      return chips + '<p class="ft-wait">Type a word of at least three letters.</p>';
    }
    if (!res.total) {
      return chips + '<p class="ft-wait">No passage contains every word in \u201c' + esc(q) + '\u201d.</p>';
    }
    var h = chips + '<p class="ft-count">' + (res.approx ? 'Up to ' : '') + res.total.toLocaleString('en-US') + ' passages</p>';
    res.rooms.forEach(function (room) {
      h += '<section class="ft-room"><h2>' + esc(room.label) + '</h2>';
      room.hits.forEach(function (hit) {
        h += '<a class="ft-hit" href="' + esc(hit.url) + '"><b>' + esc(hit.title) + '</b><span>' + hit.excerpt + '</span></a>';
      });
      if (room.total > room.hits.length) h += '<p class="ft-more">' + room.total.toLocaleString('en-US') + ' in this room. The list shows the first matches.</p>';
      h += '</section>';
    });
    return h;
  }
  function renderPage(el, q) {
    var only = '';
    function draw() {
      el.innerHTML = '<p class="ft-wait">Searching the text\u2026</p>';
      return intentSearch(q, { sample: only ? 12 : 4, show: only ? 12 : 4, only: only }).then(function (o) {
        var res = o.res;
        el.innerHTML = (o.it ? o.I.card(o.it, q) : '') + (!o.it && o.I && o.I.loneQ(q) ? o.I.qHint() : '') + pageHtml(res, q, only);
        [].forEach.call(el.querySelectorAll('[data-room]'), function (b) {
          b.addEventListener('click', function () {
            only = b.getAttribute('data-room') || '';
            draw();
          });
        });
        return res;
      }).catch(function () {
        el.innerHTML = '<p class="ft-wait">The full-text index is not at this address yet (' + esc(BASE) + ').</p>';
      });
    }
    return draw();
  }

  W.trdFulltext = { search: search, fill: fill, renderPage: renderPage, base: BASE };
})();
