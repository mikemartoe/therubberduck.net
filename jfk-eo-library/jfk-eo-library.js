/* President John F. Kennedy Executive Order Library: same search, shelves, binder and share as /eo-library/eo-library.js, vintage theme. */

const YELLOW_PROMPTS = [
  'Search the Executive Orders',
  '11110',
  'silver certificates',
  'Peace Corps',
  'January 21, 1961',
  'what about the Federal Reserve?',
  'equal employment opportunity',
  'Alabama',
  'emergency board',
  'Medal of Freedom',
  '10924',
  'civil defense',
  'who created the Peace Corps?',
  'Cuba',
  'November 1963',
  'outer space',
  'Mississippi',
  'trade expansion',
  'Vietnam',
  'mental retardation'
];

const SYN = {
  silver: ['silver', 'silver certificates', 'silver bullion', 'standard silver dollars'],
  fed: ['federal reserve', 'federal reserve notes', 'federal reserve bank'],
  jfk: ['jfk', 'john f kennedy', 'john f. kennedy', 'kennedy'],
  peace: ['peace corps'],
  civil: ['civil rights', 'equal employment', 'equal opportunity', 'discrimination'],
  defense: ['civil defense', 'emergency preparedness', 'fallout'],
  space: ['outer space', 'aeronautics', 'space council'],
  labor: ['emergency board', 'labor dispute', 'railway labor'],
  cuba: ['cuba', 'cuban'],
  vietnam: ['vietnam', 'viet-nam', 'viet nam']
};

const STOP = new Set('the a an of and to in is on for at by as or if be it its this that those these with from into upon over under within without than then also such any all each every other another both not no nor but so shall may must will would can could should have has had having been being was were are am do does did doing who what when where why how which whom whose did does was were is are i we you they whats'.split(' '));
const QSTART = /^(who|what|when|where|why|how|which|did|does|do|is|are|was|were|can|could|should|would|will)\b/i;

const TAG_LABEL = {
  labor:'Labor disputes', 'civil-rights':'Civil rights', defense:'Defense', 'foreign-aid':'Foreign aid',
  treasury:'Treasury & currency', 'civil-service':'Civil service', trade:'Trade', emergency:'Emergency preparedness',
  space:'Space', awards:'Medals & awards', lands:'Lands & canal zone', intelligence:'Classification & intelligence',
  cuba:'Cuba', health:'Health & nutrition', economy:'Economy & jobs'
};

const $ = (id) => document.getElementById(id);
const EOS = Array.isArray(window.TRD_EOS) ? window.TRD_EOS : [];
const META = window.TRD_JFK_META || {};
const BYN = new Map(EOS.map((r) => [r.n, r]));
let TEXTS = null;
let textsLoading = null;
let state = { q:'', term:'', year:'', status:'', tag:'', from:'', to:'', num:'', hasQ:false };
let openN = null;

