// Private TRD Intelligence Dashboard UI (zero external dependencies, strict CSP)

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderLoginHtml(errorMsg = '', lockedMinutes = 0) {
  const errBlock = errorMsg
    ? `<div class="err">${escHtml(errorMsg)}</div>`
    : '';
  const disabled = lockedMinutes > 0 ? 'disabled' : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>TRD Intelligence</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0d16;color:#f2ead8;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:20px}
.card{width:100%;max-width:380px;background:#121726;border:1px solid #2b334d;border-radius:14px;padding:28px;box-shadow:0 20px 50px rgba(0,0,0,.5)}
.badge{display:inline-block;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#e3a82b;border:1px solid rgba(227,168,43,.35);padding:3px 8px;border-radius:999px;margin-bottom:12px}
h1{margin:0 0 6px;font-size:22px;color:#fff}
p{margin:0 0 20px;font-size:13px;color:#9aa4bf}
label{display:block;font-size:12px;color:#c7d0e6;margin-bottom:6px;letter-spacing:.04em}
input{width:100%;padding:11px 12px;border-radius:8px;border:1px solid #303a58;background:#0b0f1b;color:#fff;font-size:15px;margin-bottom:16px}
input:focus{outline:none;border-color:#e3a82b}
button{width:100%;padding:11px 14px;border:0;border-radius:8px;background:#e3a82b;color:#0a0d16;font-weight:700;font-size:14px;cursor:pointer}
button:hover{background:#f0bc47}
button:disabled{opacity:.5;cursor:not-allowed}
.err{background:rgba(239,68,68,.14);border:1px solid rgba(239,68,68,.45);color:#fca5a5;padding:10px 12px;border-radius:8px;font-size:13px;margin-bottom:16px}
.foot{margin-top:16px;font-size:11px;color:#6f7a97;text-align:center}
</style>
</head>
<body>
<form class="card" method="POST" action="/intel/login" autocomplete="off">
  <div class="badge">TRD Intelligence</div>
  <h1>Private Console</h1>
  <p>therubberduck.net &middot; First-party analytics &amp; forensics</p>
  ${errBlock}
  <label for="u">Username</label>
  <input id="u" name="username" type="text" value="duck" autocomplete="username" required ${disabled}>
  <label for="p">Password</label>
  <input id="p" name="password" type="password" autocomplete="current-password" autofocus required ${disabled}>
  <button type="submit" ${disabled}>Sign In</button>
  <div class="foot">Protected &middot; Salted hashes only &middot; Zero visitor cookies</div>
</form>
</body>
</html>`;
}

export function renderDashboardHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>TRD Intelligence &middot; therubberduck.net</title>
<style>
:root{
  --bg:#0a0d16;--panel:#121726;--panel2:#171e31;--border:#262f49;
  --text:#f2ead8;--muted:#94a0bd;--gold:#e3a82b;--gold2:#ffd77a;
  --green:#34d399;--red:#f87171;--blue:#60a5fa;--purple:#c084fc;--amber:#fbbf24;
}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:14px;line-height:1.45}
.top{position:sticky;top:0;z-index:20;background:rgba(10,13,22,.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--border);padding:12px 18px;display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between}
.brand{display:flex;align-items:center;gap:10px}
.brand h1{margin:0;font-size:17px;color:#fff;letter-spacing:.02em}
.pill{font-size:11px;padding:2px 8px;border-radius:999px;background:rgba(227,168,43,.15);border:1px solid rgba(227,168,43,.4);color:var(--gold2);text-transform:uppercase;letter-spacing:.1em}
.controls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.ranges{display:flex;background:var(--panel);border:1px solid var(--border);border-radius:8px;overflow:hidden}
.ranges button{background:transparent;border:0;color:var(--muted);padding:6px 11px;font-size:12px;font-weight:600;cursor:pointer}
.ranges button.active{background:var(--gold);color:#0a0d16}
.btn{background:var(--panel);border:1px solid var(--border);color:var(--text);padding:6px 12px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer}
.btn:hover{border-color:var(--gold)}
.btn-danger:hover{border-color:var(--red);color:#fca5a5}
.tabs{display:flex;gap:6px;padding:12px 18px 0;border-bottom:1px solid var(--border);overflow-x:auto}
.tab{background:transparent;border:0;border-bottom:2px solid transparent;color:var(--muted);padding:10px 14px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
.tab.active{color:var(--gold2);border-bottom-color:var(--gold)}
.wrap{max-width:1380px;margin:0 auto;padding:18px}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:18px}
.kpi{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:14px 16px}
.kpi .lbl{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);margin-bottom:6px}
.kpi .val{font-size:26px;font-weight:700;color:#fff}
.kpi .sub{font-size:12px;color:var(--muted);margin-top:4px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(380px,1fr));gap:14px;margin-bottom:16px}
.card{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:16px;overflow:hidden}
.card h2{margin:0 0 12px;font-size:14px;color:var(--gold2);display:flex;align-items:center;justify-content:space-between;gap:8px}
.card h2 small{font-size:11px;color:var(--muted);font-weight:500}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);padding:7px 8px;border-bottom:1px solid var(--border)}
td{padding:8px;border-bottom:1px solid rgba(38,47,73,.55);vertical-align:top;word-break:break-word}
tr:last-child td{border-bottom:0}
tr.clickable{cursor:pointer}
tr.clickable:hover td{background:rgba(227,168,43,.07)}
.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
.bar-wrap{height:7px;background:#1e263d;border-radius:999px;overflow:hidden;min-width:60px;margin-top:4px}
.bar{height:100%;background:linear-gradient(90deg,var(--gold),var(--gold2));border-radius:999px}
.tag{display:inline-block;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:600;white-space:nowrap}
.t-gov{background:rgba(248,113,113,.16);color:#fca5a5;border:1px solid rgba(248,113,113,.35)}
.t-mil{background:rgba(239,68,68,.24);color:#fecaca;border:1px solid rgba(239,68,68,.5)}
.t-edu{background:rgba(96,165,250,.16);color:#93c5fd;border:1px solid rgba(96,165,250,.35)}
.t-corp{background:rgba(192,132,252,.16);color:#d8b4fe;border:1px solid rgba(192,132,252,.35)}
.t-vpn_dc{background:rgba(251,191,36,.16);color:#fde68a;border:1px solid rgba(251,191,36,.35)}
.t-isp,.t-unknown{background:rgba(148,160,189,.12);color:#cbd5e1;border:1px solid rgba(148,160,189,.25)}
.t-ok{background:rgba(52,211,153,.16);color:#6ee7b7;border:1px solid rgba(52,211,153,.35)}
.t-warn{background:rgba(251,191,36,.16);color:#fde68a;border:1px solid rgba(251,191,36,.35)}
.empty{padding:22px;text-align:center;color:var(--muted);font-size:13px}
.chart-bars{display:flex;align-items:flex-end;gap:4px;height:130px;padding:10px 4px 0;border-bottom:1px solid var(--border)}
.chart-col{flex:1;min-width:8px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%}
.chart-fill{width:100%;background:linear-gradient(180deg,var(--gold2),var(--gold));border-radius:3px 3px 0 0;min-height:2px}
.chart-lbl{font-size:10px;color:var(--muted);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:44px}
.modal-bg{position:fixed;inset:0;background:rgba(4,6,12,.76);display:none;align-items:center;justify-content:center;padding:18px;z-index:50}
.modal-bg.open{display:flex}
.modal{background:var(--panel);border:1px solid var(--border);border-radius:14px;width:100%;max-width:860px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden}
.modal-hd{padding:14px 18px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:12px}
.modal-hd h3{margin:0;font-size:15px;color:#fff}
.modal-bd{padding:16px 18px;overflow-y:auto}
.tl-item{display:grid;grid-template-columns:86px 125px 1fr;gap:10px;padding:9px 0;border-bottom:1px solid rgba(38,47,73,.55);font-size:13px}
.tl-item:last-child{border-bottom:0}
.tl-time{color:var(--muted);font-family:ui-monospace,monospace;font-size:11px}
.tl-type{color:var(--gold2);font-weight:600;font-size:12px}
.tl-meta{color:var(--muted);font-size:12px;margin-top:2px}
.status-bar{padding:10px 14px;border-radius:10px;background:var(--panel2);border:1px solid var(--border);margin-bottom:14px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
@media(max-width:680px){
  .grid2{grid-template-columns:1fr}
  .tl-item{grid-template-columns:1fr}
}
</style>
</head>
<body>
<header class="top">
  <div class="brand">
    <h1>TRD Intelligence</h1>
    <span class="pill">therubberduck.net</span>
  </div>
  <div class="controls">
    <div class="ranges" id="ranges">
      <button data-r="24h" class="active">24h</button>
      <button data-r="7d">7d</button>
      <button data-r="30d">30d</button>
      <button data-r="90d">90d</button>
    </div>
    <button class="btn" id="refreshBtn">Refresh</button>
    <form method="POST" action="/intel/logout" style="margin:0"><button class="btn btn-danger" type="submit">Log Out</button></form>
  </div>
</header>

<nav class="tabs" id="tabs">
  <button class="tab active" data-t="overview">Overview &amp; Visitors</button>
  <button class="tab" data-t="research">Research Intelligence</button>
  <button class="tab" data-t="search-intent">Search Intent</button>
  <button class="tab" data-t="media">Media Intelligence</button>
  <button class="tab" data-t="forensics">Traffic Forensics</button>
  <button class="tab" data-t="network">Network Intelligence</button>
</nav>

<main class="wrap" id="app"><div class="empty">Loading intelligence data&hellip;</div></main>

<div class="modal-bg" id="modalBg">
  <div class="modal">
    <div class="modal-hd">
      <h3 id="modalTitle">Session Timeline</h3>
      <button class="btn" id="modalClose">Close</button>
    </div>
    <div class="modal-bd" id="modalBody"></div>
  </div>
</div>

<script>
(function(){
  var state = { range: '24h', tab: 'overview', netFilter: null };
  var app = document.getElementById('app');
  var modalBg = document.getElementById('modalBg');
  var modalTitle = document.getElementById('modalTitle');
  var modalBody = document.getElementById('modalBody');

  function esc(s){
    return String(s==null?'':s)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  function num(n){ return Number(n||0).toLocaleString(); }
  function fmtDur(sec){
    sec = Math.max(0, Math.round(Number(sec||0)));
    if(sec < 60) return sec + 's';
    var m = Math.floor(sec/60), s = sec%60;
    if(m < 60) return m + 'm ' + s + 's';
    return Math.floor(m/60) + 'h ' + (m%60) + 'm';
  }
  function fmtTime(ms){
    try { return new Date(ms).toLocaleString([], { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', second:'2-digit' }); }
    catch(e){ return String(ms); }
  }
  function netTag(cat){
    var c = String(cat||'unknown');
    var labels = { gov:'Gov', mil:'Military', edu:'University', corp:'Corporate', vpn_dc:'VPN / Cloud', isp:'ISP', unknown:'Unknown' };
    return '<span class="tag t-'+esc(c)+'">'+esc(labels[c]||c)+'</span>';
  }
  function api(path){
    return fetch(path, { credentials:'same-origin' }).then(function(r){
      if(r.status === 401){ location.reload(); throw new Error('Unauthorized'); }
      return r.json();
    });
  }
  function tableCard(title, sub, cols, rows, emptyMsg, onRowAttr){
    var h = '<div class="card"><h2>'+esc(title)+(sub?'<small>'+esc(sub)+'</small>':'')+'</h2>';
    if(!rows || !rows.length){
      return h + '<div class="empty">'+esc(emptyMsg||'No data in this window yet.')+'</div></div>';
    }
    h += '<table><thead><tr>';
    cols.forEach(function(c){ h += '<th'+(c.num?' class="num"':'')+'>'+esc(c.label)+'</th>'; });
    h += '</tr></thead><tbody>';
    rows.forEach(function(r){
      var attr = onRowAttr ? onRowAttr(r) : '';
      h += '<tr'+attr+'>';
      cols.forEach(function(c){
        var v = c.render ? c.render(r) : esc(r[c.key]);
        h += '<td'+(c.num?' class="num"':'')+'>'+v+'</td>';
      });
      h += '</tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  function openSession(sid){
    modalTitle.textContent = 'Session Timeline';
    modalBody.innerHTML = '<div class="empty">Loading session&hellip;</div>';
    modalBg.classList.add('open');
    api('/intel/api/session?id=' + encodeURIComponent(sid)).then(function(d){
      if(!d || !d.session){ modalBody.innerHTML = '<div class="empty">Session not found.</div>'; return; }
      var s = d.session;
      var loc = [s.city, s.region, s.country].filter(Boolean).join(', ') || 'Unknown location';
      modalTitle.textContent = loc + ' · ' + (s.device_type||'device') + ' / ' + (s.browser||'browser');
      var html = '<div class="status-bar">' +
        '<div><strong>Registered Network (ASN):</strong> ' + netTag(s.net_category) + ' ' +
        esc(s.as_org||'Unknown') + (s.asn ? ' <span class="mono">(AS'+esc(s.asn)+')</span>' : '') + '</div>' +
        '<div><strong>Started:</strong> ' + esc(fmtTime(s.started_at)) + ' &middot; <strong>Duration:</strong> ' + fmtDur(s.duration_sec) +
        ' &middot; <strong>Max Scroll:</strong> ' + Number(s.max_scroll_pct||0) + '%</div>' +
        '</div>';
      if(s.referrer) html += '<div style="margin-bottom:12px;font-size:12px;color:var(--muted)"><strong>Referrer:</strong> '+esc(s.referrer)+'</div>';
      var evs = d.events || [];
      if(!evs.length){ html += '<div class="empty">No events logged in this session.</div>'; }
      else {
        evs.forEach(function(e){
          var detail = [];
          if(e.path) detail.push('<span class="mono">'+esc(e.path)+'</span>');
          if(e.room) detail.push('Room: '+esc(e.room));
          if(e.query) detail.push('Query: <strong>"'+esc(e.query)+'"</strong>'+(e.result_count!=null?' ('+esc(e.result_count)+' results)':''));
          if(e.target) detail.push('Target: '+esc(e.target));
          var metaStr = '';
          if(e.meta_json){
            try {
              var m = JSON.parse(e.meta_json);
              var parts = [];
              Object.keys(m).forEach(function(k){ if(m[k]!=null && m[k]!=='') parts.push(k+': '+m[k]); });
              if(parts.length) metaStr = '<div class="tl-meta">'+esc(parts.join(' · '))+'</div>';
            } catch(_){}
          }
          html += '<div class="tl-item">' +
            '<div class="tl-time">'+esc(new Date(e.ts).toLocaleTimeString())+'</div>' +
            '<div class="tl-type">'+esc(e.event_type)+'</div>' +
            '<div>'+detail.join(' &middot; ')+metaStr+'</div>' +
          '</div>';
        });
      }
      modalBody.innerHTML = html;
    }).catch(function(err){
      modalBody.innerHTML = '<div class="empty">Error: '+esc(err.message)+'</div>';
    });
  }

  function renderOverview(d){
    var k = d.kpis || {};
    var retPct = k.sessions ? Math.round((k.returning_sessions / k.sessions) * 100) : 0;
    var html = '<div class="kpis">' +
      '<div class="kpi"><div class="lbl">Unique Visitors</div><div class="val">'+num(k.visitors)+'</div><div class="sub">'+num(k.sessions)+' sessions</div></div>' +
      '<div class="kpi"><div class="lbl">Returning Rate</div><div class="val">'+retPct+'%</div><div class="sub">'+num(k.returning_sessions)+' returning sessions</div></div>' +
      '<div class="kpi"><div class="lbl">Pageviews</div><div class="val">'+num(k.pageviews)+'</div><div class="sub">'+num(k.events)+' total events</div></div>' +
      '<div class="kpi"><div class="lbl">Avg Session</div><div class="val">'+fmtDur(k.avg_duration)+'</div><div class="sub">Active time on site</div></div>' +
      '<div class="kpi"><div class="lbl">Avg Max Scroll</div><div class="val">'+Math.round(k.avg_scroll||0)+'%</div><div class="sub">Page depth</div></div>' +
      '</div>';

    html += '<div class="grid2">';
    html += tableCard('Top Locations', 'City / Region / Country', [
      { label:'Location', render:function(r){ return esc([r.city,r.region,r.country].filter(Boolean).join(', ')||'Unknown'); } },
      { label:'Sessions', key:'sessions', num:true, render:function(r){ return num(r.sessions); } }
    ], d.geo);
    html += tableCard('Top Referrers', 'External entry sources', [
      { label:'Source', render:function(r){ return esc(r.referrer_host || '(direct)'); } },
      { label:'Sessions', key:'sessions', num:true, render:function(r){ return num(r.sessions); } }
    ], d.referrers);
    html += '</div>';

    html += '<div class="grid2">';
    html += tableCard('Devices & Browsers', 'Human traffic', [
      { label:'Device / Browser', render:function(r){ return esc((r.device_type||'unknown')+' · '+(r.browser||'unknown')); } },
      { label:'Sessions', key:'sessions', num:true, render:function(r){ return num(r.sessions); } }
    ], d.devices);
    html += tableCard('Top Pages', 'By pageviews', [
      { label:'Path', render:function(r){ return '<span class="mono">'+esc(r.path)+'</span>'; } },
      { label:'Views', key:'views', num:true, render:function(r){ return num(r.views); } }
    ], d.top_pages);
    html += '</div>';

    html += tableCard('Recent Sessions', 'Click any row to open chronological Session Timeline', [
      { label:'Time', render:function(r){ return esc(fmtTime(r.last_seen_at)); } },
      { label:'Location', render:function(r){ return esc([r.city,r.region,r.country].filter(Boolean).join(', ')||'Unknown'); } },
      { label:'Registered Network (ASN)', render:function(r){ return netTag(r.net_category)+' '+esc(r.as_org||''); } },
      { label:'Landing', render:function(r){ return '<span class="mono">'+esc(r.landing_path||'/')+'</span>'; } },
      { label:'Device', render:function(r){ return esc((r.device_type||'')+' / '+(r.browser||'')); } },
      { label:'Pages', num:true, render:function(r){ return num(r.pageviews); } },
      { label:'Duration', num:true, render:function(r){ return fmtDur(r.duration_sec); } },
      { label:'Scroll', num:true, render:function(r){ return Number(r.max_scroll_pct||0)+'%'; } }
    ], d.recent_sessions, 'No visitor sessions recorded yet.', function(r){
      return ' class="clickable" data-sid="'+esc(r.session_id)+'"';
    });

    app.innerHTML = html;
    app.querySelectorAll('tr[data-sid]').forEach(function(tr){
      tr.addEventListener('click', function(){ openSession(tr.getAttribute('data-sid')); });
    });
  }

  function renderResearch(d){
    var html = '<div class="grid2">';
    html += tableCard('Zero-Result Searches', 'Content gaps people looked for', [
      { label:'Room', render:function(r){ return esc(r.room||'site'); } },
      { label:'Query', render:function(r){ return '<strong>'+esc(r.query)+'</strong>'; } },
      { label:'Count', num:true, render:function(r){ return num(r.cnt); } }
    ], d.zero_searches, 'No zero-result searches in this window.');
    html += tableCard('Top Ledger Searches', 'Q Drops archive queries', [
      { label:'Query', render:function(r){ return esc(r.query); } },
      { label:'Avg Hits', num:true, render:function(r){ return Math.round(r.avg_hits||0); } },
      { label:'Count', num:true, render:function(r){ return num(r.cnt); } }
    ], d.ledger_searches);
    html += '</div>';

    html += '<div class="grid2">';
    html += tableCard('Top Q Drops Opened', 'Most inspected drops', [
      { label:'Drop', render:function(r){ return '<span class="mono">'+esc(r.target)+'</span>'; } },
      { label:'Opens', num:true, render:function(r){ return num(r.cnt); } }
    ], d.top_drops);
    html += tableCard('Top Executive Orders & PDFs', 'Trump & JFK EO Libraries', [
      { label:'EO / Action', render:function(r){ return esc(r.target); } },
      { label:'Type', render:function(r){ return esc(r.event_type); } },
      { label:'Count', num:true, render:function(r){ return num(r.cnt); } }
    ], d.top_eos);
    html += '</div>';

    html += '<div class="grid2">';
    html += tableCard('Top SCI[F] Files & Downloads', 'Library opens & downloads', [
      { label:'Document', render:function(r){ return esc(r.target); } },
      { label:'Type', render:function(r){ return esc(r.event_type); } },
      { label:'Count', num:true, render:function(r){ return num(r.cnt); } }
    ], d.top_scif);
    html += tableCard('Top X Archive Searches', 'x/ archive queries', [
      { label:'Query', render:function(r){ return esc(r.query); } },
      { label:'Count', num:true, render:function(r){ return num(r.cnt); } }
    ], d.x_searches);
    html += '</div>';

    html += '<div class="grid2">';
    html += tableCard('Top Outbound Source Clicks', 'External links & evidence sources', [
      { label:'Destination', render:function(r){ return '<span class="mono">'+esc(r.target)+'</span>'; } },
      { label:'Clicks', num:true, render:function(r){ return num(r.cnt); } }
    ], d.outbound);
    html += tableCard('Scroll Depth Distribution', 'Sessions by max scroll %', [
      { label:'Bucket', render:function(r){ return esc(r.bucket); } },
      { label:'Sessions', num:true, render:function(r){ return num(r.cnt); } }
    ], d.scroll_dist);
    html += '</div>';

    app.innerHTML = html;
  }

  function renderMedia(d){
    var html = '';
    html += tableCard('Red Pill Album & Duck Pod Tracks', 'Plays, completions, skips, abandons & avg % listened', [
      { label:'Track', render:function(r){ return esc(r.track); } },
      { label:'Plays', num:true, render:function(r){ return num(r.plays); } },
      { label:'Completed', num:true, render:function(r){ return num(r.completes); } },
      { label:'Skipped', num:true, render:function(r){ return num(r.skips); } },
      { label:'Abandoned', num:true, render:function(r){ return num(r.abandons); } },
      { label:'Avg % Listened', num:true, render:function(r){ return Math.round(r.avg_pct||0)+'%'; } }
    ], d.tracks, 'No audio plays recorded yet.');

    html += '<div style="height:14px"></div><div class="grid2">';
    html += tableCard('Video Room & Listening Room', 'Opens & player heartbeats', [
      { label:'Room / Item', render:function(r){ return esc(r.target || r.room); } },
      { label:'Event', render:function(r){ return esc(r.event_type); } },
      { label:'Count', num:true, render:function(r){ return num(r.cnt); } }
    ], d.video_listen);
    html += tableCard('Rumble Clicks & Media Downloads', 'Outbound video & downloads', [
      { label:'Target', render:function(r){ return '<span class="mono">'+esc(r.target)+'</span>'; } },
      { label:'Type', render:function(r){ return esc(r.event_type); } },
      { label:'Count', num:true, render:function(r){ return num(r.cnt); } }
    ], d.rumble_downloads);
    html += '</div>';

    app.innerHTML = html;
  }

  function renderForensics(d){
    var st = d.cron_status || {};
    var connected = st.token_configured;
    var badge = connected
      ? '<span class="tag t-ok">Cloudflare Zone GraphQL Connected</span>'
      : '<span class="tag t-warn">Pending CF_ANALYTICS_TOKEN Secret</span>';
    var html = '<div class="status-bar">' +
      '<div>'+badge+' ' + (st.last_sync ? '<span style="color:var(--muted);font-size:12px">Last sync: '+esc(st.last_sync)+'</span>' : '') +
      (st.note ? ' <span style="color:var(--muted);font-size:12px">('+esc(st.note)+')</span>' : '') + '</div>' +
      '<div style="font-size:12px;color:var(--muted)">Hourly cron &middot; 90-day retention &middot; Salted IP hashes only</div>' +
      '</div>';

    var hourly = d.hourly || [];
    html += '<div class="card" style="margin-bottom:16px"><h2>Hourly Zone Request Volume<small>Cloudflare Edge GraphQL</small></h2>';
    if(!hourly.length){
      html += '<div class="empty">No hourly Cloudflare edge forensics rows ingested yet.</div>';
    } else {
      var maxReq = Math.max.apply(null, hourly.map(function(x){ return x.requests||0; }).concat([1]));
      html += '<div class="chart-bars">';
      hourly.slice(-36).forEach(function(h){
        var pct = Math.max(2, Math.round(((h.requests||0)/maxReq)*100));
        var lbl = String(h.bucket_hour||'').slice(11,16) || h.bucket_hour;
        html += '<div class="chart-col" title="'+esc(h.bucket_hour)+': '+num(h.requests)+' reqs">' +
          '<div class="chart-fill" style="height:'+pct+'%"></div>' +
          '<div class="chart-lbl">'+esc(lbl)+'</div></div>';
      });
      html += '</div>';
    }
    html += '</div>';

    html += '<div class="grid2">';
    html += tableCard('Bot & AI Crawler Leaderboard', 'Grouped by category & user agent', [
      { label:'Category', render:function(r){ return '<span class="tag t-vpn_dc">'+esc(r.bot_category)+'</span>'; } },
      { label:'User Agent', render:function(r){ return '<span class="mono">'+esc(String(r.user_agent||'').slice(0,80))+'</span>'; } },
      { label:'Requests', num:true, render:function(r){ return num(r.requests); } }
    ], d.bots);
    html += tableCard('404 & Security Probe Paths', 'Scanner hits & missing paths', [
      { label:'Host / Path', render:function(r){ return '<span class="mono">'+esc((r.host||'')+(r.path||''))+'</span>'; } },
      { label:'Status', num:true, render:function(r){ return esc(r.status); } },
      { label:'Hits', num:true, render:function(r){ return num(r.requests); } }
    ], d.probes);
    html += '</div>';

    html += tableCard('Direct PDF & Media Subdomain Hits', 'memes.therubberduck.net & media.therubberduck.net', [
      { label:'Host', render:function(r){ return '<span class="mono">'+esc(r.host)+'</span>'; } },
      { label:'Path', render:function(r){ return '<span class="mono">'+esc(r.path)+'</span>'; } },
      { label:'Country', render:function(r){ return esc(r.country||''); } },
      { label:'Hits', num:true, render:function(r){ return num(r.requests); } }
    ], d.direct_pdfs);

    app.innerHTML = html;
  }

  function renderNetwork(d){
    var html = '<div class="status-bar">' +
      '<div><strong>Registered Network (ASN) Intelligence</strong> &mdash; Edge-classified via Cloudflare <span class="mono">request.cf.asn</span> &amp; <span class="mono">asOrganization</span></div>' +
      (state.netFilter ? '<button class="btn" id="clearNetFilter">Clear filter</button>' : '') +
      '</div>';

    html += '<div class="grid2">';
    html += tableCard('Breakdown by Registered Network (ASN)', 'Click a category to filter sessions', [
      { label:'Category', render:function(r){ return netTag(r.net_category); } },
      { label:'Sessions', num:true, render:function(r){ return num(r.sessions); } },
      { label:'Visitors', num:true, render:function(r){ return num(r.visitors); } }
    ], d.categories, 'No network data yet.', function(r){
      return ' class="clickable" data-cat="'+esc(r.net_category)+'"';
    });

    html += tableCard('Top Non-ISP Registered Networks (ASN)', 'Click any organization to inspect sessions', [
      { label:'Category', render:function(r){ return netTag(r.net_category); } },
      { label:'Organization', render:function(r){ return esc(r.as_org||'Unknown') + (r.asn ? ' <span class="mono">(AS'+esc(r.asn)+')</span>' : ''); } },
      { label:'Sessions', num:true, render:function(r){ return num(r.sessions); } }
    ], d.top_asns, 'No non-ISP organizations in this window.', function(r){
      return ' class="clickable" data-asn="'+esc(r.asn)+'"';
    });
    html += '</div>';

    html += tableCard('Matching Sessions', state.netFilter ? ('Filtered: '+state.netFilter.label) : 'Notable & recent sessions (click for full timeline)', [
      { label:'Time', render:function(r){ return esc(fmtTime(r.last_seen_at)); } },
      { label:'Registered Network (ASN)', render:function(r){ return netTag(r.net_category)+' '+esc(r.as_org||'')+(r.asn?' (AS'+esc(r.asn)+')':''); } },
      { label:'Location', render:function(r){ return esc([r.city,r.region,r.country].filter(Boolean).join(', ')||'Unknown'); } },
      { label:'Landing', render:function(r){ return '<span class="mono">'+esc(r.landing_path||'/')+'</span>'; } },
      { label:'Pages', num:true, render:function(r){ return num(r.pageviews); } },
      { label:'Duration', num:true, render:function(r){ return fmtDur(r.duration_sec); } }
    ], d.sessions, 'No matching sessions.', function(r){
      return ' class="clickable" data-sid="'+esc(r.session_id)+'"';
    });

    app.innerHTML = html;
    var clr = document.getElementById('clearNetFilter');
    if(clr) clr.addEventListener('click', function(){ state.netFilter = null; load(); });
    app.querySelectorAll('tr[data-cat]').forEach(function(tr){
      tr.addEventListener('click', function(){
        var c = tr.getAttribute('data-cat');
        state.netFilter = { type:'cat', val:c, label:'Category: '+c };
        load();
      });
    });
    app.querySelectorAll('tr[data-asn]').forEach(function(tr){
      tr.addEventListener('click', function(){
        var a = tr.getAttribute('data-asn');
        state.netFilter = { type:'asn', val:a, label:'AS'+a };
        load();
      });
    });
    app.querySelectorAll('tr[data-sid]').forEach(function(tr){
      tr.addEventListener('click', function(){ openSession(tr.getAttribute('data-sid')); });
    });
  }

  function relTag(rel){
    var labels = { first:'First search', repeat:'Repeated', rewording:'Rewording', new_search:'New search' };
    var cls = rel === 'rewording' ? 't-warn' : rel === 'repeat' ? 't-edu' : 't-unknown';
    return '<span class="tag '+cls+'">'+esc(labels[rel]||rel)+'</span>';
  }
  function rcCell(r){
    if(r.result_count == null) return '<span style="color:var(--muted)">unknown</span>';
    return r.result_count === 0 ? '<span class="tag t-gov">0</span>' : esc(r.result_count);
  }
  function renderSearchIntent(d){
    var k = d.summary || {};
    var html = '<div class="kpis">' +
      '<div class="kpi"><div class="lbl">Typed Searches</div><div class="val">'+num(k.searches)+'</div><div class="sub">'+num(k.logged_search_events)+' logged steps in '+num(k.visits)+' visits</div></div>' +
      '<div class="kpi"><div class="lbl">Found Results</div><div class="val">'+num(k.found_results)+'</div><div class="sub">Known result count above 0</div></div>' +
      '<div class="kpi"><div class="lbl">Found Nothing</div><div class="val">'+num(k.zero_results)+'</div><div class="sub">'+num(k.zero_results_year_read)+' were bare years on the Q Drop Ledger</div></div>' +
      '<div class="kpi"><div class="lbl">Results Unknown</div><div class="val">'+num(k.results_unknown)+'</div><div class="sub">Older counts other than 0 are not reliable</div></div>' +
      '<div class="kpi"><div class="lbl">Opened an Item</div><div class="val">'+num(k.opened_result)+'</div><div class="sub">Item opened before the next search</div></div>' +
      '<div class="kpi"><div class="lbl">Reworded</div><div class="val">'+num(k.reworded)+'</div><div class="sub">Similar wording, not a different drop number</div></div>' +
      '<div class="kpi"><div class="lbl">Exit Feedback</div><div class="val">'+num((d.exit_feedback||[]).length)+'</div><div class="sub">'+num(k.with_exit_feedback)+' searches in visits with feedback</div></div>' +
      '</div>';

    html += '<div class="grid2">';
    html += tableCard('Searches That Found Nothing', 'Ranked by how often, result count 0', [
      { label:'Query', render:function(r){ return '<strong>"'+esc(r.query)+'"</strong>'+(r.year_read ? '<br><span style="color:var(--muted);font-size:11px">Read as a year, not drop #'+esc(r.query)+'</span>' : ''); } },
      { label:'Room', render:function(r){ return esc(r.room_label); } },
      { label:'Times', key:'count', num:true },
      { label:'Visits', key:'visits', num:true },
      { label:'Searched Next', render:function(r){ return esc((r.followed_by||[]).join(', ')); } }
    ], d.zero_results, 'No zero-result searches in this window.');
    html += tableCard('Top Searches', 'Typed searches after merging partial typing', [
      { label:'Query', render:function(r){ return '<strong>"'+esc(r.query)+'"</strong>'; } },
      { label:'Room', render:function(r){ return esc(r.room_label); } },
      { label:'Times', key:'count', num:true },
      { label:'Nothing', key:'zero', num:true },
      { label:'Found', key:'found', num:true },
      { label:'Unknown', key:'unknown', num:true },
      { label:'Opened', key:'opened', num:true }
    ], d.top_queries, 'No searches in this window.');
    html += '</div>';

    var hours = d.hours_et || [];
    var maxH = 1; hours.forEach(function(h){ if(h.count > maxH) maxH = h.count; });
    html += '<div class="card" style="margin-bottom:16px"><h2>Searches by Hour of Day <small>Eastern Time</small></h2>';
    if(!hours.length || !k.searches){ html += '<div class="empty">No searches in this window.</div>'; }
    else {
      html += '<div class="chart-bars">';
      hours.forEach(function(h){
        var pct = Math.round((h.count / maxH) * 100);
        var lab = (h.hour % 12 === 0 ? 12 : h.hour % 12) + (h.hour < 12 ? 'a' : 'p');
        html += '<div class="chart-col" title="'+esc(h.count)+'"><div class="chart-fill" style="height:'+pct+'%;opacity:'+(h.count?1:.25)+'"></div><div class="chart-lbl">'+esc(lab)+'</div></div>';
      });
      html += '</div>';
    }
    html += '</div>';

    html += '<div class="grid2">';
    html += tableCard('Reworded Searches', 'A new wording of the previous search in the same visit', [
      { label:'When (ET)', render:function(r){ return esc(r.time_et); } },
      { label:'Previous', render:function(r){ return '"'+esc(r.previous_query)+'"'; } },
      { label:'Reworded To', render:function(r){ return '<strong>"'+esc(r.query)+'"</strong>'; } },
      { label:'Results', render:rcCell, num:true }
    ], d.reworded, 'No reworded searches in this window.', function(r){ return ' class="clickable" data-sid="'+esc(r.session_id)+'"'; });
    html += tableCard('Opened an Item', 'An item was opened before the next search. Reading drop text inline is not tracked.', [
      { label:'When (ET)', render:function(r){ return esc(r.time_et); } },
      { label:'Query', render:function(r){ return '<strong>"'+esc(r.query)+'"</strong>'; } },
      { label:'Room', render:function(r){ return esc(r.room_label); } },
      { label:'Results', render:rcCell, num:true }
    ], d.opened, 'No opened items after a search in this window.', function(r){ return ' class="clickable" data-sid="'+esc(r.session_id)+'"'; });
    html += '</div>';

    html += tableCard('Exit Feedback Joined to the Visit', 'Brought, found, rating and review. Names are never shown.', [
      { label:'Submitted (ET)', render:function(r){ return esc(r.submitted_et); } },
      { label:'What brought them', render:function(r){ return esc(r.brought); } },
      { label:'Did they find it', render:function(r){ return esc(r.found); } },
      { label:'Rating', render:function(r){ return esc(r.rating); } },
      { label:'Review', render:function(r){ return esc(r.review); } },
      { label:'Searches in visit', render:function(r){ return r.matched_visit ? esc((r.visit_searches||[]).map(function(q){ return '"'+q+'"'; }).join(', ') || 'None') : '<span style="color:var(--muted)">Visit not matched</span>'; } }
    ], d.exit_feedback, d.exit_store_available === false ? 'Form submissions could not be read.' : 'No exit feedback submitted in this window yet.');

    var eps = d.episodes || [];
    html += '<div class="card"><h2>Each Search: Before, After and Context <small>'+(d.episodes_truncated ? 'Newest '+eps.length+' shown. ' : '')+'Click a row for the full visit timeline</small></h2>';
    if(!eps.length){ html += '<div class="empty">No searches in this window.</div>'; }
    else {
      html += '<table><thead><tr><th>When (ET)</th><th>Search</th><th>Before</th><th>After</th><th>Context</th></tr></thead><tbody>';
      eps.forEach(function(r){
        var b = r.before || {}, a = r.after || {}, c = r.context || {};
        var search = '<strong>"'+esc(r.query)+'"</strong><br><span style="color:var(--muted)">'+esc(r.room_label)+' &middot; results: </span>'+rcCell(r)+'<br>'+relTag(r.relation);
        if(r.previous_query && r.relation !== 'first') search += ' <span style="color:var(--muted);font-size:12px">after "'+esc(r.previous_query)+'"</span>';
        if(r.typing_steps > 1) search += '<div style="color:var(--muted);font-size:11px">'+esc(r.typing_steps)+' typing steps: '+esc((r.typed_variants||[]).join(' > '))+'</div>';
        if(r.opened_item) search += ' <span class="tag t-edu">Opened an item</span>';
        if(r.year_read) search += ' <span class="tag t-warn">Read as a year</span>';

        var utm = [b.utm_source, b.utm_medium, b.utm_campaign].filter(Boolean).join(' / ');
        var before = '<div><strong>Landed:</strong> <span class="mono">'+esc(b.landing_path || 'Unknown')+'</span></div>' +
          '<div><strong>Referrer:</strong> '+esc(b.referrer || 'Direct')+'</div>' +
          (utm ? '<div><strong>UTM:</strong> '+esc(utm)+'</div>' : '') +
          '<div><strong>Earlier searches:</strong> '+((b.earlier_searches||[]).length ? esc(b.earlier_searches.map(function(q){ return '"'+q+'"'; }).join(', ')) + (b.earlier_search_count > b.earlier_searches.length ? ' (+'+(b.earlier_search_count - b.earlier_searches.length)+' more)' : '') : 'None')+'</div>';

        var opened = a.next_opened ? esc(a.next_opened.label) + ' <span style="color:var(--muted)">('+fmtDur(a.next_opened.seconds_after)+' later'+(a.opened_before_next_search ? '' : ', after searching again')+')</span>' : 'Nothing opened';
        var spent = fmtDur(a.elapsed_seconds_after);
        var after = '<div><strong>Next opened:</strong> '+opened+'</div>' +
          '<div><strong>Time afterward:</strong> '+esc(spent)+'</div>' +
          '<div><strong>Searched again:</strong> '+(a.searched_again ? 'Yes, "'+esc(a.next_query)+'"' : 'No')+'</div>' +
          '<div><strong>Forms, saves, shares:</strong> '+((a.forms||[]).length ? esc(a.forms.join(', ')) : 'None recorded')+'</div>';
        if((r.exit_feedback||[]).length){
          r.exit_feedback.forEach(function(f){
            after += '<div><strong>Exit:</strong> brought: '+esc(f.brought)+'; found: '+esc(f.found)+'; rating: '+esc(f.rating)+(f.review ? '; review: '+esc(f.review) : '')+'</div>';
          });
        }

        var h = r.signal_headline;
        var ctx = '<div><strong>Language:</strong> '+esc(c.language)+'</div>' +
          '<div><strong>Country:</strong> '+esc(c.country || 'Unknown')+' &middot; <strong>Device:</strong> '+esc(c.device || 'Unknown')+'</div>' +
          '<div><strong>THE SIGNAL:</strong> '+(h ? esc(h.title) + (h.same_day ? '' : ' <span style="color:var(--muted)">(from '+esc(h.published)+')</span>') : '<span style="color:var(--muted)">No headline</span>')+'</div>';

        html += '<tr class="clickable" data-sid="'+esc(r.session_id)+'"><td style="white-space:nowrap">'+esc(r.date_et)+'<br>'+esc(r.time_et)+'</td><td>'+search+'</td><td>'+before+'</td><td>'+after+'</td><td>'+ctx+'</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div>';

    var notes = (d.tracking_notes || []).slice();
    if(d.voice_search && d.voice_search.note) notes.unshift(d.voice_search.note);
    if(k.visitors) notes.unshift('One visitor accounts for '+num(k.top_visitor_searches)+' of '+num(k.searches)+' typed searches ('+esc(k.top_visitor_share)+'%) across '+num(k.visitors)+' visitors.');
    if(notes.length){
      html += '<div class="card" style="margin-top:16px"><h2>How this is measured</h2><ul style="margin:0;padding-left:18px;color:var(--muted);font-size:12px">';
      notes.forEach(function(n){ html += '<li>'+esc(n)+'</li>'; });
      html += '</ul></div>';
    }
    app.innerHTML = html;
  }

  function load(){
    app.innerHTML = '<div class="empty">Loading&hellip;</div>';
    var q = '?range=' + encodeURIComponent(state.range);
    if(state.tab === 'network' && state.netFilter){
      q += '&' + state.netFilter.type + '=' + encodeURIComponent(state.netFilter.val);
    }
    api('/intel/api/' + state.tab + q).then(function(d){
      if(state.tab === 'overview') renderOverview(d);
      else if(state.tab === 'research') renderResearch(d);
      else if(state.tab === 'media') renderMedia(d);
      else if(state.tab === 'forensics') renderForensics(d);
      else if(state.tab === 'network') renderNetwork(d);
      else if(state.tab === 'search-intent') renderSearchIntent(d);
    }).catch(function(err){
      app.innerHTML = '<div class="empty">Failed to load: '+esc(err.message)+'</div>';
    });
  }

  document.getElementById('ranges').addEventListener('click', function(e){
    var b = e.target.closest('button[data-r]');
    if(!b) return;
    state.range = b.getAttribute('data-r');
    document.querySelectorAll('#ranges button').forEach(function(x){ x.classList.toggle('active', x===b); });
    load();
  });
  document.getElementById('tabs').addEventListener('click', function(e){
    var b = e.target.closest('button[data-t]');
    if(!b) return;
    state.tab = b.getAttribute('data-t');
    state.netFilter = null;
    document.querySelectorAll('#tabs button').forEach(function(x){ x.classList.toggle('active', x===b); });
    load();
  });
  document.getElementById('refreshBtn').addEventListener('click', load);
  document.getElementById('modalClose').addEventListener('click', function(){ modalBg.classList.remove('open'); });
  modalBg.addEventListener('click', function(e){ if(e.target === modalBg) modalBg.classList.remove('open'); });

  load();
})();
</script>
</body>
</html>`;
}
