/* ON AIR · LIVE light-box sign (therubberduck.net). One shared file on every room landing page.
   Reads /live.json:
     { "live": false, "liveUrl": "", "liveLabel": "", "liveStart": "", "liveEnd": "",
       "latestArticle": { ... } }
   Rule (Duck, Dec 14, 2026): the sign lights ONLY when The Rubber Duck sends a link and says to turn it on,
   i.e. when live.json has live === true with a liveUrl  ->  click opens liveUrl.
   Before "liveStart" the sign is lit with "Live today 2:20 PM ET" (mode "soon"); from liveStart to "liveEnd"
   (or while live with no end time) liveLabel or "Live now" (mode "live"); after liveEnd it goes dim by itself.
   There is no replay mode and no automatic NEW DISPATCH lighting from latestArticle (latestArticle is kept
   in live.json only for the newsroom tooling). With live:false the sign is always dim.
   While a live link is upcoming or live, a small ON AIR pop-up (Join / Set reminder) shows in the
   bottom-left corner (close is remembered per link).
   Dim otherwise. Re-checks every 2 minutes while the tab is visible. See README-LIVE.md.
   Added Dec 21, 2026 (Duck approved): while mode is "live", the bottom-left pop-up becomes a LIVE NOW card
   (liveTitle, Watch in Video Room -> /watch/, Rumble Live Chat & Rants -> liveUrl), dismissed per liveUrl,
   never on /watch/. On /watch/ itself a LIVE NOW player (liveEmbedUrl, YouTube backup from youtubeUrl)
   is placed at the top of the list while mode is "live".
   Optional "sign": false keeps the ON AIR sign dim and suppresses the upcoming-broadcast pop-up,
   while the LIVE NOW card and the /watch/ player still appear from liveStart until liveEnd.
   Without this field (or with "sign": true) everything behaves as before. */