function esc(s){ return String(s||'').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fold(s){
  s = String(s||'').toLowerCase();
  if (s.normalize) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  return s.replace(/[\u2018\u2019]/g,"'").replace(/[\u2013\u2014]/g,'-');
}
function toks(s){ return fold(s).replace(/'/g,'').match(/[a-z0-9]+/g) || []; }
function fmtNum(n){ return Number(n).toLocaleString('en-US'); }

function cleanQuestion(q){
  let s = String(q||'').trim();
  s = s.replace(/\?+\s*$/,'');
  const words = toks(s);
  const kept = words.filter((w,i) => {
    if (STOP.has(w) && words.length>1) return false;
    if (i===0 && QSTART.test(w) && words.length>1) return false;
    return true;
  });
  return kept;
}

function alts(w){
  const a = new Set([w]);
  Object.values(SYN).forEach((list) => {
    if (list.some((x) => fold(x)===w || toks(x).includes(w))) list.forEach((x) => toks(x).forEach((t)=>a.add(t)));
  });
  return [...a];
}

function dist(a,b){
  if (a===b) return 0;
  if (Math.abs(a.length-b.length)>1) return 2;
  // levenshtein capped at 2
  const m=[];
  for(let i=0;i<=a.length;i++){ m[i]=[i]; }
  for(let j=0;j<=b.length;j++) m[0][j]=j;
  for(let i=1;i<=a.length;i++){
    for(let j=1;j<=b.length;j++){
      const c=a[i-1]===b[j-1]?0:1;
      m[i][j]=Math.min(m[i-1][j]+1,m[i][j-1]+1,m[i-1][j-1]+c);
    }
  }
  return m[a.length][b.length];
}

function hayFor(r){
  const extra = TEXTS && TEXTS[r.n] ? TEXTS[r.n] : (TEXTS && TEXTS[String(r.n)] ? TEXTS[String(r.n)] : '');
  return fold([r.n, r.title, r.summary, r.dateLabel, r.citation, r.statusNote, (r.tags||[]).join(' '), extra].join(' '));
}

function highlight(htmlSafeText, terms){
  // htmlSafeText is already escaped
  if (!terms || !terms.length) return htmlSafeText;
  const rx = new RegExp('('+terms.map((t)=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).filter((t)=>t.length>1).join('|')+')','ig');
  if (rx.source === '()') return htmlSafeText;
  return htmlSafeText.replace(rx, '<mark>$1</mark>');
}

function loadTexts(){
  if (TEXTS || textsLoading) return textsLoading || Promise.resolve(TEXTS);
  textsLoading = new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = '/jfk-eo-library/data/eo-texts.js?v=e290f1b6d7';
    s.onload = () => { TEXTS = window.TRD_EO_TEXTS || {}; resolve(TEXTS); };
    s.onerror = () => { TEXTS = {}; resolve(TEXTS); };
    document.head.appendChild(s);
  });
  return textsLoading;
}

function applyFilters(rows){
  return rows.filter((r) => {
    if (state.term && String(r.term) !== state.term) return false;
    if (state.year && String(r.year) !== state.year) return false;
    if (state.status && r.status !== state.status) return false;
    if (state.tag && !(r.tags||[]).includes(state.tag)) return false;
    if (state.hasQ && !(r.q && r.q.length)) return false;
    if (state.from && r.date < state.from) return false;
    if (state.to && r.date > state.to) return false;
    if (state.num) {
      const n = state.num.replace(/\D/g,'');
      if (n && !String(r.n).includes(n) && String(r.n)!==n) return false;
    }
    return true;
  });
}

function search(raw){
  const typed = String(raw||'').trim();
  let pool = applyFilters(EOS);
  const info = { rows: pool, label:'', note:'', hl:[], kind:'all' };
  if (!typed) {
    info.label = pool.length===EOS.length ? (fmtNum(pool.length)+' executive orders') : (fmtNum(pool.length)+' orders in the current filters');
    return info;
  }
  // EO number only, also written "EO 13848", "E.O. 13848", "Executive Order 13848", "13,848", "No. 13848"
  const numTyped = typed
    .replace(/^(?:e\.?\s*o\.?|exec(?:utive)?\.?\s+order|order|no\.?)\s*#?\s*/i, '')
    .replace(/^(\d{1,2}),(\d{3})$/, '$1$2')
    .trim();
  if (/^#?\d{4,5}$/.test(numTyped)) {
    const n = +numTyped.replace('#','');
    const hit = pool.filter((r)=>r.n===n);
    if (hit.length){ info.rows=hit; info.kind='number'; info.label='Executive Order '+fmtNum(n); info.hl=[String(n)]; return info; }
  }
  const words = (looksQ(typed) ? cleanQuestion(typed) : toks(typed)).filter(Boolean);
  if (!words.length){ info.label='No searchable terms in that question.'; info.rows=[]; return info; }
  info.hl = words.slice();
  const phrase = fold(typed).replace(/\?+/g,'').trim();
  if (phrase.length>=6 && phrase.indexOf(' ')>=0){
    const ph = pool.filter((r)=>hayFor(r).indexOf(phrase)>=0);
    if (ph.length){
      info.rows = rank(ph, words);
      info.kind = 'phrase';
      info.label = fmtNum(ph.length)+' order'+(ph.length===1?'':'s')+' containing “'+typed.replace(/\?+$/,'')+'”';
      return info;
    }
  }
  const groups = words.map(alts);
  function andMatch(r){
    const h = hayFor(r);
    const ht = toks(h);
    return groups.every((g) => g.some((w) => {
      if (h.indexOf(w)>=0) return true;
      if (w.length>=5) return ht.some((t)=>t.length>=5 && dist(t,w)===1);
      return false;
    }));
  }
  let and = pool.filter(andMatch);
  if (and.length){
    info.rows = rank(and, words);
    info.kind = 'and';
    info.label = fmtNum(and.length)+' order'+(and.length===1?'':'s')+' matching “'+typed+'”';
    return info;
  }
  // OR fallback
  function orScore(r){
    const h = hayFor(r);
    let n=0; groups.forEach((g)=>{ if(g.some((w)=>h.indexOf(w)>=0)) n++; });
    return n;
  }
  const or = pool.map((r)=>({r,s:orScore(r)})).filter((x)=>x.s>0).sort((a,b)=>b.s-a.s || b.r.date.localeCompare(a.r.date) || b.r.n-a.r.n).map((x)=>x.r);
  info.rows = or;
  info.kind = 'or';
  info.note = 'No order uses every term, so these are ranked by how many terms they match.';
  info.label = or.length ? (fmtNum(or.length)+' order'+(or.length===1?'':'s')+' matching any of those terms') : ('No executive order uses “'+typed+'”.');
  return info;
}

function looksQ(q){ return /\?\s*$/.test(q) || QSTART.test(q); }
function rank(rows, words){
  return rows.slice().sort((a,b)=>{
    const sa = score(a,words), sb=score(b,words);
    return sb-sa || b.date.localeCompare(a.date) || b.n-a.n;
  });
}
function score(r, words){
  const title = fold(r.title+' '+r.n);
  let s=0;
  words.forEach((w)=>{
    if (String(r.n).includes(w)) s+=50;
    if (title.indexOf(w)>=0) s+=12;
    if (fold(r.summary).indexOf(w)>=0) s+=4;
  });
  if (r.q && r.q.length) s+=2;
  return s;
}

function setStats(){
  const m = META;
  const el = $('eolStats'); if(!el) return;
  el.querySelector('[data-stat="count"]').textContent = fmtNum(m.count || EOS.length);
  ['1961','1962','1963'].forEach((y)=>{ const d = el.querySelector('[data-stat="y'+y+'"]'); if (d) d.textContent = fmtNum(EOS.filter(r=>String(r.year)===y).length); });
  const qn = EOS.filter(r=>r.q&&r.q.length).length;
  const qc = $('eolHasQWrap'); if (qc) qc.hidden = !qn;
}

function chipYears(){
  const years = [...new Set(EOS.map((r)=>r.year))].sort((a,b)=>b-a);
  const host = $('eolYears');
  host.innerHTML = '<button type="button" class="is-on" data-val="">All</button>' + years.map((y)=>'<button type="button" data-val="'+y+'">'+y+'</button>').join('');
  const tags = {};
  EOS.forEach((r)=>(r.tags||[]).forEach((t)=>{ tags[t]=(tags[t]||0)+1; }));
  const order = Object.keys(tags).sort((a,b)=>tags[b]-tags[a]);
  $('eolTags').innerHTML = '<button type="button" class="is-on" data-val="">All</button>' + order.map((t)=>'<button type="button" data-val="'+esc(t)+'">'+esc(TAG_LABEL[t]||t)+'</button>').join('');
}

function binderCard(r, hl){
  const badges = [];
  if (r.q && r.q.length) badges.push('<span class="binder-badge q">Q</span>');
  if (r.signingVideo && r.signingVideo.url) badges.push('<span class="binder-badge signing">Signing</span>');
  if (r.status==='revoked') badges.push('<span class="binder-badge">Revoked</span>');
  else if (r.status==='amended') badges.push('<span class="binder-badge">Amended</span>');
  else if (r.status==='superseded') badges.push('<span class="binder-badge">Superseded</span>');
  return '<button type="button" class="binder" id="eo-'+r.n+'" data-eo="'+r.n+'" aria-label="Open Executive Order '+r.n+', '+esc(r.title)+'">'+
    '<span class="binder-cover">'+
      '<span class="binder-badges">'+badges.join('')+'</span>'+
      '<img class="binder-seal" src="/eo-library/img/presidential-seal.svg" width="58" height="58" alt="">'+
      '<span class="binder-k">Executive Order</span>'+
      '<span class="binder-num">'+highlight(esc(String(r.n)), hl)+'</span>'+
      '<span class="binder-title">'+highlight(esc(r.title), hl)+'</span>'+
      '<span class="binder-date">'+esc(r.dateLabel)+'</span>'+
      '<span class="binder-sign binder-typed">John F. Kennedy</span>'+
    '</span></button>';
}

function render(){
  const info = search(state.q);
  const rows = info.rows;
  const count = $('eolCount');
  count.innerHTML = esc(info.label) + (info.note ? ' <span>'+esc(info.note)+'</span>' : '');
  const host = $('eolShelves');
  const empty = $('eolEmpty');
  if (!rows.length){
    host.innerHTML='';
    empty.hidden=false;
    return;
  }
  empty.hidden=true;
  // group by term+year, newest first (rows already date-sorted from EOS except search ranks)
  const groups = [];
  const map = new Map();
  rows.forEach((r)=>{
    const key = String(r.year);
    if (!map.has(key)){
      const g = { term:r.term, year:r.year, rows:[] };
      map.set(key,g); groups.push(g);
    }
    map.get(key).rows.push(r);
  });
  groups.sort((a,b)=> b.year-a.year || b.term-a.term);
  host.innerHTML = groups.map((g)=>{
    const label = String(g.year);
    return '<section class="eol-shelf" data-year="'+g.year+'">'+
      '<div class="eol-year"><h2>'+label+'</h2><p>'+g.rows.length+' order'+(g.rows.length===1?'':'s')+'</p><span class="eol-year-rule"></span></div>'+
      '<div class="eol-grid">'+g.rows.map((r)=>binderCard(r, info.hl)).join('')+'</div></section>';
  }).join('');
}

function syncUrl(){
  const u = new URL(location.href);
  const p = u.searchParams;
  if (state.q) p.set('q', state.q); else p.delete('q');
  ['term','year','status','tag','from','to'].forEach((k)=>{
    if (state[k]) p.set(k, state[k]); else p.delete(k);
  });
  if (state.hasQ) p.set('qconn','1'); else p.delete('qconn');
  if (state.num) p.set('n', state.num); else p.delete('n');
  const hash = openN ? ('eo-'+openN) : (u.hash||'').replace(/^#/,'');
  history.replaceState(null,'', u.pathname + (p.toString()?('?'+p.toString()):'') + (hash?('#'+hash):''));
}

function readUrl(){
  const u = new URL(location.href);
  const p = u.searchParams;
  state.q = p.get('q')||'';
  state.term = p.get('term')||'';
  state.year = p.get('year')||'';
  state.status = p.get('status')||'';
  state.tag = p.get('tag')||'';
  state.from = p.get('from')||'';
  state.to = p.get('to')||'';
  state.num = p.get('n')||'';
  state.hasQ = p.get('qconn')==='1';
  $('eolQ').value = state.q;
  $('eolFrom').value = state.from;
  $('eolTo').value = state.to;
  $('eolNum').value = state.num;
  $('eolHasQ').checked = state.hasQ;
  $('eolClear').hidden = !state.q;
  document.querySelectorAll('[data-filter]').forEach((group)=>{
    const key = group.getAttribute('data-filter');
    group.querySelectorAll('button').forEach((b)=>{
      b.classList.toggle('is-on', (b.getAttribute('data-val')||'') === String(state[key]||''));
    });
  });
}

function wireFilters(){
  document.querySelectorAll('[data-filter]').forEach((group)=>{
    group.addEventListener('click', (e)=>{
      const b = e.target.closest('button'); if(!b) return;
      const key = group.getAttribute('data-filter');
      state[key] = b.getAttribute('data-val')||'';
      group.querySelectorAll('button').forEach((x)=>x.classList.toggle('is-on', x===b));
      render(); syncUrl();
    });
  });
  ['eolFrom','eolTo','eolNum'].forEach((id)=>{
    $(id).addEventListener('input', ()=>{
      state.from = $('eolFrom').value;
      state.to = $('eolTo').value;
      state.num = $('eolNum').value.trim();
      render(); syncUrl();
    });
  });
  $('eolHasQ').addEventListener('change', ()=>{ state.hasQ=$('eolHasQ').checked; render(); syncUrl(); });
  const q = $('eolQ');
  q.addEventListener('input', ()=>{
    state.q = q.value;
    $('eolClear').hidden = !q.value;
    if (q.value.length>=2) loadTexts().then(render);
    else render();
    syncUrl();
  });
  q.addEventListener('keydown', (e)=>{ if(e.key==='Enter'){ e.preventDefault(); loadTexts().then(render);} });
  $('eolClear').addEventListener('click', ()=>{ q.value=''; state.q=''; $('eolClear').hidden=true; render(); syncUrl(); q.focus(); });
  $('eolShelves').addEventListener('click', (e)=>{
    const b = e.target.closest('[data-eo]'); if(!b) return;
    openBinder(+b.getAttribute('data-eo'));
  });
}

async function openBinder(n){
  const r = BYN.get(n); if(!r) return;
  openN = n;
  const stage = $('eolStage');
  stage.hidden = false;
  document.body.style.overflow='hidden';
  $('folioNum').textContent = 'Executive Order '+r.n;
  $('folioTitle').textContent = r.title;
  $('folioKicker').textContent = 'Signed by President John F. Kennedy · '+r.year;
  $('folioDate').textContent = r.dateLabel;
  $('folioCite').textContent = [r.citation, r.publishedLabel?('published '+r.publishedLabel):''].filter(Boolean).join(' · ');
  $('folioStatus').textContent = (r.status==='revoked'?'Revoked. ':r.status==='amended'?'Amended. ':r.status==='superseded'?'Superseded. ':'No revocation listed in the National Archives table. ')+(r.statusNote||'');
  $('folioSum').innerHTML = highlight(esc(r.summary), toks(state.q));
  const links = [];
  if (r.frIssueUrl) links.push('<a href="'+esc(r.frIssueUrl)+'" target="_blank" rel="noopener">Federal Register issue (govinfo.gov)</a>');
  if (r.appUrl) links.push('<a href="'+esc(r.appUrl)+'" target="_blank" rel="noopener">American Presidency Project text</a>');
  if (r.naraUrl) links.push('<a href="'+esc(r.naraUrl)+'" target="_blank" rel="noopener">National Archives disposition table</a>');
  links.push('<a href="/jfk-eo-library/'+r.n+'/">This order\'s own page</a>');
  $('folioLinks').innerHTML = links.join('');
  const shareHost = $('folioShare');
  if (shareHost){
    shareHost.innerHTML = '';
    if (window.trdShare){
      const img = 'https://therubberduck.net/jfk-eo-library/og/'+r.n+'.jpg';
      const loc = '/jfk-eo-library/og/'+r.n+'.jpg';
      shareHost.appendChild(window.trdShare.build({ kind:'jfk-eo', id:String(r.n), page:'https://therubberduck.net/jfk-eo-library/'+r.n+'/',
        text:'Executive Order '+r.n+' (President John F. Kennedy, '+r.dateLabel+'): '+r.title, thumb:loc, file:loc, fileName:'jfk-executive-order-'+r.n+'.jpg',
        compact:true, groupLabel:'Share Executive Order '+r.n }));
    }
  }
  const watchWrap = $('folioWatchWrap');
  const watch = $('folioWatch');
  if (watchWrap && watch){
    const sv = r.signingVideo;
    if (sv && sv.url){
      watch.href = sv.url;
      watch.setAttribute('aria-label', 'Watch the live signing of Executive Order '+r.n+' (opens in a new tab)');
      watchWrap.hidden = false;
    } else {
      watch.removeAttribute('href');
      watchWrap.hidden = true;
    }
  }
  const qhost = $('folioQList');
  if (r.q && r.q.length){
    $('folioQ').hidden = false;
    qhost.innerHTML = r.q.map((q)=>
      '<article class="q-card">'+
        '<a href="/drops/'+q.n+'/">Q drop '+q.n+'</a>'+
        (q.why ? '<p class="q-why">'+esc(q.why)+'</p>' : '')+
        '<blockquote>'+esc(q.quote)+'</blockquote>'+
      '</article>'
    ).join('');
  } else {
    $('folioQ').hidden = true;
    qhost.innerHTML = '';
  }
  syncUrl();
  await showDocument(r);
  history.replaceState(null,'', location.pathname+location.search+'#eo-'+n);
}

function closeBinder(){
  openN = null;
  $('eolStage').hidden = true;
  document.body.style.overflow='';
  const u = new URL(location.href); u.hash='';
  history.replaceState(null,'', u.pathname+u.search);
}

const DOW = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MON = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function longDate(iso){
  if (!iso) return '';
  const p = iso.split('-').map(Number); const d = new Date(Date.UTC(p[0],p[1]-1,p[2]));
  return DOW[d.getUTCDay()]+', '+MON[p[1]-1]+' '+p[2]+', '+p[0];
}
function frPage(r, raw, terms){
  const paras = String(raw||'').split(/\n\s*\n/).map((s)=>s.trim()).filter(Boolean);
  if (paras.length && fold(paras[0])===fold(r.title)) paras.shift();
  const hl = (s)=>highlight(esc(s), terms);
  let sign = -1;
  paras.forEach((p,i)=>{ if (/^(JOHN F\. KENNEDY|JOHN KENNEDY|THE WHITE HOUSE,)/.test(p)) sign = i; });
  const body = paras.map((p,i)=>{
    if (i===sign){
      const lines = p.split('\n').map((s)=>s.trim()).filter(Boolean);
      let first = /KENNEDY/.test(lines[0]) ? '<p class="fr-pres">'+hl(lines.shift())+'</p>' : '';
      return '<div class="fr-sign">'+first+lines.map((l)=>'<p>'+hl(l)+'</p>').join('')+'</div>';
    }
    const flush = /^(\(|By virtue|By the authority|NOW, THEREFORE|WHEREAS|Whereas)/.test(p) ? '' : '';
    return '<p'+flush+'>'+hl(p).replace(/\n/g,'<br>')+'</p>';
  }).join('');
  return '<div class="fr-page">'+
    '<div class="fr-run"><span>'+esc(longDate(r.published))+'</span><b>FEDERAL REGISTER</b><span>'+esc(r.citation)+'</span></div>'+
    '<p class="fr-t3">Title 3&mdash;The President</p>'+
    '<p class="fr-eo">Executive Order '+esc(r.n)+'</p>'+
    '<p class="fr-name">'+hl(r.title)+'</p>'+
    '<div class="fr-body">'+body+'</div>'+
    '<p class="fr-foot">Text of Executive Order '+esc(r.n)+' as printed in the Federal Register ('+esc(r.citation)+(r.publishedLabel?', '+esc(r.publishedLabel):'')+'), signed '+esc(r.dateLabel)+'. Transcription: The American Presidency Project. Quote the official Federal Register issue when it matters.</p>'+
    (r.appNote ? '<p class="fr-note"><b>Transcriber&rsquo;s note (American Presidency Project, not part of the order):</b> '+esc(r.appNote)+'</p>' : '')+
  '</div>';
}
function seqIndex(n){ return EOS.findIndex((x)=>x.n===n); }
function stepOrder(dir){
  if (openN==null) return;
  const list = EOS.slice().sort((a,b)=>a.n-b.n);
  const i = list.findIndex((x)=>x.n===openN);
  const nx = list[i+dir]; if (nx) openBinder(nx.n);
}
async function showDocument(r){
  const msg = $('folioPdfMsg');
  const textEl = $('folioText');
  const canvas = $('folioCanvas');
  canvas.hidden = true;
  textEl.hidden = false;
  textEl.innerHTML = '<p class="fr-foot">Opening the order&hellip;</p>';
  msg.textContent = '';
  await loadTexts();
  const raw = (TEXTS && (TEXTS[r.n] || TEXTS[String(r.n)])) || '';
  const terms = (state.q && state.q.trim()) ? ((looksQ(state.q) ? cleanQuestion(state.q) : toks(state.q)).filter((w)=>!/^\d+$/.test(w) || w===String(r.n))) : [];
  if (raw){
    textEl.innerHTML = frPage(r, raw, terms);
    msg.innerHTML = r.frIssueUrl ? 'Set like a page of the '+esc(r.year)+' Federal Register. <a href="'+esc(r.frIssueUrl)+'" target="_blank" rel="noopener">Open the original printed issue on govinfo.gov</a> (a large scan of the full day&rsquo;s issue).' : 'Set like a page of the '+esc(r.year)+' Federal Register.';
  } else {
    textEl.innerHTML = frPage(r, r.summary, terms);
    msg.textContent = 'The full text of this order is not on file yet. The title, date and citation are from the National Archives.';
  }
  const pdf = $('folioPdf'); if (pdf) pdf.scrollTop = 0;
  const list = EOS.slice().sort((a,b)=>a.n-b.n);
  const i = list.findIndex((x)=>x.n===r.n);
  $('folioPage').textContent = 'Order '+(i+1)+' of '+list.length;
  $('folioPrev').disabled = i<=0;
  $('folioNext').disabled = i>=list.length-1;
}

function wireBinder(){
  $('eolStage').addEventListener('click', (e)=>{ if (e.target.hasAttribute('data-close')) closeBinder(); });
  document.addEventListener('keydown', (e)=>{
    if ($('eolStage').hidden) return;
    if (e.key==='Escape') closeBinder();
    if (e.key==='ArrowRight') stepOrder(1);
    if (e.key==='ArrowLeft') stepOrder(-1);
  });
  $('folioPrev').addEventListener('click', ()=>stepOrder(-1));
  $('folioNext').addEventListener('click', ()=>stepOrder(1));
}

function wireShare(){
  const btn = $('eolShareBtn'); if(!btn) return;
  btn.addEventListener('click', async ()=>{
    const url = 'https://therubberduck.net/jfk-eo-library/';
    const title = 'The Executive Order Library — President John F. Kennedy';
    try{
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); $('eolShareMsg').hidden=false; $('eolShareMsg').textContent='Link copied.'; }
    }catch(e){
      try{ await navigator.clipboard.writeText(url); $('eolShareMsg').hidden=false; $('eolShareMsg').textContent='Link copied.'; }catch(e2){}
    }
  });
}

function bootTicker(){
  const wrap = $('eolSearchWrap');
  const input = $('eolQ');
  if (window.TRDSearchTicker && window.TRDSearchTicker.mount){
    window.TRDSearchTicker.mount({
      input, wrap,
      first: YELLOW_PROMPTS[0],
      prompts: YELLOW_PROMPTS,
      label: 'Search the Executive Orders'
    });
  }
}

function fromHash(){
  const h = (location.hash||'').replace(/^#/,'');
  const m = /^eo-(\d+)$/.exec(h);
  if (m){
    const n=+m[1];
    const el = document.getElementById('eo-'+n);
    if (el) el.scrollIntoView({block:'center'});
    openBinder(n);
  }
}

function quietSiteSearch(){
  var tn = document.getElementById('tn-q');
  var res = document.getElementById('tn-res');
  if (tn){ tn.value=''; tn.blur(); }
  if (res){ res.hidden = true; res.setAttribute('hidden',''); }
  var nav = document.getElementById('trd-nav');
  if (nav) nav.classList.remove('search-open');
  var form = document.getElementById('tn-form');
  if (form) form.classList.remove('open');
}
setStats();
chipYears();
readUrl();
quietSiteSearch();
wireFilters();
wireBinder();
wireShare();
bootTicker();
render();
if (state.q) loadTexts().then(render);
fromHash();
window.addEventListener('hashchange', fromHash);
[0,100,300,800,1600].forEach(function(ms){ setTimeout(quietSiteSearch, ms); });

// Warm the full-text index after the shelves paint.
if ('requestIdleCallback' in window) requestIdleCallback(()=>loadTexts());
else setTimeout(()=>loadTexts(), 1800);
