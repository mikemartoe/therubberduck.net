/* Shared copy of the 2026-11-28 stackable-tapes / press-play / lyric-line script from the English homepage.
   The English index.html keeps its inline copy so its behavior is unchanged.
   UI strings come from #stk-i18n (JSON), with English fallbacks that match the live English page exactly.
   GoatCounter event names and titles stay in English (anonymous aggregates, same events as English).
   Lyrics, drop titles and drop URLs stay English (/drops/{id}/ or /ledger.html?q=).
   The saved order lives only in this browser's localStorage (trd.stack.v1). */
(function(){
  var RM=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  function track(p,t){try{if(window.trdTrack)window.trdTrack(p,t);}catch(e){}}
  function lsGet(k){try{return localStorage.getItem(k);}catch(e){return null;}}
  function lsSet(k,v){try{localStorage.setItem(k,v);return true;}catch(e){return false;}}
  function lsDel(k){try{localStorage.removeItem(k);}catch(e){}}
  /* Translated UI copy from #stk-i18n (JSON). English fallbacks match the live English homepage exactly. */
  var FALLBACK={
    resetLabel:"Reset the tapes to the original order",
    resetText:"reset order",
    tabLabel:"Stack your tapes. Show move up and move down buttons on each tape",
    tabShort:"stack your tapes",
    tabLong:"stack your tapes. drag them into your own order.",
    moveUp:"Move {name} up. Now tape {i} of {n}",
    moveDown:"Move {name} down. Now tape {i} of {n}",
    moved:"{name} moved to {pos} of {len}",
    buttonsOn:"Move buttons on. Use up and down on each tape.",
    buttonsOff:"Move buttons off.",
    resetSay:"Tapes back in the original order.",
    album:"the red pill album",
    tracks:"22 tracks",
    playing:"playing",
    paused:"paused",
    loading:"\u266a loading the lyrics\u2026",
    idle:"lyrics show here as the music plays. every line is a Q drop.",
    qDrop:"Q drop #{d}",
    searchDrops:"search the drops",
    lyricAriaDrop:"Lyric: {line}. Open Q drop {d}.",
    lyricAriaSearch:"Lyric: {line}. Search the drops for this line.",
    enterHint:"tap again to enter the red pill room",
    enterDismiss:"Dismiss this tip"
  };
  var C=(function(){
    var d={},el=document.getElementById('stk-i18n');
    if(el){try{d=JSON.parse(el.textContent)||{};}catch(e){d={};}}
    var o={},k;for(k in FALLBACK)o[k]=(d[k]==null||d[k]==="")?FALLBACK[k]:d[k];
    return o;
  })();
  function fmt(s,v){return String(s).replace(/\{(\w+)\}/g,function(_,k){return v[k]==null?'':v[k];});}

  /* ---------- 1. stackable tapes ---------- */
  (function(){
    var nav=document.querySelector('.tc-tapes'),tcase=nav&&nav.closest('.tcase');
    if(!nav||!tcase||nav.__stk)return; nav.__stk=1;
    var verticalMq=window.matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)');
    function vertical(){return verticalMq.matches&&!!document.getElementById('homepage-vertical-cassettes')&&!!nav.closest('.mk-b .b-unit');}
    var KEY='trd.stack.v1',NUDGE='trd.stk.nudge';
    var DEF=(nav.getAttribute('data-stk-default')||'').split(',').filter(Boolean);
    function id(a){var m=/\bt(\d+)\b/.exec(a.className);return m?'t'+m[1]:'';}
    function list(){return [].filter.call(nav.children,function(e){return e.classList&&e.classList.contains('spine');});}
    function order(){return list().map(id);}
    if(!DEF.length)DEF=order();
    function name(a){var n=a.querySelector('.sp-n');return n?n.textContent.replace(/\s+\d+\s*$/,'').replace(/\s+/g,' ').trim():id(a);}
    function slug(a){var h=a.getAttribute('href')||'',s=h.replace(/[?#].*$/,'').split('/').filter(Boolean),r=s.length?s[s.length-1].replace(/\.html?$/i,''):'home';return String(r).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'unknown';}
    list().forEach(function(a){a.setAttribute('draggable','false');[].forEach.call(a.querySelectorAll('img'),function(i){i.setAttribute('draggable','false');});});
    nav.addEventListener('dragstart',function(e){e.preventDefault();});

    /* live region + the two small controls in the lid */
    var live=document.createElement('p');live.className='stk-sr';live.setAttribute('aria-live','polite');live.setAttribute('role','status');tcase.appendChild(live);
    function say(m){live.textContent='';setTimeout(function(){live.textContent=m;},30);}
    var bar=document.createElement('div');bar.className='stk-bar';
    var ICON='<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M3.5 10V2M1 4.5l2.5-2.5L6 4.5M8.5 2v8M6 7.5l2.5 2.5L11 7.5"/></svg>';
    bar.innerHTML='<button type="button" class="stk-reset" hidden aria-label=""></button>'+
      '<button type="button" class="stk-tab" aria-pressed="false" aria-label="">'+ICON+'<span class="stk-short"></span><span class="stk-long"></span></button>';
    var reset=bar.querySelector('.stk-reset'),tab=bar.querySelector('.stk-tab');
    reset.setAttribute('aria-label',C.resetLabel);reset.textContent=C.resetText;
    tab.setAttribute('aria-label',C.tabLabel);
    tab.querySelector('.stk-short').textContent=C.tabShort;
    tab.querySelector('.stk-long').textContent=C.tabLong;
    tcase.appendChild(bar);
    var ctl=document.createElement('div');ctl.className='stk-ctl';nav.appendChild(ctl);
    var UP='<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M2.5 8L6 4l3.5 4"/></svg>',
        DN='<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M2.5 4L6 8l3.5-4"/></svg>';
    var groups={};
    list().forEach(function(a){
      var g=document.createElement('span');g.className='stk-bg';
      g.innerHTML='<button type="button" class="stk-b up">'+UP+'</button><button type="button" class="stk-b dn">'+DN+'</button>';
      g.setAttribute('data-k',id(a));ctl.appendChild(g);groups[id(a)]=g;
    });
    function arranging(){return tcase.classList.contains('stk-arr');}
    function paintCtl(){
      var L=list(),n=L.length;
      L.forEach(function(a,i){
        var g=groups[id(a)];if(!g)return;ctl.appendChild(g);
        g.style.top=(a.offsetTop+2)+'px';g.style.height=(a.offsetHeight-4)+'px';
        if(vertical()){
          var ar=a.getBoundingClientRect(),cr=ctl.getBoundingClientRect();
          var sc=ctl.offsetWidth&&cr.width?cr.width/ctl.offsetWidth:1;
          var rtl=document.documentElement.dir==='rtl';
          g.style.setProperty('--ctl-x',((rtl?ar.left-cr.left:ar.right-cr.left)/sc+(rtl?6:-60))+'px');
          g.style.setProperty('--ctl-y',((ar.top+ar.height/2-cr.top)/sc-15)+'px');
        }
        var up=g.querySelector('.up'),dn=g.querySelector('.dn'),nm=name(a);
        up.setAttribute('aria-label',fmt(C.moveUp,{name:nm,i:i+1,n:n}));
        dn.setAttribute('aria-label',fmt(C.moveDown,{name:nm,i:i+1,n:n}));
        up.disabled=i===0;dn.disabled=i===n-1;
      });
      var custom=order().join()!==DEF.join();reset.hidden=!custom;
    }
    function persist(){var o=order();if(o.join()===DEF.join())lsDel(KEY);else lsSet(KEY,JSON.stringify(o));}

    /* move one tape to a new place (everything else slides, never jumps) */
    function place(a,to,animate){
      var L=list(),from=L.indexOf(a);if(to<0||to>=L.length||to===from)return false;
      var before=new Map();L.forEach(function(e){if(e!==a)before.set(e,e.getBoundingClientRect().top);});
      var ref=L.filter(function(e){return e!==a;})[to]||null;
      if(ref)nav.insertBefore(a,ref);else nav.insertBefore(a,ctl);
      if(animate&&!RM&&a.animate)before.forEach(function(top,e){var d=top-e.getBoundingClientRect().top;if(d)e.animate({translate:['0 '+d+'px','0 0']},{duration:170,easing:'ease'});});
      return true;
    }
    function commit(a,startOrder){
      var o=order();if(o.join()===startOrder.join())return;
      persist();paintCtl();
      var pos=o.indexOf(id(a)),s=slug(a);
      say(fmt(C.moved,{name:name(a),pos:pos+1,len:o.length}));
      track('stack/place/'+s+'/'+(pos+1),'Stack: '+s+' placed at '+(pos+1));
      if(pos===0)track('stack/top/'+s,'Stack: '+s+' moved to the top');
      nudged=true;
    }

    /* drag: mouse after a 5px pull, touch after a short press-and-hold (so normal scrolling and taps still work).
       While dragging, only transforms move (the DOM order changes once, on drop), so the browser keeps tracking the finger. */
    var drag=null,suppress=0,clientY=0,clientX=0,raf=0,root=document.documentElement;
    function pageY(){return clientY+(window.scrollY||window.pageYOffset||0);}
    function apply(){
      if(!drag||!drag.on)return;var d=drag,dy=pageY()-d.py0;
      if(d.vertical){
        var dx=clientX-d.x0;
        d.a.style.setProperty('--vdx',(dx/d.scale)+'px');
        d.a.style.setProperty('--vdy',(dy/d.scale)+'px');
        var start=d.slots[d.i0],vx=start.x+dx,vy=start.y+dy,vt=d.i0,vb=Infinity;
        d.slots.forEach(function(q,j){
          var dist=Math.pow((q.x-vx)*1.8,2)+Math.pow(q.y-vy,2);
          if(dist<vb){vb=dist;vt=j;}
        });
        if(vt===d.v)return;d.v=vt;
        d.L.forEach(function(e,j){
          if(j===d.i0)return;
          var ni=j;if(d.i0<vt&&j>d.i0&&j<=vt)ni=j-1;else if(vt<d.i0&&j>=vt&&j<d.i0)ni=j+1;
          e.style.translate=ni!==j?((d.slots[ni].x-d.slots[j].x)/d.scale+'px '+(d.slots[ni].y-d.slots[j].y)/d.scale+'px'):'';
        });
        return;
      }
      d.a.style.transform='translateX(calc(var(--off) + 12px)) translateY('+dy+'px) scale(1.03)';
      var c=d.tops[d.i0]+d.hs[d.i0]/2+dy,v=0,best=1e9,k;
      for(k=0;k<d.tops.length;k++){var m=Math.abs(d.tops[k]+d.hs[k]/2-c);if(m<best){best=m;v=k;}}
      if(v===d.v)return;d.v=v;
      d.L.forEach(function(e,j){
        if(j===d.i0)return;
        var ni=j;if(d.i0<v&&j>d.i0&&j<=v)ni=j-1;else if(v<d.i0&&j>=v&&j<d.i0)ni=j+1;
        var delta=d.tops[ni]-d.tops[j];e.style.translate=delta?('0 '+delta+'px'):'';
      });
    }
    function loop(){
      if(!drag||!drag.on){raf=0;return;}
      var h=window.innerHeight,s=0;if(clientY<64)s=-12;else if(clientY>h-64)s=12;
      if(s){window.scrollBy(0,s);apply();}
      raf=requestAnimationFrame(loop);
    }
    function begin(){
      var d=drag,a=d.a;d.on=true;d.L=list();d.i0=d.L.indexOf(a);d.v=d.i0;
      d.vertical=vertical();d.x0=clientX;
      var nr=nav.getBoundingClientRect();d.scale=nav.offsetWidth&&nr.width?nr.width/nav.offsetWidth:1;
      d.slots=d.L.map(function(e){var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2+(window.scrollY||0)};});
      d.tops=d.L.map(function(e){return e.offsetTop;});d.hs=d.L.map(function(e){return e.offsetHeight;});d.py0=pageY();
      try{a.setPointerCapture(d.id);}catch(e){}
      a.style.transition='none';a.classList.add('stk-lift');tcase.classList.add('stk-dragging');root.classList.add('stk-drag');
      if(navigator.vibrate&&d.type!=='mouse')try{navigator.vibrate(12);}catch(e){}
      if(!raf)raf=requestAnimationFrame(loop);
      apply();
    }
    function finish(){
      if(!drag)return;var d=drag;drag=null;clearTimeout(d.timer);
      if(!d.on)return;
      var a=d.a;try{a.releasePointerCapture(d.id);}catch(e){}
      /* the one real reorder: remember where everything is on screen, set the DOM order, then glide each tape from there */
      if(d.vertical){
        var beforeVertical=d.L.map(function(e){return e.getBoundingClientRect();});
        var restVertical=d.L.filter(function(e){return e!==a;});restVertical.splice(d.v,0,a);
        d.L.forEach(function(e){e.style.translate='';});
        a.style.removeProperty('--vdx');a.style.removeProperty('--vdy');
        a.style.transform='';a.classList.remove('stk-lift');
        restVertical.forEach(function(e){nav.insertBefore(e,ctl);});
        d.L.forEach(function(e,j){
          var now=e.getBoundingClientRect(),before=beforeVertical[j];
          var gx=(before.left-now.left)/d.scale,gy=(before.top-now.top)/d.scale;
          if(!RM&&e.animate&&(Math.abs(gx)>.5||Math.abs(gy)>.5))e.animate({translate:[gx+'px '+gy+'px','0 0']},{duration:180,easing:'ease'});
        });
        a.style.transition='';
        tcase.classList.remove('stk-dragging');root.classList.remove('stk-drag');
        suppress=Date.now()+450;commit(a,d.start);paintCtl();return;
      }
      var vis=d.L.map(function(e){return e.getBoundingClientRect().top;});
      var rest=d.L.filter(function(e){return e!==a;});rest.splice(d.v,0,a);
      d.L.forEach(function(e){e.style.translate='';});
      a.style.transform='';a.style.transition='none';
      rest.forEach(function(e){nav.insertBefore(e,ctl);});
      var ai=d.L.indexOf(a),aTop=a.getBoundingClientRect().top;
      d.L.forEach(function(e,j){
        if(e===a)return;var dl=vis[j]-e.getBoundingClientRect().top;
        if(dl&&!RM&&e.animate)e.animate({translate:['0 '+dl+'px','0 0']},{duration:180,easing:'ease'});
      });
      var off=vis[ai]-aTop;
      if(!RM&&off){a.style.transform='translateX(calc(var(--off) + 12px)) translateY('+off+'px) scale(1.03)';void a.offsetWidth;}
      a.style.transition='';a.style.transform='';a.classList.remove('stk-lift');
      tcase.classList.remove('stk-dragging');root.classList.remove('stk-drag');
      suppress=Date.now()+450;commit(a,d.start);
    }
    nav.addEventListener('pointerdown',function(e){
      if(e.pointerType==='mouse'&&e.button!==0)return;
      var a=e.target.closest&&e.target.closest('.spine');if(!a||a.parentNode!==nav||drag)return;
      clientY=e.clientY;clientX=e.clientX;
      drag={a:a,id:e.pointerId,x:e.clientX,y:e.clientY,type:e.pointerType,on:false,start:order(),timer:0};
      if(e.pointerType!=='mouse')drag.timer=setTimeout(function(){if(drag&&!drag.on)begin();},380);
    });
    nav.addEventListener('pointermove',function(e){
      if(!drag||e.pointerId!==drag.id)return;clientY=e.clientY;clientX=e.clientX;
      if(!drag.on){
        var dist=Math.max(Math.abs(e.clientX-drag.x),Math.abs(e.clientY-drag.y));
        if(drag.type==='mouse'){if(dist>5)begin();}
        else if(dist>9){clearTimeout(drag.timer);drag=null;}
        return;
      }
      e.preventDefault();apply();
    });
    nav.addEventListener('pointerup',function(e){if(drag&&e.pointerId===drag.id)finish();});
    nav.addEventListener('pointercancel',function(e){if(drag&&e.pointerId===drag.id)finish();});
    nav.addEventListener('lostpointercapture',function(){if(drag&&drag.on)finish();});
    nav.addEventListener('touchmove',function(e){if(drag&&drag.on&&e.cancelable)e.preventDefault();},{passive:false});
    nav.addEventListener('contextmenu',function(e){if(drag&&(drag.on||drag.type!=='mouse'))e.preventDefault();});
    nav.addEventListener('click',function(e){
      if(Date.now()<suppress||(arranging()&&e.target.closest&&e.target.closest('.spine'))){e.preventDefault();e.stopPropagation();}
    },true);

    /* keyboard: Alt + Up / Down on a focused tape moves it */
    nav.addEventListener('keydown',function(e){
      if(!e.altKey||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;
      var a=e.target.closest&&e.target.closest('.spine');if(!a||a.parentNode!==nav)return;
      e.preventDefault();var start=order();
      if(place(a,list().indexOf(a)+(e.key==='ArrowUp'?-1:1),true)){commit(a,start);a.focus();}
    });
    /* the buttons */
    ctl.addEventListener('click',function(e){
      var b=e.target.closest&&e.target.closest('.stk-b');if(!b||b.disabled)return;
      var k=b.parentNode.getAttribute('data-k'),a=list().filter(function(x){return id(x)===k;})[0];if(!a)return;
      var up=b.classList.contains('up'),start=order();
      if(place(a,list().indexOf(a)+(up?-1:1),true)){
        commit(a,start);
        var g=groups[k],t=g.querySelector(up?'.up':'.dn');if(t.disabled)t=g.querySelector(up?'.dn':'.up');t.focus();
      }
    });
    tab.addEventListener('click',function(){
      var on=!arranging();tcase.classList.toggle('stk-arr',on);tab.setAttribute('aria-pressed',on?'true':'false');
      bar.classList.remove('stk-hot');
      if(on){paintCtl();track('stack/tab-open','Stack: tab opened (move buttons on)');say(C.buttonsOn);}
      else say(C.buttonsOff);
      nudged=true;
    });
    reset.addEventListener('click',function(){
      var by={};list().forEach(function(a){by[id(a)]=a;});
      var before=new Map();list().forEach(function(e){before.set(e,e.getBoundingClientRect().top);});
      DEF.forEach(function(k){if(by[k])nav.insertBefore(by[k],ctl);});
      if(!RM&&nav.animate)before.forEach(function(top,e){var d=top-e.getBoundingClientRect().top;if(d&&e.animate)e.animate({translate:['0 '+d+'px','0 0']},{duration:200,easing:'ease'});});
      persist();paintCtl();say(C.resetSay);track('stack/reset','Stack: order reset');
    });
    if(verticalMq.addEventListener)verticalMq.addEventListener('change',function(){requestAnimationFrame(paintCtl);});
    window.addEventListener('resize',function(){if(vertical())paintCtl();});
    paintCtl();
    if(window.ResizeObserver){try{new ResizeObserver(function(){paintCtl();}).observe(nav);}catch(e){}}
    else window.addEventListener('resize',paintCtl);

    /* first visit: the first tape nudges and settles, and the tab says what it is for */
    var nudged=false;
    function nudge(){
      if(nudged||lsGet(NUDGE))return;if(!lsSet(NUDGE,'1'))return;
      var a=list()[0];if(!a)return;
      bar.classList.add('stk-hot');track('hint/stack-shown','Hint: stack your tapes (nudge + tab)');
      if(!RM&&a.animate)a.animate([
        {translate:'0 0',scale:'1'},{translate:'16px -7px',scale:'1.03',offset:.28},{translate:'16px 5px',scale:'1.03',offset:.62},{translate:'-3px 0',scale:'1',offset:.84},{translate:'0 0',scale:'1'}
      ],{duration:1300,easing:'ease-in-out'});
      setTimeout(function(){bar.classList.remove('stk-hot');},8000);
    }
    if(!lsGet(NUDGE))setTimeout(nudge,3600);
  })();

  /* ---------- 2. press-play welcome (first visit only, never autoplays) ---------- */
  (function(){
    var deck=document.querySelector('[data-trd-pod-door]'),bay=deck&&deck.closest('.b-bay1'),tip=document.getElementById('stk-tip');
    if(!deck||!bay||!tip||tip.__stk)return;tip.__stk=1;
    var KEY='trd.stk.tip';if(lsGet(KEY))return;
    try{if(window.trdPod&&window.trdPod.state().started)return;}catch(e){}
    var shown=false,timer=0,x=tip.querySelector('.stk-tip-x');
    function place(){var k=deck.querySelector('.deck-keys');if(!k)return;var kr=k.getBoundingClientRect(),br=bay.getBoundingClientRect();tip.style.top=Math.max(4,kr.top-br.top-tip.offsetHeight-(window.matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)').matches?24:14))+'px';var pm=window.matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)').matches;if(pm){tip.style.setProperty('--player-hint-x',((kr.left+kr.width/2-br.left))+'px');}else{tip.style.removeProperty('--player-hint-x');}}
    function hide(){
      if(!shown)return;shown=false;clearTimeout(timer);tip.classList.remove('on');deck.classList.remove('stk-glow');
      setTimeout(function(){tip.hidden=true;},520);
    }
    function show(){
      if(window.trdPod&&window.trdPod.state().started)return;
      if(!lsSet(KEY,'1'))return;
      tip.hidden=false;place();shown=true;deck.classList.add('stk-glow');
      requestAnimationFrame(function(){requestAnimationFrame(function(){tip.classList.add('on');});});
      track('hint/play-shown','Hint: press play callout shown');
      timer=setTimeout(hide,18000);
    }
    x.addEventListener('click',function(){track('hint/play-dismiss','Hint: press play callout dismissed');hide();});
    /* a press counts when the album starts while the callout is up (whichever way it was pressed) */
    document.addEventListener('trdpod:state',function(e){if(shown&&e.detail&&e.detail.started){track('hint/play-press','Hint: PRESS PLAY tapped while the callout was up');hide();}});
    window.addEventListener('resize',function(){if(shown)place();});
    setTimeout(show,1100);
  })();

  /* ---------- 3. live lyric line under the deck ---------- */
  (function(){
    var box=document.getElementById('stk-lyric');if(!box||box.__stk)return;box.__stk=1;
    var K=box.querySelector('.stk-ly-k b'),S=box.querySelector('.stk-ly-k i'),
        A=box.querySelector('a.stk-ly-a'),P=box.querySelector('p.stk-ly-a'),
        AT=A.querySelector('.stk-ly-t'),GO=A.querySelector('.stk-ly-go span'),PT=P.querySelector('.stk-ly-t');
    var IDLE=C.idle;
    var data=null,loading=false,lastKey='';
    function load(){if(data||loading)return;loading=true;
      fetch('/data/album/lyric-drops.json').then(function(r){return r.json();}).then(function(j){data=j;loading=false;paint(window.trdPod&&window.trdPod.state());}).catch(function(){loading=false;});}
    function pad(n){return n<10?'0'+n:''+n;}
    function idle(k,s,t){K.textContent=k;S.textContent=s;box.classList.remove('is-on');A.hidden=true;P.hidden=false;if(PT.textContent!==t)PT.textContent=t;lastKey='';}
    function paint(st){
      if(!st||st.src!=='album'||!st.started){idle(C.album,C.tracks,IDLE);return;}
      load();
      var n=st.i+1,L=data&&data[String(n)];
      K.textContent=pad(n)+' \u00b7 '+(st.title||'');S.textContent=st.playing?C.playing:C.paused;box.classList.toggle('is-on',!!st.playing);
      if(!L){P.hidden=false;A.hidden=true;PT.textContent=C.loading;return;}
      var t=(st.t||0)+0.08,idx=-1,i;for(i=0;i<L.length;i++){if(t>=L[i][0])idx=i;else break;}
      var key=n+':'+idx;if(key===lastKey)return;lastKey=key;
      var row=idx>=0?L[idx]:null;
      if(!row||!row[2]){A.hidden=true;P.hidden=false;PT.textContent='\u266a';PT.style.animation='none';void PT.offsetWidth;PT.style.animation='';return;}
      var d=row[3],href=d?'/drops/'+d+'/':'/ledger.html?q='+encodeURIComponent(row[2]);
      P.hidden=true;A.hidden=false;AT.textContent=row[2];
      A.setAttribute('href',href);A.setAttribute('data-d',d||'');
      GO.textContent=d?fmt(C.qDrop,{d:d}):C.searchDrops;
      A.setAttribute('aria-label',d?fmt(C.lyricAriaDrop,{line:row[2],d:d}):fmt(C.lyricAriaSearch,{line:row[2]}));
      AT.style.animation='none';void AT.offsetWidth;AT.style.animation='';
    }
    A.addEventListener('click',function(){track(A.getAttribute('data-d')?'click/lyric-drop':'click/lyric-search',A.getAttribute('data-d')?'Homepage lyric line: opened its Q drop':'Homepage lyric line: searched the drops');});
    document.addEventListener('trdpod:state',function(e){paint(e.detail);});
    document.addEventListener('trdpod:repaint',function(){paint(window.trdPod&&window.trdPod.state());});
    paint(window.trdPod&&window.trdPod.state());
  })();

  /* ---------- 4. after play starts: hint that a second tap on the Walkman enters the Red Pill Room ---------- */
  (function(){
    var deck=document.querySelector('[data-trd-pod-door]'),bay=deck&&deck.closest('.b-bay1');
    if(!deck||!bay)return;
    var tip=document.getElementById('stk-enter');
    if(!tip){
      tip=document.createElement('div');
      tip.className='stk-tip stk-enter';tip.id='stk-enter';tip.setAttribute('role','note');tip.hidden=true;
      var kicker='TRD \u00b7 side A', welcome=document.getElementById('stk-tip');
      if(welcome){var k=welcome.querySelector('.stk-tip-k');if(k)kicker=k.innerHTML;}
      tip.innerHTML='<span class="stk-tip-k">'+kicker+'</span><p></p><button type="button" class="stk-tip-x" aria-label="">&times;</button>';
      tip.querySelector('p').textContent=C.enterHint;
      tip.querySelector('.stk-tip-x').setAttribute('aria-label',C.enterDismiss);
      if(welcome&&welcome.parentNode)welcome.parentNode.insertBefore(tip,welcome.nextSibling);
      else bay.appendChild(tip);
    }else{
      var p=tip.querySelector('p'); if(p&&C.enterHint)p.textContent=C.enterHint;
    }
    if(tip.__stk)return;tip.__stk=1;
    var shown=false,timer=0,x=tip.querySelector('.stk-tip-x'),armed=true;
    function check(){try{if(window.trdPod&&window.trdPod.state().started)armed=false;}catch(e){}}
    check();
    if(!window.trdPod)document.addEventListener('DOMContentLoaded',check);
    function place(){var k=deck.querySelector('.deck-keys');if(!k)return;var kr=k.getBoundingClientRect(),br=bay.getBoundingClientRect();tip.style.top=Math.max(4,kr.top-br.top-tip.offsetHeight-(window.matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)').matches?24:14))+'px';var pm=window.matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)').matches;if(pm){tip.style.setProperty('--player-hint-x',((kr.left+kr.width/2-br.left))+'px');}else{tip.style.removeProperty('--player-hint-x');}}
    function hide(){
      if(!shown)return;shown=false;clearTimeout(timer);tip.classList.remove('on');
      setTimeout(function(){if(!shown)tip.hidden=true;},520);
    }
    function show(){
      if(shown)return;
      var welcome=document.getElementById('stk-tip');
      if(welcome&&!welcome.hidden){welcome.classList.remove('on');welcome.hidden=true;deck.classList.remove('stk-glow');}
      tip.hidden=false;place();shown=true;
      requestAnimationFrame(function(){requestAnimationFrame(function(){tip.classList.add('on');});});
      track('hint/enter-shown','Hint: tap again to enter the Red Pill Room');
      timer=setTimeout(hide,16000);
    }
    window.__trdShowEnterHint=show;
    if(x)x.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();track('hint/enter-dismiss','Hint: enter Red Pill Room callout dismissed');hide();});
    document.addEventListener('trdpod:state',function(e){if(armed&&e.detail&&e.detail.started){armed=false;show();}});
    window.addEventListener('resize',function(){if(shown)place();});
  })();

})();