(function () {
  'use strict';
  if (window.__trdOnAir) return; window.__trdOnAir = 1;
  var POLL = 12e4;
  var css = ''
  + '.trd-onair{position:fixed;z-index:1001;left:14px;top:62px;display:flex;flex-direction:column;align-items:flex-start;gap:5px;text-decoration:none;-webkit-tap-highlight-color:transparent;transition:opacity .3s ease,transform .3s ease}'
  + '.trd-onair .oa-box{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;width:96px;height:40px;padding:3px 6px 2px;border-radius:5px;'
  + 'background:linear-gradient(180deg,#2b2520,#141010);box-shadow:0 0 0 1px #000,inset 0 1px 0 rgba(255,255,255,.12),0 4px 10px rgba(0,0,0,.6)}'
  + '.trd-onair .oa-box::before{content:"";position:absolute;inset:4px;border-radius:2px;background:linear-gradient(180deg,#4a443b,#36312a);box-shadow:inset 0 0 0 1px rgba(0,0,0,.6),inset 0 2px 6px rgba(0,0,0,.55);transition:background .4s ease,box-shadow .4s ease}'
  + '.trd-onair .oa-box::after{content:"";position:absolute;left:3px;right:3px;top:1px;height:1px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.25),transparent)}'
  + '.trd-onair .oa-on,.trd-onair .oa-sub{position:relative;z-index:1;line-height:1;white-space:nowrap;transition:color .4s ease,text-shadow .4s ease}'
  + '.trd-onair .oa-on{font:700 21px/1 "TRN Steelfish","Steelfish","Arial Narrow",Impact,sans-serif;letter-spacing:.09em;margin-right:-.09em;color:#8c3a31;text-shadow:0 1px 0 rgba(0,0,0,.45)}'
  + '.trd-onair .oa-sub{margin-top:1px;font:700 7.5px/1 "TRN Courier","Courier Prime","Courier New",monospace;letter-spacing:.38em;margin-right:-.38em;text-transform:uppercase;color:#7d715c}'
  + '.trd-onair .oa-lbl{display:none;padding:4px 6px 3px;border-radius:3px;background:rgba(11,8,5,.88);border:1px solid #5a4020;color:#ffd77a;font:700 9.5px/1 "TRN Courier","Courier Prime","Courier New",monospace;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap;box-shadow:0 3px 8px rgba(0,0,0,.5)}'
  + '.trd-onair .oa-lbl i{font-style:normal;margin-left:5px}'
  + '.trd-onair.is-dim{cursor:default;opacity:.9}'
  + '.trd-onair.is-lit{cursor:pointer}'
  + '.trd-onair.is-lit .oa-box::before{background:radial-gradient(120% 140% at 50% 40%,#fffdf6 0,#fbf1dc 55%,#ecd9b4 100%);box-shadow:inset 0 0 0 1px rgba(120,60,20,.35),inset 0 0 10px rgba(255,190,120,.55)}'
  + '.trd-onair.is-lit .oa-box{box-shadow:0 0 0 1px #000,inset 0 1px 0 rgba(255,255,255,.12),0 4px 10px rgba(0,0,0,.6),0 0 16px 3px rgba(255,214,150,.55),0 0 42px 10px rgba(255,150,70,.28)}'
  + '.trd-onair.is-lit .oa-on{color:#d9161b;text-shadow:0 0 2px rgba(255,40,30,.7),0 0 8px rgba(255,60,40,.45)}'
  + '.trd-onair.is-lit .oa-sub{color:#b3201c}'
  + '.trd-onair.is-lit .oa-lbl{display:inline-block}'
  + '.trd-onair.is-lit:hover .oa-lbl,.trd-onair.is-lit:focus-visible .oa-lbl{border-color:#e3a82b;color:#fff}'
  + '.trd-onair:focus-visible{outline:3px solid #ffd77a;outline-offset:3px;border-radius:6px}'
  + '.trd-onair.is-away.is-dim{opacity:0;pointer-events:none;transform:translateY(-6px)}'
  + '@media (prefers-reduced-motion:no-preference){.trd-onair.is-lit .oa-box{animation:oaGlow 5s ease-in-out infinite}.trd-onair.is-lit .oa-on{animation:oaFlick 7s linear infinite}}'
  + '@keyframes oaGlow{0%,100%{filter:brightness(1)}50%{filter:brightness(1.08)}}'
  + '@keyframes oaFlick{0%,61%,63.5%,66%,100%{opacity:1}62%{opacity:.55}64.5%{opacity:.75}}'
  /* compact sign: phones (in the header bar, right of the logo), small laptops, and the top strip on pages without the header */
  + '.trd-onair.compact .oa-box{width:74px;height:32px;padding:2px 4px 2px}'
  + '.trd-onair.compact .oa-box::before{inset:3px}'
  + '.trd-onair.compact .oa-on{font-size:15.5px}'
  + '.trd-onair.compact .oa-sub{font-size:6.5px;letter-spacing:.16em;margin-right:-.16em}'
  + '.trd-onair.compact .oa-lbl{display:none!important}'
  + '.trd-onair-strip{display:flex;align-items:center;height:40px;padding:0 10px;background:#0b0805;border-bottom:1px solid #3a2814;position:relative;z-index:5}'
  + '.trd-onair.in-strip{position:relative;left:auto;top:auto}'
  + '.trd-onair.in-nav{position:relative;left:auto;top:auto;flex:none;margin:0 0 0 2px}'
  + '.trd-onair.in-nav.is-dim{opacity:.9}'
  + '.trd-onair.in-nav.tight .oa-box{width:62px}.trd-onair.in-nav.tight .oa-on{font-size:14px}.trd-onair.in-nav.tight .oa-sub{letter-spacing:.04em;margin-right:0}'
  + '.trd-onair.no-nav{top:10px;left:10px}'
  /* small live pop-up (bottom corner) shown while a live link is upcoming or live */
  + '.trd-oap{position:fixed;z-index:1002;left:14px;bottom:14px;bottom:max(14px,env(safe-area-inset-bottom));display:flex;align-items:center;gap:10px;max-width:calc(100% - 28px);box-sizing:border-box;padding:8px 32px 8px 8px;border-radius:8px;background:rgba(11,8,5,.94);border:1px solid #5a4020;box-shadow:0 6px 18px rgba(0,0,0,.6);color:#f3ead6;font:600 13px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;transition:opacity .3s ease,transform .3s ease}'
  + '.trd-oap.oap-hide{opacity:0;transform:translateY(10px);pointer-events:none}'
  + '.trd-oap .oap-sign{flex:none;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;width:62px;height:28px;padding:2px 3px;border-radius:4px;text-decoration:none;background:linear-gradient(180deg,#2b2520,#141010);box-shadow:0 0 0 1px #000,inset 0 1px 0 rgba(255,255,255,.12),0 0 10px 2px rgba(255,214,150,.45),0 0 26px 6px rgba(255,150,70,.22)}'
  + '.trd-oap .oap-sign::before{content:"";position:absolute;inset:3px;border-radius:2px;background:radial-gradient(120% 140% at 50% 40%,#fffdf6 0,#fbf1dc 55%,#ecd9b4 100%);box-shadow:inset 0 0 0 1px rgba(120,60,20,.35),inset 0 0 8px rgba(255,190,120,.55)}'
  + '.trd-oap .oap-on{position:relative;z-index:1;font:700 14px/1 "TRN Steelfish","Steelfish","Arial Narrow",Impact,sans-serif;letter-spacing:.08em;margin-right:-.08em;color:#d9161b;text-shadow:0 0 2px rgba(255,40,30,.7),0 0 8px rgba(255,60,40,.45);white-space:nowrap}'
  + '.trd-oap .oap-sub{position:relative;z-index:1;margin-top:1px;font:700 5.5px/1 "TRN Courier","Courier Prime","Courier New",monospace;letter-spacing:.3em;margin-right:-.3em;text-transform:uppercase;color:#b3201c}'
  + '.trd-oap .oap-txt{display:flex;flex-direction:column;gap:3px;min-width:0}'
  + '.trd-oap .oap-line{white-space:normal}'
  + '.trd-oap .oap-go{align-self:flex-start;color:#ffd77a;font:700 11px/1 "TRN Courier","Courier Prime","Courier New",monospace;letter-spacing:.1em;text-transform:uppercase;text-decoration:none;border-bottom:1px solid rgba(255,215,122,.4);padding-bottom:1px}'
  + '.trd-oap .oap-go:hover,.trd-oap .oap-go:focus-visible{color:#fff;border-color:#e3a82b}'
  + '.trd-oap .oap-x{position:absolute;top:4px;right:4px;width:24px;height:24px;border:0;border-radius:4px;background:transparent;color:#bfb29a;font:400 18px/24px system-ui,sans-serif;cursor:pointer;padding:0}'
  + '.trd-oap .oap-x:hover,.trd-oap .oap-x:focus-visible{color:#fff;background:rgba(255,255,255,.08)}'
  + '@media (prefers-reduced-motion:no-preference){.trd-oap .oap-sign{animation:oaGlow 5s ease-in-out infinite}.trd-oap .oap-on{animation:oaFlick 7s linear infinite}}'
  + '@media print{.trd-onair,.trd-oap{display:none}}'
  /* LIVE NOW card (Dec 21, 2026): replaces the small pop-up while the broadcast is live */
  + '.trd-oap.oap-live{display:block;width:360px;max-width:calc(100vw - 28px);padding:12px 14px 13px;border-radius:10px;border:1px solid #e3a82b;background:linear-gradient(180deg,#1a140c,#0b0805);box-shadow:0 10px 28px rgba(0,0,0,.7),0 0 0 1px rgba(0,0,0,.6),0 0 22px rgba(255,170,80,.22)}'
  + '.trd-oap.oap-live .oapl-head{display:flex;align-items:center;gap:8px;padding-right:30px;margin-bottom:7px}'
  + '.trd-oap.oap-live .oapl-dot{flex:none;width:9px;height:9px;border-radius:50%;background:#ff2a22;box-shadow:0 0 8px 2px rgba(255,50,40,.65)}'
  + '.trd-oap.oap-live .oapl-kicker{font:700 15px/1 "TRN Steelfish","Steelfish","Arial Narrow",Impact,sans-serif;letter-spacing:.14em;color:#ffd77a;text-transform:uppercase}'
  + '.trd-oap.oap-live .oapl-title{margin:0 0 5px;color:#fff6e2;font:700 14.5px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;overflow-wrap:anywhere}'
  + '.trd-oap.oap-live .oapl-line{margin:0 0 10px;color:#d9ccb0;font:400 12.5px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}'
  + '.trd-oap.oap-live .oapl-btns{display:flex;flex-wrap:wrap;gap:8px}'
  + '.trd-oap.oap-live .oapl-btn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:36px;padding:7px 12px;border-radius:6px;font:700 12.5px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;text-decoration:none;text-align:center}'
  + '.trd-oap.oap-live .oapl-room{background:#e3a82b;color:#140e06;border:1px solid #e3a82b}'
  + '.trd-oap.oap-live .oapl-room:hover,.trd-oap.oap-live .oapl-room:focus-visible{background:#ffd77a;border-color:#ffd77a}'
  + '.trd-oap.oap-live .oapl-rumble{background:transparent;color:#ffd77a;border:1px solid #8a6526}'
  + '.trd-oap.oap-live .oapl-rumble:hover,.trd-oap.oap-live .oapl-rumble:focus-visible{color:#fff;border-color:#e3a82b}'
  + '.trd-oap.oap-live .oap-x{top:6px;right:6px;width:30px;height:30px;font-size:22px;line-height:30px}'
  + '@media (max-width:480px){.trd-oap.oap-live{left:10px;right:10px;width:auto;max-width:none;padding:11px 12px 12px}.trd-oap.oap-live .oapl-btn{flex:1 1 auto}}'
  + '@media (prefers-reduced-motion:no-preference){.trd-oap.oap-live .oapl-dot{animation:oaplPulse 1.8s ease-in-out infinite}}'
  + '@keyframes oaplPulse{0%,100%{opacity:1}50%{opacity:.45}}'
  /* /watch/ LIVE NOW player (Dec 21, 2026) */
  + '.trd-wl{margin:6px 0 26px;padding:14px 14px 16px;border:1px solid #2A3358;border-top:3px solid #e3a82b;border-radius:10px;background:linear-gradient(180deg,#151B33,#0C1020);box-shadow:0 8px 26px rgba(0,0,0,.55)}'
  + '.trd-wl[hidden]{display:none!important}'
  + '.trd-wl .wl-head{display:flex;align-items:center;gap:10px;margin:0 0 6px}'
  + '.trd-wl .wl-badge{display:inline-flex;align-items:center;gap:7px;padding:5px 10px 4px;border-radius:4px;background:#b3201c;color:#fff;font:700 15px/1 "TRN Steelfish","Steelfish","Arial Narrow",Impact,sans-serif;letter-spacing:.14em;text-transform:uppercase}'
  + '.trd-wl .wl-badge i{display:inline-block;width:8px;height:8px;border-radius:50%;background:#fff}'
  + '.trd-wl .wl-title{margin:0 0 12px;color:#f3ead6;font-size:clamp(19px,2.6vw,26px);line-height:1.2;overflow-wrap:anywhere}'
  + '.trd-wl .wl-frame{position:relative;width:100%;max-width:960px;aspect-ratio:16/9;background:#000;border:1px solid #2A3358;border-radius:6px;overflow:hidden}'
  + '.trd-wl .wl-frame iframe{position:absolute;inset:0;width:100%;height:100%;border:0}'
  + '.trd-wl .wl-actions{display:flex;flex-wrap:wrap;gap:10px;margin:12px 0 0}'
  + '.trd-wl .wl-btn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:40px;padding:9px 14px;border-radius:6px;font:700 14px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;text-decoration:none;cursor:pointer;text-align:center}'
  + '.trd-wl .wl-rumble{background:#e3a82b;color:#140e06;border:1px solid #e3a82b}'
  + '.trd-wl .wl-rumble:hover,.trd-wl .wl-rumble:focus-visible{background:#ffd77a;border-color:#ffd77a;color:#140e06}'
  + '.trd-wl .wl-yt{background:transparent;color:#ffd77a;border:1px solid #8a6526}'
  + '.trd-wl .wl-yt:hover,.trd-wl .wl-yt:focus-visible{color:#fff;border-color:#e3a82b}'
  + '.trd-wl .wl-note{margin:10px 0 0;color:#b9a985;font-size:13.5px;line-height:1.45}'
  + '.trd-wl .wl-note a{color:#e3a82b}'
  + '@media (max-width:480px){.trd-wl{padding:12px 10px 13px}.trd-wl .wl-btn{flex:1 1 100%}}'
  + '@media print{.trd-wl{display:none}}';

  var st = document.createElement('style'); st.id = 'trd-onair-css'; st.textContent = css;
  (document.head || document.documentElement).appendChild(st);

  var el, state = { lit: false, href: '', mode: '' }, data = null;
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  // test hook: ?onair-now=2026-11-17T14:25:00-05:00 pretends it is that time (nothing is stored)
  var NOW_OFF = 0; try { var qn = new URLSearchParams(location.search).get('onair-now'); if (qn && !isNaN(Date.parse(qn))) NOW_OFF = Date.parse(qn) - Date.now(); } catch (e) {}
  function now() { return Date.now() + NOW_OFF; }
  var POPK = 'trd.onairPop.closed', timers = [], pop = null;
  function ts(s) { if (!s) return NaN; var t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T12:00:00-05:00' : s); return t; }

  function build() {
    el = document.createElement('a');
    el.className = 'trd-onair is-dim';
    el.setAttribute('aria-label', 'ON AIR Live. On air: nothing live right now');
    el.innerHTML = '<span class="oa-box" aria-hidden="true"><span class="oa-on">ON AIR</span><span class="oa-sub">Live</span></span><span class="oa-lbl" aria-hidden="true"></span>';
    el.addEventListener('click', function (e) {
      if (!state.lit) { e.preventDefault(); return; }
    });
    place();
  }
  function place() {
    var inn = document.querySelector('.trd-nav .tn-in'), logo = inn && inn.querySelector('.tn-logo');
    var w = window.innerWidth, narrow = window.matchMedia('(max-width:820px)').matches;
    el.classList.remove('in-nav', 'no-nav', 'tight', 'compact', 'in-strip'); el.style.top = '';
    var strip = document.querySelector('.trd-onair-strip');
    if (inn && logo && narrow) {
      el.classList.add('in-nav', 'compact');
      if (el.parentNode !== inn) logo.insertAdjacentElement('afterend', el);
      var btn = inn.querySelector('.tn-menu');
      if (btn && btn.getBoundingClientRect().left - el.getBoundingClientRect().right < 6) el.classList.add('tight');
    } else if (!inn && w < 1200) {
      // pages without the site header (Q-drop Ledger): a slim strip on top of the page, sign on the left
      if (!strip) { strip = document.createElement('div'); strip.className = 'trd-onair-strip'; document.body.insertBefore(strip, document.body.firstChild); }
      el.classList.add('in-strip', 'compact');
      if (el.parentNode !== strip) strip.appendChild(el);
    } else {
      if (!inn) el.classList.add('no-nav');
      if (w < 1200) el.classList.add('compact');
      if (el.parentNode !== document.body) document.body.appendChild(el);
      if (inn) { var nb = document.querySelector('.trd-nav').getBoundingClientRect().bottom; el.style.top = Math.max(0, Math.round(nb)) + 10 + 'px'; }
    }
    if (strip && el.parentNode !== strip) { strip.parentNode.removeChild(strip); }
  }
  function render() {
    var sub = el.querySelector('.oa-sub'), lbl = el.querySelector('.oa-lbl');
    el.classList.toggle('is-lit', state.lit); el.classList.toggle('is-dim', !state.lit);
    if (state.lit) {
      el.href = state.href; el.removeAttribute('role'); el.removeAttribute('aria-disabled'); el.tabIndex = 0;
      if (state.external) { el.target = '_blank'; el.rel = 'noopener'; } else { el.removeAttribute('target'); el.removeAttribute('rel'); }
      lbl.innerHTML = state.label + '<i>&rsaquo;</i>';
      sub.textContent = el.classList.contains('compact') ? (state.mode === 'live' ? 'Live now' : 'Today') : 'Live';
      el.setAttribute('aria-label', 'ON AIR ' + sub.textContent + '. ' + state.aria); el.title = 'ON AIR ' + sub.textContent + '. ' + state.aria;
    } else {
      el.removeAttribute('href'); el.setAttribute('role', 'link'); el.setAttribute('aria-disabled', 'true'); el.tabIndex = -1; el.removeAttribute('title');
      sub.textContent = 'Live';
      el.setAttribute('aria-label', 'ON AIR Live. On air sign: nothing live right now');
    }
  }
  function decide(d) {
    data = d || {};
    timers.forEach(clearTimeout); timers = [];
    var win = liveWindow(data);
    if (win) {
      var ext = /^https?:/i.test(data.liveUrl) && data.liveUrl.indexOf(location.host) < 0;
      state = win.mode === 'soon'
        ? { lit: true, mode: 'soon', href: data.liveUrl, external: ext, label: win.when,
            aria: 'On air: The Rubber Duck goes live ' + win.when.toLowerCase().replace(/^live /, '') + (data.liveLabel ? ', ' + data.liveLabel : '') + '. Open the broadcast' }
        : { lit: true, mode: 'live', href: data.liveUrl, external: ext, label: data.liveLabel || 'Live now',
            aria: 'On air: The Rubber Duck is live now' + (data.liveLabel ? ', ' + data.liveLabel : '') + '. Open the broadcast' };
      state.when = win.when; state.start = win.start;
      if (data.sign === false) { state.lit = false; state.playerOnly = true; }
      // flip at the start / end time without another deploy or reload
      [win.start, win.end].forEach(function (t) { if (t && t > now() && t - now() < 864e5) timers.push(setTimeout(function () { decide(data); }, t - now() + 500)); });
    } else state = { lit: false };
    render(); popup(); watchLive();
  }
  // live: true + liveUrl, optional liveStart / liveEnd (ISO with offset). Before start = 'soon', start..end = 'live', after end = off (dim).
  function liveWindow(d) {
    if (!(d.live === true && d.liveUrl)) return null;
    var s = ts(d.liveStart), e = ts(d.liveEnd), n = now();
    var w = { start: isNaN(s) ? 0 : s, end: isNaN(e) ? 0 : e, when: '' };
    if (!isNaN(e) && n >= e) return null; // after the live window: dim
    if (w.start) w.when = whenLabel(w.start);
    w.mode = (w.start && n < w.start) ? 'soon' : 'live';
    return w;
  }
  function etParts(t) {
    var o = {}; try { new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
      .formatToParts(new Date(t)).forEach(function (p) { o[p.type] = p.value; }); } catch (e) {}
    return o;
  }
  function whenLabel(t) {
    var a = etParts(t), b = etParts(now()), tm = (a.hour || '') + ':' + (a.minute || '') + ' ' + (a.dayPeriod || '').toUpperCase() + ' ET';
    var sameDay = a.year === b.year && a.month === b.month && a.day === b.day;
    return (sameDay ? 'Live today ' : 'Live ' + (a.weekday || '') + ' ') + tm;
  }
  function popup() {
    var active = state.lit || state.playerOnly === true;
    if (state.playerOnly && state.mode !== 'live') { dropPop(); return; }
    if (isWatchPage() && active && state.mode === 'live') { dropPop(); return; }
    if (active && state.mode === 'live') return liveCard();
    if (pop && popKind === 'live') { pop.parentNode && pop.parentNode.removeChild(pop); pop = null; }
    popKind = 'soon';
    var on = state.lit && (state.mode === 'live' || state.mode === 'soon');
    var key = on ? POPK + ':' + state.href + ':' + state.mode : '';
    if (!on || lsGet(key)) { if (pop) { pop.parentNode && pop.parentNode.removeChild(pop); pop = null; } return; }
    // never on top of the Christmas bundle pop-up: wait until it is closed
    var onX = /^https?:\/\/(www\.)?(x|twitter)\.com\//i.test(state.href || '');
    var line = state.mode === 'live' ? (onX ? 'The Rubber Duck is live on X Spaces now' : (data.liveLabel || 'The Rubber Duck is live now'))
      : state.when.replace(/^Live (today|\w+) /, 'Live $1 at ') + (onX ? ' on X Spaces' : (data.liveLabel ? ': ' + data.liveLabel : ''));
    var go = state.mode === 'live' ? 'Join \u203a' : 'Set reminder \u203a';
    if (!pop) {
      pop = document.createElement('div'); pop.className = 'trd-oap oap-hide'; pop.setAttribute('role', 'status');
      pop.innerHTML = '<a class="oap-sign" target="_blank" rel="noopener" aria-hidden="true" tabindex="-1"><span class="oap-on">ON AIR</span><span class="oap-sub">Live</span></a>'
        + '<span class="oap-txt"><span class="oap-line"></span><a class="oap-go" target="_blank" rel="noopener"></a></span>'
        + '<button type="button" class="oap-x" aria-label="Close">\u00d7</button>';
      document.body.appendChild(pop);
      pop.querySelector('.oap-x').addEventListener('click', function () { lsSet(pop.getAttribute('data-k'), String(Date.now())); pop.classList.add('oap-hide'); var p = pop; pop = null; setTimeout(function () { p.parentNode && p.parentNode.removeChild(p); }, 320); });
      // stay hidden while the Christmas bundle pop-up is open; show once it is closed
      var chk = function () { if (!pop) return; pop.classList.toggle('oap-hide', !!document.getElementById('xbp-root')); };
      setTimeout(function () { chk(); var iv = setInterval(function () { if (!pop) { clearInterval(iv); return; } chk(); }, 700); }, 1200);
    }
    pop.setAttribute('data-k', key);
    pop.querySelector('.oap-line').textContent = line;
    var g = pop.querySelector('.oap-go'); g.textContent = go; g.href = state.href;
    pop.querySelector('.oap-sign').href = state.href;
    pop.querySelector('.oap-sub').textContent = state.mode === 'live' ? 'Live now' : 'Today';
    lift();
  }

  // ---- LIVE NOW card + /watch/ live player (Dec 21, 2026, Duck approved) ----
  var popKind = '';
  var LIVEK = 'trd.liveNow.closed';
  function isWatchPage() { return /^\/watch\/(index\.html)?$/.test(location.pathname); }
  function rumbleEmbed(u) { return typeof u === 'string' && /^https:\/\/rumble\.com\/embed\/[A-Za-z0-9]+\/?(\?.*)?$/.test(u) ? u : ''; }
  function ytEmbed(u) {
    if (typeof u !== 'string') return '';
    var m = u.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|live\/|embed\/|shorts\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? 'https://www.youtube-nocookie.com/embed/' + m[1] : '';
  }
  function liveTitle() { return (data && (data.liveTitle || data.liveLabel)) || 'The Rubber Duck is live now'; }
  function dropPop() { if (pop) { pop.parentNode && pop.parentNode.removeChild(pop); pop = null; } }
  function liveCard() {
    var key = LIVEK + ':' + state.href;
    if (lsGet(key)) { dropPop(); return; }
    if (pop && popKind !== 'live') dropPop();
    popKind = 'live';
    if (!pop) {
      pop = document.createElement('div'); pop.className = 'trd-oap oap-live oap-hide';
      pop.setAttribute('role', 'region'); pop.setAttribute('aria-label', 'Live broadcast notice');
      pop.innerHTML = '<div class="oapl-head"><span class="oapl-dot" aria-hidden="true"></span><span class="oapl-kicker">Live now</span></div>'
        + '<p class="oapl-title"></p>'
        + '<p class="oapl-line">Watch in the Video Room, or jump into Rumble for Live Chat and Rumble Rants.</p>'
        + '<div class="oapl-btns"><a class="oapl-btn oapl-room" href="/watch/">Watch in Video Room</a>'
        + '<a class="oapl-btn oapl-rumble" target="_blank" rel="noopener">Rumble Live Chat &amp; Rants</a></div>'
        + '<button type="button" class="oap-x" aria-label="Dismiss live broadcast notice">\u00d7</button>';
      document.body.appendChild(pop);
      pop.querySelector('.oap-x').addEventListener('click', function () { lsSet(pop.getAttribute('data-k'), String(Date.now())); pop.classList.add('oap-hide'); var p = pop; pop = null; setTimeout(function () { p.parentNode && p.parentNode.removeChild(p); }, 320); });
      var chk = function () { if (!pop) return; pop.classList.toggle('oap-hide', !!document.getElementById('xbp-root')); };
      setTimeout(function () { chk(); var iv = setInterval(function () { if (!pop) { clearInterval(iv); return; } chk(); }, 700); }, 1200);
    }
    pop.setAttribute('data-k', key);
    pop.querySelector('.oapl-title').textContent = liveTitle();
    pop.querySelector('.oapl-rumble').href = state.href;
    lift();
  }
  var wl = null, wlSrc = '';
  function watchLive() {
    if (!isWatchPage()) return;
    var on = (state.lit || state.playerOnly === true) && state.mode === 'live';
    var embed = on ? rumbleEmbed(data && data.liveEmbedUrl) : '';
    var yt = on ? ytEmbed(data && data.youtubeUrl) : '';
    if (!on || (!embed && !yt && !(data && data.liveUrl))) { if (wl) wl.hidden = true; return; }
    var main = document.querySelector('main.wrap') || document.querySelector('main');
    if (!main) return;
    if (!wl) {
      wl = document.createElement('section'); wl.className = 'trd-wl'; wl.id = 'trd-watch-live';
      wl.setAttribute('aria-labelledby', 'trd-wl-title');
      wl.innerHTML = '<div class="wl-head"><span class="wl-badge"><i aria-hidden="true"></i>Live now</span></div>'
        + '<h2 class="wl-title" id="trd-wl-title"></h2>'
        + '<div class="wl-frame"></div>'
        + '<div class="wl-actions"><a class="wl-btn wl-rumble" target="_blank" rel="noopener">Rumble Live Chat &amp; Rants</a>'
        + '<button type="button" class="wl-btn wl-yt" aria-pressed="false" hidden></button></div>'
        + '<p class="wl-note">Live Chat and Rumble Rants are on the Rumble stream page.</p>';
      var h1 = main.querySelector('.crumbs') || main.querySelector('h1');
      if (h1) main.insertBefore(wl, h1); else main.insertBefore(wl, main.firstChild);
      wl.querySelector('.wl-yt').addEventListener('click', function () {
        var b = this, toYt = b.getAttribute('data-src') === 'yt';
        setFrame(toYt ? b.getAttribute('data-yt') : b.getAttribute('data-rumble'), toYt ? 'youtube' : 'rumble');
      });
    }
    wl.hidden = false;
    wl.querySelector('.wl-title').textContent = liveTitle();
    var rb = wl.querySelector('.wl-rumble'); rb.href = data.liveUrl;
    var yb = wl.querySelector('.wl-yt');
    yb.hidden = !(yt && embed);
    yb.setAttribute('data-yt', yt); yb.setAttribute('data-rumble', embed);
    var want = embed || yt;
    var frame = wl.querySelector('.wl-frame');
    if (!want) { frame.hidden = true; if (frame.firstChild) frame.innerHTML = ''; wlSrc = ''; yb.hidden = true; return; }
    frame.hidden = false;
    // keep the current choice (Rumble or YouTube backup) across re-checks unless the source changed
    var cur = frame.querySelector('iframe');
    if (!cur || (wlSrc !== embed && wlSrc !== yt)) setFrame(want, embed ? 'rumble' : 'youtube');
    else syncYtBtn();
  }
  function setFrame(src, kind) {
    if (!wl || !src) return;
    var frame = wl.querySelector('.wl-frame');
    var f = document.createElement('iframe');
    f.src = src; wlSrc = src;
    f.title = kind === 'youtube' ? 'The Rubber Duck live on YouTube (backup)' : 'The Rubber Duck live on Rumble';
    f.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture; encrypted-media');
    f.setAttribute('allowfullscreen', '');
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    frame.innerHTML = ''; frame.appendChild(f);
    syncYtBtn();
  }
  function syncYtBtn() {
    if (!wl) return;
    var yb = wl.querySelector('.wl-yt'), onYt = wlSrc && wlSrc === yb.getAttribute('data-yt');
    yb.textContent = onYt ? 'Back to Rumble live' : 'Watch the YouTube backup';
    yb.setAttribute('data-src', onYt ? 'rumble' : 'yt');
    yb.setAttribute('aria-pressed', onYt ? 'true' : 'false');
  }
  // keep the pop-up above other bottom-fixed bars (Ledger support button / phone nav pill, Listening Room player)
  function lift() {
    if (!pop) return;
    pop.style.bottom = '';
    var r = pop.getBoundingClientRect(), H = window.innerHeight, top = H;
    ['.e3-nav-pill .k-pill', '.trd-sup', '.nowl', '.toast'].forEach(function (q) {
      var n = document.querySelector(q); if (!n) return;
      var b = n.getBoundingClientRect(), cs = getComputedStyle(n);
      if (!b.width || !b.height || cs.visibility === 'hidden' || cs.display === 'none') return;
      if (b.top < H / 2 || b.top >= H) return;
      if (b.right < r.left || b.left > r.right) return;
      top = Math.min(top, b.top);
    });
    if (top < H) pop.style.bottom = Math.round(H - top + 10) + 'px';
  }
  function load() {
    if (window.fetch) {
      fetch('/live.json?t=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (d) decide(d); })
        .catch(function () {});
      return;
    }
    var x = new XMLHttpRequest();
    x.open('GET', '/live.json?t=' + Date.now(), true);
    x.onload = function () { if (x.status >= 200 && x.status < 300) { try { decide(JSON.parse(x.responseText)); } catch (e) {} } };
    x.send();
  }
  function onScroll() { el.classList.toggle('is-away', !el.classList.contains('in-nav') && !el.classList.contains('in-strip') && (window.scrollY || 0) > 160); }
  function start() {
    build(); render(); load(); onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { place(); render(); onScroll(); lift(); }, 120); });
    setInterval(function () { if (!document.hidden) load(); }, POLL);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
    window.trdOnAir = { refresh: load, set: decide };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
