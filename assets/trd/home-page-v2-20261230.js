/* desktop: size the deck column so its dark bay is exactly cassette-shaped (100.4 x 63.8), filled edge to edge */
(function(){
  var mq=window.matchMedia('(min-width:900px) and (min-height:500px)');
  var ROOM_H=516; /* stage height at 1280x720, the shortest screen the room is laid out for unscaled */
  function fitRoom(){var de=document.documentElement,stage=document.querySelector('.stage');
    de.classList.remove('trd-rz');de.style.removeProperty('--rz');if(stage)stage.style.removeProperty('height');
    if(!stage||!mq.matches)return;
    var H=window.innerHeight,z=1;
    /* the room is exactly the rest of the first screen (the Support section and footer sit below it) */
    function fill(){var t=stage.getBoundingClientRect().top+(window.scrollY||0);stage.style.height=Math.max(0,(H-t)/z)+'px';}
    fill();
    for(var i=0;i<3;i++){ /* the header can unwrap once scaled, so settle in a couple of passes */
      var sh=stage.getBoundingClientRect().height/z, head=H/z-sh, nz=Math.min(1,Math.floor(H/(head+ROOM_H)*1000)/1000);
      if(i===0&&sh>=ROOM_H-0.5)return; if(Math.abs(nz-z)<0.002)break; z=nz;
      de.style.setProperty('--rz',String(z));de.classList.add('trd-rz');fill();}
  }
  function size(){var top=document.querySelector('.top'),deck=document.querySelector('.deck'),well=deck&&deck.querySelector('.deck-well');
    if(!top||!well)return; if(!mq.matches){top.style.removeProperty('--deckw');return;}
    if(top.hasAttribute('data-deckfit')){deck.style.removeProperty('width');deck.style.removeProperty('justify-self');top.removeAttribute('data-deckfit');} /* re-measure unscaled so a taller window grows it back */
    var cs=getComputedStyle(well),ph=parseFloat(cs.paddingTop)+parseFloat(cs.paddingBottom),pw=parseFloat(cs.paddingLeft)+parseFloat(cs.paddingRight);
    var h=well.clientHeight-ph, chrome=deck.offsetWidth-well.clientWidth+pw;
    var w=Math.round(h*1.5106+chrome), max=Math.round(top.clientWidth*.56);
    top.style.setProperty('--deckw',Math.min(w,max)+'px');
    /* short laptop screens (e.g. 1280x720): the deck is taller than its row and ran into the tape stacks,
       covering PRESS PLAY. Scale the whole deck down proportionally, centred in its own column (the column,
       the welcome text and the stacks keep their widths), so it may spill at most (gap - 8px) above and
       below its row: never under the book band, never touching a tape. No-op wherever it already fits. */
    var hall=top.parentNode,stage=hall&&hall.parentNode,gap=parseFloat(getComputedStyle(hall).rowGap)||0,
        pad=stage?parseFloat(getComputedStyle(stage).paddingTop)||0:0,slack=Math.max(0,Math.min(gap,pad)-8),
        wi=well.clientHeight-ph,vchrome=deck.offsetHeight-wi,dch=deck.offsetWidth-well.clientWidth+pw,
        fit=Math.floor((top.clientHeight+2*slack-vchrome)*1.5106+dch);
    if(deck.offsetHeight>top.clientHeight+2*slack&&fit<deck.offsetWidth){
      deck.style.width=Math.max(0,fit)+'px';deck.style.justifySelf='center';top.setAttribute('data-deckfit','');}
  }
  /* on resize, start over from the unsized column (same two passes as a fresh load), so the deck matches a fresh load at the new size */
  function resize(){var top=document.querySelector('.top'),deck=document.querySelector('.deck');if(top){top.style.removeProperty('--deckw');top.removeAttribute('data-deckfit');}
    if(deck){deck.style.removeProperty('width');deck.style.removeProperty('justify-self');}fitRoom();size();size();}
  fitRoom(); size(); var t; window.addEventListener('resize',function(){clearTimeout(t);t=setTimeout(resize,100);});
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){ /* header height depends on the web fonts */
    var de=document.documentElement,was=de.classList.contains('trd-rz');fitRoom();if(was||de.classList.contains('trd-rz'))resize();else size();});
})();
/* the suggestion line in the desktop band opens the same card as the corner box */
[].forEach.call(document.querySelectorAll('[data-sug]'),function(b){b.addEventListener('click',function(e){if(window.trdSuggest)window.trdSuggest.open(e);});});
/* The Red Pill Album is a cassette in a tape deck. First press: start the album; the cassette lifts out
   and flies to the floating player's spot, then the album page opens. After that the deck shows what is
   playing (reels turn, PLAY lit) and simply opens the album page. Without the player script it is a plain link. */
(function(){
  /* duckpod.js is deferred (since 21 Nov), so wait for it: without this the deck was only a plain link to album.html */
  function init(){
  var deck=document.querySelector('[data-trd-pod-door]'); if(!deck||!window.trdPod)return;
  var cas=document.getElementById('podCas')||deck.querySelector('.cas'), meta=cas.querySelector('.cas-meta');
  function paint(st){
    var live=!!(st&&st.started);
    deck.classList.toggle('is-live',live); deck.classList.toggle('is-playing',live&&!!st.playing);
    if(!live){meta.textContent='Side A \u00b7 22 tracks';deck.setAttribute('aria-label','The Red Pill Album, 22 tracks. Press play to start the album');return;}
    var line=(st.playing?'Now playing':'Paused')+' \u00b7 '+(st.i+1)+'/22 \u00b7 '+st.title;
    if(meta.textContent!==line)meta.textContent=line;
    deck.setAttribute('aria-label',(st.playing?'Now playing: ':'Paused: ')+st.title+'. Open The Red Pill Album');
  }
  deck.addEventListener('click',function(e){
    if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();
    /* PRESS PLAY / Open player keeps its own path. The Walkman picture starts the album on the first tap and enters the Red Pill Room on the second. */
    if(e.target.closest&&e.target.closest('.key-play')){deckPlay();return;}
    if(window.trdPod&&window.trdPod.state().started){deckEnter();return;}
    deckStart();
  });
  function deckStart(){
    deck.setAttribute('data-noface','');if(window.__trdClearFace)window.__trdClearFace(deck);
    if(window.trdPod.state().started)return;
    if(window.trdTrack)window.trdTrack('click/album-play','Homepage: Walkman tap starts The Red Pill Album');
    window.trdPod.play(); /* inside the tap, so iOS allows it */
    if(window.trdPod.refresh)window.trdPod.refresh();
  }
  function deckEnter(){
    var href=deck.getAttribute('href'); if(!href)return;
    if(window.trdTrack)window.trdTrack('click/album-enter','Homepage: Walkman tap enters the Red Pill Room');
    if(window.trdPod&&window.trdPod.navigate)window.trdPod.navigate(deck.href);
    else location.href=href;
  }
  /* PRESS PLAY: the first press starts the album and the cassette flies out of the Walkman into the iPod player
     (with its pulsing red pill, upper right, to shrink it to the floating pill). The page stays put. After that,
     OPEN PLAYER brings the iPod player back up (out of the pill or the strip). The J-card face still opens album.html. */
  function deckPlay(){
    deck.setAttribute('data-noface','');if(window.__trdClearFace)window.__trdClearFace(deck);  /* no J-card over the player */
    if(window.trdPod.state().started){
      if(window.trdPod.view()!=='full')window.trdPod.view('full',true);
      else{var dk=document.querySelector('#trd-pod .tp-dock');if(dk&&dk.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)dk.animate([{transform:'none'},{transform:'translateY(-8px) scale(1.03)'},{transform:'none'}],{duration:420,easing:'ease-out'});}
      return;
    }
    if(window.trdTrack)window.trdTrack('click/album-play','Homepage: PRESS PLAY on The Red Pill Album');
    window.trdPod.launchFrom(cas,null,'full');
  }
  window.__trdDeckPlay=deckPlay;
  window.__trdDeckDoor=function(){if(window.trdPod&&window.trdPod.state().started)deckEnter();else deckStart();};
  document.addEventListener('trdpod:state',function(e){paint(e.detail);});
  document.addEventListener('trdpod:repaint',function(){paint(window.trdPod.state());});
  paint(window.trdPod.state());
  }
  if(window.trdPod)init();else document.addEventListener('DOMContentLoaded',init);
})();
/* upright Norelco faces: ONE #trd-face-portal on body (never reparent in-spine faces).
   Desktop (fine pointer): one card at a time, tied to the spine under the cursor. A short intent delay before a
   card appears, so sweeping across the stacks never flashes cards; moving onto another spine clears the old card
   at once (no fade-out, no overlap). The card stays while the pointer is on its spine or on the card itself (a short
   grace lets the pointer cross the gap), and clicking the card does what clicking its spine does. The badge on the
   card says so ("Click to enter" / "Tap to enter"; the deck says what it does). */
(function(){
  var MARGIN=12,GAP=18,BADGE=16,INTENT=100,GRACE=150;
  var fine=window.matchMedia('(hover:hover) and (pointer:fine)');
  var byHost=new WeakMap();
  var activeHost=null,overHost=null,overCard=false,showT=null,hideT=null,loadT=null;
  var portal=document.getElementById('trd-face-portal');
  if(!portal){
    portal=document.createElement('button');
    portal.id='trd-face-portal';
    portal.type='button';
    portal.setAttribute('aria-hidden','true');
    portal.tabIndex=-1;
    var img=document.createElement('img');
    img.alt='';
    img.decoding='async';
    portal.appendChild(img);
    var bd=document.createElement('span');
    bd.className='tfp-badge';
    bd.innerHTML='<span class="tfp-bt">Click to enter</span><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 12h14M13 6l6 6-6 6"/></svg>';
    portal.appendChild(bd);
    document.body.appendChild(portal);
  }
  var portalImg=portal.querySelector('img'),badgeT=portal.querySelector('.tfp-bt');

  function faceFor(host){
    if(!host)return null;
    var f=byHost.get(host);
    if(f&&f.isConnected)return f;
    f=host.querySelector('.spine-face');
    if(f)byHost.set(host,f);
    return f||null;
  }
  function srcFor(host){
    var face=faceFor(host);
    if(!face)return '';
    var im=face.querySelector('img');
    return im?(im.currentSrc||im.src||im.getAttribute('data-src')||''):'';
  }
  /* the badge says exactly what a click / tap on the card does (see go() below) */
  function badgeFor(host){
    var w=fine.matches?'Click':'Tap';
    if(host.classList.contains('deck')){
      var st=null;try{st=window.trdPod&&window.trdPod.state();}catch(e){}
      return st&&st.started?w+' to open album':w+' to play';
    }
    return w+' to enter';
  }
  function clearTimers(){clearTimeout(showT);clearTimeout(hideT);clearTimeout(loadT);showT=hideT=loadT=null;}
  function hidePortal(){
    clearTimers();
    portal.classList.remove('is-on','is-open','is-deck','is-wide');
    portal.style.left='';portal.style.top='';portal.style.width='';portal.style.removeProperty('--tfp-bridge');
    portal._trdHost=null;
    activeHost=null;overCard=false;
  }
  function layout(host){
    if(!host)return;
    var vw=window.innerWidth||document.documentElement.clientWidth;
    var vh=window.innerHeight||document.documentElement.clientHeight;
    var hr=host.getBoundingClientRect();
    var mob=window.matchMedia('(max-width:720px), (hover:none), (pointer:coarse)').matches;
    var pc=window.matchMedia('(min-width:900px) and (min-height:500px)').matches;
    var isDeck=host.classList.contains('deck');
    var isWide=host.hasAttribute('data-face-wide');
    var fw=isWide?(pc?270:(mob?236:Math.min(250,Math.round(vw*0.62)))):(pc?(isDeck?270:230):(mob?(isDeck?180:168):Math.min(200, Math.round(vw*0.44))));
    var fh=isWide?Math.round(fw*941/1672):Math.round(fw*109/70);
    var left=hr.left+hr.width/2-fw/2;
    var top=hr.top-fh-GAP;                       /* the badge hangs into this gap, just above the spine */
    if(top<MARGIN){
      top=Math.min(hr.bottom+10, vh-fh-MARGIN-BADGE);
      if(top+fh>vh-MARGIN-BADGE) top=MARGIN;
    }
    if(left<MARGIN)left=MARGIN;
    if(left+fw>vw-MARGIN)left=vw-MARGIN-fw;
    if(top+fh>vh-MARGIN-BADGE)top=Math.max(MARGIN, vh-MARGIN-BADGE-fh);
    portal.style.width=fw+'px';
    portal.style.left=Math.round(left)+'px';
    portal.style.top=Math.round(top)+'px';
    var br=hr.top-(Math.round(top)+fh);          /* gap down to the spine (only when the card sits above it) */
    portal.style.setProperty('--tfp-bridge',(br>0&&br<80?Math.ceil(br)+4:0)+'px');
    portal.classList.toggle('is-deck', isDeck);
    portal.classList.toggle('is-wide', isWide);
  }
  function reveal(host){
    if(activeHost!==host)return;
    clearTimeout(loadT);loadT=null;
    badgeT.textContent=badgeFor(host);
    layout(host);
    portal.classList.add('is-on');
    portal.classList.toggle('is-open',host.classList.contains('is-face-open'));
    requestAnimationFrame(function(){if(activeHost===host)layout(host);});
  }
  function placeFace(host){
    if(!host||host.hasAttribute('data-noface'))return;
    var src=srcFor(host);
    if(!src)return;
    clearTimeout(showT);showT=null;clearTimeout(hideT);hideT=null;
    if(activeHost&&activeHost!==host)hidePortal();
    activeHost=host;
    portal._trdHost=host;
    var faceEl=faceFor(host),im=faceEl&&faceEl.querySelector('img');var ds=im&&im.getAttribute('data-srcset'),sz=im&&im.getAttribute('sizes');if(sz)portalImg.sizes=sz;else portalImg.removeAttribute('sizes');if(ds)portalImg.srcset=ds;else portalImg.removeAttribute('srcset');if(portalImg.getAttribute('src')!==src)portalImg.src=src;
    /* no half-painted card: show it once its face image is ready (or after 400ms at the latest) */
    if(portalImg.complete&&portalImg.naturalWidth)reveal(host);
    else{
      portalImg.onload=function(){reveal(host)};
      clearTimeout(loadT);loadT=setTimeout(function(){reveal(host)},400);
    }
  }
  function onLeave(host){
    if(host && activeHost && host!==activeHost)return;
    hidePortal();
  }
  function maybeHide(){
    clearTimeout(hideT);
    hideT=setTimeout(function(){hideT=null;if(!overCard&&(!activeHost||overHost!==activeHost))hidePortal();},GRACE);
  }
  /* desktop pointer: intent delay in, instant swap between spines, grace out */
  function enter(host){
    overHost=host;
    clearTimeout(hideT);hideT=null;
    if(activeHost===host)return;                 /* back from its own card: keep it */
    if(activeHost)hidePortal();                  /* another spine: the old card clears at once */
    clearTimeout(showT);
    var fEl=faceFor(host),fim=fEl&&fEl.querySelector('img');if(fim){var fds=fim.getAttribute('data-srcset');if(fds&&!fim.getAttribute('srcset'))fim.setAttribute('srcset',fds);if(!fim.getAttribute('src')&&fim.getAttribute('data-src'))fim.src=fim.getAttribute('data-src');}showT=setTimeout(function(){showT=null;if(overHost===host)placeFace(host);},INTENT);
  }
  function leave(host){
    if(overHost===host)overHost=null;
    if(!activeHost){clearTimeout(showT);showT=null;return;}
    if(activeHost===host)maybeHide();
  }
  function bind(){
    document.querySelectorAll('a.spine, a.deck').forEach(function(el){
      var f=el.querySelector('.spine-face'); if(f)byHost.set(el,f);
      el.addEventListener('mouseenter',function(){if(fine.matches)enter(el)});
      el.addEventListener('mouseleave',function(){el.removeAttribute('data-noface');if(fine.matches)leave(el)});
      el.addEventListener('focus',function(){placeFace(el)});
      el.addEventListener('blur',function(){if(el.classList.contains('is-face-open'))return;if(activeHost===el&&!overCard&&overHost!==el)hidePortal();});
    });
    portal.addEventListener('mouseenter',function(){if(!fine.matches||!activeHost)return;overCard=true;clearTimeout(hideT);hideT=null;});
    portal.addEventListener('mouseleave',function(){if(!fine.matches)return;overCard=false;maybeHide();});
    /* pointer leaves the window: nothing stays behind */
    document.documentElement.addEventListener('mouseleave',function(){if(fine.matches){overHost=null;overCard=false;hidePortal();}});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bind);
  else bind();
  window.addEventListener('resize',function(){
    if(activeHost)layout(activeHost);
  });
  window.__trdClampFace=placeFace;
  window.__trdClearFace=onLeave;
  window.__trdFaceFor=function(host){
    /* click handler expects a face node with _trdHost: the portal whenever it belongs to this host */
    if(portal._trdHost && (!host || portal._trdHost===host))return portal;
    return faceFor(host);
  };
  window.__trdFacePortal=portal;
})();
/* faces, clicks and taps.
   PC: a click on a spine enters as a normal link; a click on its card enters the same way (same tracking event).
   Touch: first tap shows the card; a second tap on the same spine or on the card enters; double-tap enters at once;
   tapping elsewhere or 5s closes the card. The deck's PLAY key is pressed, not previewed. */
(function(){
  var fine=window.matchMedia('(hover:hover) and (pointer:fine)');
  var open=null,timer=null;
  var lastTap={host:null,t:0};
  var DBL=320;
  function isTouchUI(){return !fine.matches}
  function clearT(){if(timer){clearTimeout(timer);timer=null}}
  function closeFace(){
    clearT();
    if(open){
      open.classList.remove('is-face-open');
      if(window.__trdClearFace)window.__trdClearFace(open);
      open=null;
    }
  }
  function openFace(host){
    if(open&&open!==host){
      open.classList.remove('is-face-open');
      if(window.__trdClearFace)window.__trdClearFace(open);
    }
    open=host;host.classList.add('is-face-open');
    if(window.__trdClampFace)window.__trdClampFace(host);
    var face=window.__trdFaceFor?window.__trdFaceFor(host):host.querySelector('.spine-face');
    if(face){
      if(face.id==='trd-face-portal')face.classList.add('is-open');
      else face.classList.add('is-face-open');
    }
    clearT();timer=setTimeout(closeFace,5000);
  }
  function go(host){
    closeFace();
    if(window.__trdClearFace)window.__trdClearFace();
    var href=host.getAttribute('href');
    if(!href)return;
    /* deck may launch player instead of navigating */
    if(host.classList.contains('deck')&&host.hasAttribute('data-trd-pod-door')&&window.trdPod){
      var cas=host.querySelector('.cas');
      if(cas&&!window.trdPod.state().started){
        if(window.trdTrack)window.trdTrack('click/album-play','Homepage: PRESS PLAY on The Red Pill Album');
        window.trdPod.launchFrom(cas,null,'full');   /* into the iPod player; the page stays */
        return;
      }
    }
    if(window.trdTrack)window.trdTrack.link(host);    /* the same event a plain click on this link counts */
    if(host.target==='_blank'){window.open(host.href,'_blank','noopener');return;}
    window.location.href=href;
  }
  document.addEventListener('click',function(e){
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button)return;
    var face=e.target.closest&&(e.target.closest('#trd-face-portal')||e.target.closest('.spine-face'));
    var spine=e.target.closest&&e.target.closest('a.spine');
    var deck=e.target.closest&&e.target.closest('a.deck');
    var host=spine||deck;
    /* floated faces are on document.body — recover host from face._trdHost */
    if(!host&&face&&face._trdHost)host=face._trdHost;
    if(!host){if(open)closeFace();return}
    /* touch: the PLAY key is pressed, not previewed (no J-card first) */
    if(deck&&!face&&isTouchUI()&&e.target.closest('.deck-keys .key-play')&&window.__trdDeckPlay){
      e.preventDefault();e.stopPropagation();closeFace();window.__trdDeckPlay();return;}
    /* touch: the Walkman door starts the album on the first tap (same as PRESS PLAY); a second tap enters the Red Pill Room */
    if(deck&&!face&&isTouchUI()&&window.__trdDeckDoor){
      e.preventDefault();e.stopPropagation();closeFace();window.__trdDeckDoor();return;}

    var now=Date.now();
    var isDbl=lastTap.host===host&&(now-lastTap.t)<DBL;
    lastTap={host:host,t:now};

    /* double-click / double-tap: skip face, enter room */
    if(isDbl){
      e.preventDefault();
      e.stopPropagation();
      go(host);
      return;
    }

    /* desktop fine pointer: hover shows the card; a click on the spine is a normal link click,
       a click on the card enters through go() */
    if(!isTouchUI()){
      if(face){e.preventDefault();e.stopPropagation();go(host)}
      return;
    }

    /* touch: tap the open card, or tap its spine again → enter */
    e.preventDefault();
    if(face||host.classList.contains('is-face-open')){e.stopPropagation();go(host);return;}
    openFace(host);
  },true);
  fine.addEventListener('change',function(){closeFace()});
})();

/* hero: the one primary button plays the album in the pocket player (same as pressing play on the deck);
   without the player it is a plain link to album.html.
   (The Spotify playlist tape case + tape swap were removed 2026-11-01: see /archive/spotify-cassette/README.md) */
(function(){
  var cta=document.querySelector('.hero-cta'),deck=document.querySelector('a.deck[data-trd-pod-door]');
  if(cta)cta.addEventListener('click',function(e){
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button)return;
    var cas=deck&&deck.querySelector('.cas');
    if(window.trdPod&&cas&&!window.trdPod.state().started){
      e.preventDefault();
      if(window.trdTrack)window.trdTrack('click/album-play','Homepage: hero Play The Red Pill Album');
      window.trdPod.launchFrom(cas,null,'full');
    }
  });
})();
;
/* cassette faces: on fine-pointer desktop only, warm faces when idle; mobile fetches only on tap */(function(){if(!window.matchMedia||!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;function w(){[].forEach.call(document.querySelectorAll('.spine-face img[data-src]'),function(i){var ds=i.getAttribute('data-srcset');if(ds&&!i.getAttribute('srcset'))i.setAttribute('srcset',ds);if(!i.getAttribute('src'))i.src=i.getAttribute('data-src');});}function arm(){if(window.requestIdleCallback)requestIdleCallback(w,{timeout:5000});else setTimeout(w,3500);}if(document.readyState==='complete')arm();else window.addEventListener('load',arm);})();
;
/* homepage cassettes: every room title and subtitle shows in full on one line. If a line is wider than its tape
   (narrow phone, big system font), shrink that line's font (never below 9px), zero-write fast path to avoid reflows. */
(function(){
  function fit(){
    var els=document.querySelectorAll('.tcase .sp-n,.tcase .sp-s');
    if(!els.length)return;
    var i,e,overflow=[];
    for(i=0;i<els.length;i++){if(els[i].style.fontSize)els[i].style.removeProperty('font-size');}
    for(i=0;i<els.length;i++){
      e=els[i];
      var box=e.parentElement,avail=box?box.clientWidth:e.clientWidth;
      if(avail>=8&&e.scrollWidth>avail+1){
        overflow.push({e:e,avail:avail,sw:e.scrollWidth,f:parseFloat(getComputedStyle(e).fontSize)});
      }
    }
    for(i=0;i<overflow.length;i++){
      var it=overflow[i];
      if(it.f>9){
        var nf=Math.max(9,Math.floor((it.f*(it.avail-1)/it.sw)*4)/4);
        if(nf<it.f)it.e.style.fontSize=nf+'px';
      }
    }
  }
  function run(){if(window.requestAnimationFrame)requestAnimationFrame(fit);else fit();}
  var t;window.addEventListener('resize',function(){clearTimeout(t);t=setTimeout(run,120);});
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(run);
  else window.addEventListener('load',run);
})();
;
/* Welcome to my mission: the coin opens the intro in a closeable pop-up.
   The dialog does not auto-open on a normal page load (only ?trd_mission=1, a preview hook).
   Regular visitors who have already seen it are remembered via cookie + localStorage, so it
   would not auto-open again if that hook is used later. Clicking the coin always opens it.
   The oath video never autoplays. */
(function(){
  var btn=document.getElementById('hello-mission'),dlg=document.getElementById('mission-dlg');
  if(!btn||!dlg)return;
  var closer=dlg.querySelector('.mission-dlg-x');
  var COOKIE='trd_mission_seen', LS='trd_mission_seen';
  function hasSeen(){
    try{ if(localStorage.getItem(LS)==='1') return true; }catch(e){}
    try{
      var parts=document.cookie.split(';');
      for(var i=0;i<parts.length;i++){ if(parts[i].trim().indexOf(COOKIE+'=1')===0) return true; }
    }catch(e){}
    return false;
  }
  function markSeen(){
    try{ localStorage.setItem(LS,'1'); }catch(e){}
    try{ document.cookie=COOKIE+'=1; Max-Age=31536000; Path=/; SameSite=Lax'; }catch(e){}
  }
  function oathVid(){ return document.getElementById('mission-oath'); }
  function showOathCaptions(vid){
    if(!vid||!vid.textTracks)return;
    for(var i=0;i<vid.textTracks.length;i++){
      var t=vid.textTracks[i];
      if(t.kind==='captions'||t.kind==='subtitles') t.mode='showing';
    }
  }
  function armOath(){
    var vid=oathVid();
    if(!vid)return;
    try{ vid.autoplay=false; vid.removeAttribute('autoplay'); }catch(e){}
    showOathCaptions(vid);
    if(!vid.getAttribute('data-cc-armed')){
      vid.setAttribute('data-cc-armed','1');
      vid.addEventListener('loadedmetadata',function(){ showOathCaptions(vid); });
      vid.addEventListener('play',function(){ showOathCaptions(vid); });
      if(vid.textTracks&&vid.textTracks.addEventListener){
        vid.textTracks.addEventListener('addtrack',function(){ showOathCaptions(vid); });
      }
    }
  }
  function oathHasSrc(vid){
    if(!vid)return false;
    if(vid.getAttribute('src')||vid.getAttribute('data-src'))return true;
    var s=vid.querySelectorAll('source');
    for(var i=0;i<s.length;i++){ if(s[i].getAttribute('src')) return true; }
    return false;
  }
  function syncOathPending(){
    var vid=oathVid();
    var media=vid&&vid.closest('.mission-dlg-media');
    if(media) media.classList.toggle('is-pending', !oathHasSrc(vid));
  }
  function pauseOath(){
    var vid=oathVid();
    if(vid){try{vid.pause();}catch(e){}}
  }
  function open(){
    var v=oathVid();if(v){var dp=v.getAttribute('data-poster');if(dp&&!v.getAttribute('poster'))v.poster=dp;var ds=v.getAttribute('data-src');if(ds&&!v.getAttribute('src')){v.preload='metadata';v.src=ds;}}var tr=dlg.querySelector('#mission-oath track[data-src]');if(tr&&!tr.getAttribute('src'))tr.src=tr.getAttribute('data-src');var di=dlg.querySelector('.mission-drop-img');if(di&&!di.getAttribute('src')&&di.getAttribute('data-src'))di.src=di.getAttribute('data-src');
    armOath();
    if(typeof dlg.showModal==='function')dlg.showModal();
    else dlg.setAttribute('open','');
    btn.setAttribute('aria-expanded','true');
    markSeen();
    var title=document.getElementById('mission-dlg-title');
    if(title){title.setAttribute('tabindex','-1');try{title.focus();}catch(e){}}
  }
  function close(){
    pauseOath();
    markSeen();
    if(typeof dlg.close==='function'&&dlg.open)dlg.close();
    else dlg.removeAttribute('open');
    btn.setAttribute('aria-expanded','false');
    if(typeof btn.focus==='function')btn.focus();
  }
  armOath();
  syncOathPending();
  btn.addEventListener('click',function(){ if(dlg.open) close(); else open(); });
  if(closer)closer.addEventListener('click',function(e){e.preventDefault();close();});
  dlg.addEventListener('click',function(e){ if(e.target===dlg) close(); });
  dlg.addEventListener('close',function(){ pauseOath(); markSeen(); btn.setAttribute('aria-expanded','false'); });
  dlg.addEventListener('keydown',function(e){ if(e.key==='Escape'&&dlg.open){ if(typeof dlg.close!=='function'){e.preventDefault();close();} } });
  /* Preview hook only. Does not auto-open on a regular visit. */
  try{ if(new URLSearchParams(location.search).get('trd_mission')==='1') open(); }catch(e){}
})();
;
/* Q PROOFS cassette: running count from data/q-proofs.json (the number in the HTML is the build-time count) */(function(){function go(){fetch("/data/q-proofs.json",{cache:"no-cache"}).then(function(r){return r.ok?r.json():null}).then(function(d){if(!d||!d.proofs)return;var n=d.proofs.length;document.querySelectorAll("[data-qp-count]").forEach(function(e){e.textContent=n;});document.querySelectorAll("[data-qp-count-label]").forEach(function(a){a.setAttribute("aria-label","Q PROOFS: "+n+" proofs, each Q drop set beside its proof");});}).catch(function(){});}if(document.readyState==="complete")setTimeout(go,1200);else addEventListener("load",function(){setTimeout(go,1200);});})();
;
/* PREVIEW 2026-11-28: stackable tapes, press-play welcome, live lyric line.
   Anonymous aggregate counts only (GoatCounter events through window.trdTrack): no ids, no cookies, nothing per person.
   The saved order lives only in this browser's localStorage (trd.stack.v2; a v1 order is carried over). */
(function(){
  var RM=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  function track(p,t){try{if(window.trdTrack)window.trdTrack(p,t);}catch(e){}}
  function lsGet(k){try{return localStorage.getItem(k);}catch(e){return null;}}
  function lsSet(k,v){try{localStorage.setItem(k,v);return true;}catch(e){return false;}}
  function lsDel(k){try{localStorage.removeItem(k);}catch(e){}}

  /* ---------- 1. stackable tapes: two stacks (8 + 4), drag inside a stack or across to the other one ---------- */
  (function(){
    var verticalMq=window.matchMedia('(min-width:900px) and (hover:hover) and (pointer:fine)');
    var navs=[].slice.call(document.querySelectorAll('.tc-tapes'));
    var tcase=navs[0]&&navs[0].closest('.tcase');
    if(!navs.length||!tcase||navs[0].__stk)return; navs[0].__stk=1;
    var KEY='trd.stack.v2',NUDGE='trd.stk.nudge';
    var cases=navs.map(function(n){return n.closest('.tcase');});
    var bays=cases.map(function(c){return c.closest('.b-bay');});
    var DEFS=navs.map(function(n){return (n.getAttribute('data-stk-default')||'').split(',').filter(Boolean);});
    function id(a){var m=/\bt(\d+)\b/.exec(a.className);return m?'t'+m[1]:'';}
    function list(n){return [].filter.call(n.children,function(e){return e.classList&&e.classList.contains('spine');});}
    function all(){return [].concat.apply([],navs.map(list));}
    function order(){return navs.map(function(n){return list(n).map(id);});}
    function okey(o){return [].concat.apply([],o).join();}
    var DEFK=okey(DEFS);
    function stackOf(a){return navs.indexOf(a.parentNode);}
    function name(a){var n=a.querySelector('.sp-n');return n?n.textContent.replace(/\s+\d+\s*$/,'').replace(/\s+/g,' ').trim():id(a);}
    function slug(a){var h=a.getAttribute('href')||'',s=h.replace(/[?#].*$/,'').split('/').filter(Boolean),r=s.length?s[s.length-1].replace(/\.html?$/i,''):'home';return String(r).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'unknown';}
    all().forEach(function(a){a.setAttribute('draggable','false');[].forEach.call(a.querySelectorAll('img'),function(i){i.setAttribute('draggable','false');});});
    navs.forEach(function(n){n.addEventListener('dragstart',function(e){e.preventDefault();});});

    /* live region + the two small controls in the lid of the first case */
    var live=document.createElement('p');live.className='stk-sr';live.setAttribute('aria-live','polite');live.setAttribute('role','status');tcase.appendChild(live);
    function say(m){live.textContent='';setTimeout(function(){live.textContent=m;},30);}
    var bar=document.createElement('div');bar.className='stk-bar';
    var ICON='<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M3.5 10V2M1 4.5l2.5-2.5L6 4.5M8.5 2v8M6 7.5l2.5 2.5L11 7.5"/></svg>';
    bar.innerHTML='<button type="button" class="stk-reset" hidden aria-label="Reset the tapes to the original order">reset order</button>'+
      '<button type="button" class="stk-tab" aria-pressed="false" aria-label="Stack your tapes. Show move up and move down buttons on each tape">'+ICON+'<span class="stk-short">stack your tapes</span><span class="stk-long">stack your tapes. drag them into your own order.</span></button>';
    tcase.appendChild(bar);
    var tab=bar.querySelector('.stk-tab'),reset=bar.querySelector('.stk-reset');
    var ctls=navs.map(function(n){var c=document.createElement('div');c.className='stk-ctl';n.appendChild(c);return c;});
    var UP='<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M2.5 8L6 4l3.5 4"/></svg>',
        DN='<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M2.5 4L6 8l3.5-4"/></svg>';
    var groups={};
    all().forEach(function(a){
      var g=document.createElement('span');g.className='stk-bg';
      g.innerHTML='<button type="button" class="stk-b up">'+UP+'</button><button type="button" class="stk-b dn">'+DN+'</button>';
      g.setAttribute('data-k',id(a));ctls[stackOf(a)].appendChild(g);groups[id(a)]=g;
    });
    function arranging(){return tcase.classList.contains('stk-arr');}
    function paintCtl(){
      var total=navs.length;
      navs.forEach(function(n,si){
        var L=list(n),cnt=L.length;
        L.forEach(function(a,i){
          var g=groups[id(a)];if(!g)return;ctls[si].appendChild(g);
          g.style.top=(a.offsetTop+2)+'px';g.style.height=(a.offsetHeight-4)+'px';
          if(verticalMq.matches){
            var ar=a.getBoundingClientRect(),cr=ctls[si].getBoundingClientRect();
            var sc=ctls[si].offsetWidth&&cr.width?cr.width/ctls[si].offsetWidth:1;
            g.style.setProperty('--ctl-x',((ar.right-cr.left)/sc-60)+'px');
            g.style.setProperty('--ctl-y',((ar.top+ar.height/2-cr.top)/sc-15)+'px');
          }
          var up=g.querySelector('.up'),dn=g.querySelector('.dn'),nm=name(a),where='tape '+(i+1)+' of '+cnt+(total>1?' in stack '+(si+1)+' of '+total:'');
          up.setAttribute('aria-label','Move '+nm+' up. Now '+where);
          dn.setAttribute('aria-label','Move '+nm+' down. Now '+where);
          up.disabled=(si===0&&i===0);dn.disabled=(si===total-1&&i===cnt-1);
        });
      });
      reset.hidden=okey(order())===DEFK;
    }
    function persist(){var o=order();if(okey(o)===DEFK){lsDel(KEY);lsDel('trd.stack.v1');}else{lsSet(KEY,JSON.stringify({v:2,s:o}));lsDel('trd.stack.v1');}}

    /* snapshot of where every tape is on screen, then glide each changed tape from there to its new place */
    function snap(){var m=new Map();all().forEach(function(e){var r=e.getBoundingClientRect();m.set(e,{l:r.left,t:r.top});});return m;}
    function glide(before,skip,ms){
      if(RM)return;
      all().forEach(function(e){
        if(e===skip&&!ms)return;var b=before.get(e);if(!b||!e.animate)return;
        var r=e.getBoundingClientRect(),dx=b.l-r.left,dy=b.t-r.top;
        if(Math.abs(dx)>0.5||Math.abs(dy)>0.5)e.animate({translate:[dx+'px '+dy+'px','0 0']},{duration:ms||170,easing:'ease'});
      });
    }
    function swapEls(a,b){var m=document.createComment('');a.parentNode.insertBefore(m,a);b.parentNode.insertBefore(a,b);m.parentNode.insertBefore(b,m);m.parentNode.removeChild(m);}
    /* one step up or down; at the end of a stack it swaps with the neighbouring stack so both keep their size */
    function step(a,dir){
      var si=stackOf(a),L=list(navs[si]),i=L.indexOf(a),before=snap();
      if(dir<0){
        if(i>0)navs[si].insertBefore(a,L[i-1]);
        else if(si>0){var P=list(navs[si-1]);swapEls(a,P[P.length-1]);}
        else return false;
      }else{
        if(i<L.length-1)navs[si].insertBefore(L[i+1],a);
        else if(si<navs.length-1){var Q=list(navs[si+1]);swapEls(a,Q[0]);}
        else return false;
      }
      glide(before,null);return true;
    }
    function commit(a,start){
      if(okey(order())===okey(start))return;
      persist();paintCtl();
      var si=stackOf(a),pos=list(navs[si]).indexOf(a),flat=all().indexOf(a)+1,s=slug(a),tot=all().length;
      say(name(a)+' moved to '+(pos+1)+' of '+list(navs[si]).length+(navs.length>1?' in stack '+(si+1):''));
      track('stack/place/'+s+'/'+flat,'Stack: '+s+' placed at '+flat);
      if(flat===1)track('stack/top/'+s,'Stack: '+s+' moved to the top');
      nudged=true;
    }

    /* drag: mouse after a 5px pull, touch after a short press-and-hold. While dragging only transforms move
       (the DOM order changes once, on drop). Inside a stack the others slide; dropped on the other stack the
       tape swaps places with the one it lands on, so each stack keeps its size. */
    var drag=null,suppress=0,clientX=0,clientY=0,raf=0,root=document.documentElement;
    function pageY(){return clientY+(window.scrollY||window.pageYOffset||0);}
    function apply(){
      if(!drag||!drag.on)return;var d=drag,dx=clientX-d.x0,dy=pageY()-d.py0;
      if(d.vertical){
        d.a.style.setProperty('--vdx',(dx/d.scale)+'px');
        d.a.style.setProperty('--vdy',(dy/d.scale)+'px');
        var vs=d.s0,vc=d.slots[vs][d.i0],vx=vc.x+dx,vy=vc.y+dy,vt=vs,vv=d.i0,vb=1e12;
        d.slots.forEach(function(L,si){L.forEach(function(q,j){
          var dist=Math.pow((q.x-vx)*1.8,2)+Math.pow(q.y-vy,2);
          if(dist<vb){vb=dist;vt=si;vv=j;}
        });});
        if(vt===d.t&&vv===d.v)return;d.t=vt;d.v=vv;
        all().forEach(function(e){if(e!==d.a)e.style.translate='';});
        if(vt===vs){
          d.slots[vs].forEach(function(q,j){
            if(j===d.i0)return;
            var ni=j;if(d.i0<vv&&j>d.i0&&j<=vv)ni=j-1;else if(vv<d.i0&&j>=vv&&j<d.i0)ni=j+1;
            var dest=d.slots[vs][ni];
            q.e.style.translate=ni!==j?((dest.x-q.x)/d.scale+'px '+(dest.y-q.y)/d.scale+'px'):'';
          });
        }else{
          var vo=d.slots[vt][vv],vh=d.slots[vs][d.i0];
          vo.e.style.translate=(vh.x-vo.x)/d.scale+'px '+(vh.y-vo.y)/d.scale+'px';
        }
        return;
      }
      d.a.style.transform='translateX(calc(var(--off) + 12px + '+dx+'px)) translateY('+dy+'px) scale(1.03)';
      var s=d.s0,c=d.slots[s][d.i0],cx=c.x+dx,cy=c.y+dy,t=s,best=1e9,k;
      for(k=0;k<d.nx.length;k++){var m=Math.abs(d.nx[k]-cx);if(m<best){best=m;t=k;}}
      var v=0;best=1e9;
      d.slots[t].forEach(function(q,j){var m=Math.abs(q.y-cy);if(m<best){best=m;v=j;}});
      if(t===d.t&&v===d.v)return;d.t=t;d.v=v;
      all().forEach(function(e){if(e!==d.a)e.style.translate='';});
      if(t===s){
        d.slots[s].forEach(function(q,j){
          if(j===d.i0)return;
          var ni=j;if(d.i0<v&&j>d.i0&&j<=v)ni=j-1;else if(v<d.i0&&j>=v&&j<d.i0)ni=j+1;
          var dl=d.slots[s][ni].y-q.y;q.e.style.translate=dl?('0 '+dl+'px'):'';
        });
      }else{
        var o=d.slots[t][v],h=d.slots[s][d.i0];
        o.e.style.translate=(h.x-o.x)+'px '+(h.y-o.y)+'px';
      }
    }
    function loop(){
      if(!drag||!drag.on){raf=0;return;}
      var h=window.innerHeight,s=0;if(clientY<64)s=-12;else if(clientY>h-64)s=12;
      if(s){window.scrollBy(0,s);apply();}
      raf=requestAnimationFrame(loop);
    }
    function begin(){
      var d=drag,a=d.a;d.on=true;d.s0=stackOf(a);
      d.slots=navs.map(function(n,si){return list(n).map(function(e){var r=e.getBoundingClientRect();return {e:e,x:r.left+r.width/2,y:r.top+r.height/2+(window.scrollY||0)};});});
      d.vertical=verticalMq.matches;
      var dn=navs[d.s0],dr=dn.getBoundingClientRect();
      d.scale=dn.offsetWidth&&dr.width?dr.width/dn.offsetWidth:1;
      d.i0=list(navs[d.s0]).indexOf(a);d.t=d.s0;d.v=d.i0;
      d.nx=navs.map(function(n,si){var r=n.getBoundingClientRect();return (!n.offsetParent||!d.slots[si].length)?1e9:r.left+r.width/2;});
      d.x0=clientX;d.py0=pageY();
      try{a.setPointerCapture(d.id);}catch(e){}
      a.style.transition='none';a.classList.add('stk-lift');
      cases.forEach(function(c){c.classList.add('stk-dragging');});bays.forEach(function(b){b.classList.add('stk-hold');});root.classList.add('stk-drag');
      if(navigator.vibrate&&d.type!=='mouse')try{navigator.vibrate(12);}catch(e){}
      if(!raf)raf=requestAnimationFrame(loop);
      apply();
    }
    function finish(){
      if(!drag)return;var d=drag;drag=null;clearTimeout(d.timer);
      if(!d.on)return;
      var a=d.a;try{a.releasePointerCapture(d.id);}catch(e){}
      var before=snap();
      all().forEach(function(e){e.style.translate='';});
      a.style.transform='';a.style.transition='none';
      a.style.removeProperty('--vdx');a.style.removeProperty('--vdy');
      var s=d.s0,t=d.t,v=d.v;
      if(t===s){
        var rest=list(navs[s]).filter(function(e){return e!==a;});rest.splice(v,0,a);
        rest.forEach(function(e){navs[s].insertBefore(e,ctls[s]);});
      }else{
        swapEls(a,d.slots[t][v].e);
      }
      glide(before,null,180);
      a.classList.remove('stk-lift');
      cases.forEach(function(c){c.classList.remove('stk-dragging');});bays.forEach(function(b){b.classList.remove('stk-hold');});root.classList.remove('stk-drag');
      setTimeout(function(){a.style.transition='';},0);
      suppress=Date.now()+450;commit(a,d.start);
    }
    navs.forEach(function(nav){
      nav.addEventListener('pointerdown',function(e){
        if(e.pointerType==='mouse'&&e.button!==0)return;
        var a=e.target.closest&&e.target.closest('.spine');if(!a||a.parentNode!==nav||drag)return;
        clientX=e.clientX;clientY=e.clientY;
        drag={a:a,id:e.pointerId,x:e.clientX,y:e.clientY,type:e.pointerType,on:false,start:order(),timer:0};
        if(e.pointerType!=='mouse')drag.timer=setTimeout(function(){if(drag&&!drag.on)begin();},380);
      });
      nav.addEventListener('pointermove',function(e){
        if(!drag||e.pointerId!==drag.id)return;clientX=e.clientX;clientY=e.clientY;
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
        if(step(a,e.key==='ArrowUp'?-1:1)){commit(a,start);a.focus();}
      });
    });
    /* the buttons */
    ctls.forEach(function(ctl){
      ctl.addEventListener('click',function(e){
        var b=e.target.closest&&e.target.closest('.stk-b');if(!b||b.disabled)return;
        var k=b.parentNode.getAttribute('data-k'),a=all().filter(function(x){return id(x)===k;})[0];if(!a)return;
        var up=b.classList.contains('up'),start=order();
        if(step(a,up?-1:1)){
          commit(a,start);
          var g=groups[k],t=g.querySelector(up?'.up':'.dn');if(t.disabled)t=g.querySelector(up?'.dn':'.up');t.focus();
        }
      });
    });
    tab.addEventListener('click',function(){
      var on=!arranging();cases.forEach(function(c){c.classList.toggle('stk-arr',on);});tab.setAttribute('aria-pressed',on?'true':'false');
      bar.classList.remove('stk-hot');
      if(on){paintCtl();track('stack/tab-open','Stack: tab opened (move buttons on)');say('Move buttons on. Use up and down on each tape.');}
      else say('Move buttons off.');
      nudged=true;
    });
    reset.addEventListener('click',function(){
      var by={};all().forEach(function(a){by[id(a)]=a;});
      var before=snap();
      var defaults=DEFS;
      if(verticalMq.matches&&navs.length===2){
        var original=[].concat.apply([],DEFS),half=Math.ceil(original.length/2);
        defaults=[original.slice(0,half),original.slice(half)];
      }
      defaults.forEach(function(D,si){D.forEach(function(k){if(by[k])navs[si].insertBefore(by[k],ctls[si]);});});
      glide(before,null,200);
      persist();paintCtl();say('Tapes back in the original order.');track('stack/reset','Stack: order reset');
    });
    /* phone/tablet (<900px) keeps the one single stack of twelve; desktop splits it 8 + 4 */
    var mq=window.matchMedia('(min-width:900px)');
    function regroup(){
      var flat=all(),n0=mq.matches?(verticalMq.matches?Math.ceil(flat.length/2):DEFS[0].length):flat.length;
      flat.forEach(function(e,i){var k=i<n0?0:1;if(e.parentNode!==navs[k]||true)navs[k].insertBefore(e,ctls[k]);});
      paintCtl();
    }
    if(mq.addEventListener)mq.addEventListener('change',regroup);else if(mq.addListener)mq.addListener(regroup);
    if(verticalMq.addEventListener)verticalMq.addEventListener('change',function(){requestAnimationFrame(paintCtl);});
    window.addEventListener('resize',paintCtl);
    paintCtl();
    if(window.ResizeObserver){try{var ro=new ResizeObserver(function(){paintCtl();});navs.forEach(function(n){ro.observe(n);});}catch(e){}}
    else window.addEventListener('resize',paintCtl);

    /* first visit: the first tape nudges and settles, and the tab says what it is for */
    var nudged=false;
    function nudge(){
      if(nudged||lsGet(NUDGE))return;if(!lsSet(NUDGE,'1'))return;
      var a=list(navs[0])[0];if(!a)return;
      bar.classList.add('stk-hot');track('hint/stack-shown','Hint: stack your tapes (nudge + tab)');
      if(!RM&&a.animate)a.animate([
        {translate:'0 0',scale:'1'},{translate:'16px -7px',scale:'1.03',offset:.28},{translate:'16px 5px',scale:'1.03',offset:.62},{translate:'-3px 0',scale:'1',offset:.84},{translate:'0 0',scale:'1'}
      ],{duration:1300,easing:'ease-in-out'});
      setTimeout(function(){bar.classList.remove('stk-hot');},8000);
    }
    if(!lsGet(NUDGE))setTimeout(nudge,3600);
    window.__trdStk={order:order,step:step};
  })();

  /* ---------- 1b. desktop: the store scales to the space above the 4-stack ---------- */
  (function(){
    var bay=document.querySelector('.b-bay3'),pair=bay&&bay.querySelector('.b-pair'),shop=pair&&pair.querySelector('.shop'),sg=pair&&pair.querySelector('.mk-sugc');
    if(!pair||!shop)return;
    var mq=window.matchMedia('(min-width:900px)'),busy=false;
    function fit(){
      if(busy)return;busy=true;
      if(!mq.matches){bay.style.removeProperty('--shop-k');busy=false;return;}
      var h=pair.clientHeight,w=pair.clientWidth,sw=0;
      if(h<40||w<40){busy=false;return;}
      var k=Math.min(1,(h-2)/424,(w-(sg?sw+12:0)-2)/268);
      k=Math.max(.3,Math.floor(k*1000)/1000);
      if(bay.style.getPropertyValue('--shop-k')!==String(k))bay.style.setProperty('--shop-k',String(k));
      busy=false;
    }
    fit();window.addEventListener('resize',fit);
    if(window.ResizeObserver){try{new ResizeObserver(fit).observe(pair);}catch(e){}}
    if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);
    window.addEventListener('load',fit);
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

  /* ---------- 2b. after play starts: hint that a second tap on the Walkman enters the Red Pill Room ---------- */
  (function(){
    var deck=document.querySelector('[data-trd-pod-door]'),bay=deck&&deck.closest('.b-bay1'),tip=document.getElementById('stk-enter');
    if(!deck||!bay||!tip||tip.__stk)return;tip.__stk=1;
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
      if(window.trdTrack)window.trdTrack('hint/enter-shown','Hint: tap again to enter the Red Pill Room');
      timer=setTimeout(hide,16000);
    }
    window.__trdShowEnterHint=show;
    if(x)x.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();if(window.trdTrack)window.trdTrack('hint/enter-dismiss','Hint: enter Red Pill Room callout dismissed');hide();});
    document.addEventListener('trdpod:state',function(e){if(armed&&e.detail&&e.detail.started){armed=false;show();}});
    window.addEventListener('resize',function(){if(shown)place();});
  })();

  /* ---------- 3. live lyric line under the deck ---------- */
  (function(){
    var box=document.getElementById('stk-lyric');if(!box||box.__stk)return;box.__stk=1;
    var K=box.querySelector('.stk-ly-k b'),S=box.querySelector('.stk-ly-k i'),
        A=box.querySelector('a.stk-ly-a'),P=box.querySelector('p.stk-ly-a'),
        AT=A.querySelector('.stk-ly-t'),GO=A.querySelector('.stk-ly-go span'),PT=P.querySelector('.stk-ly-t');
    var IDLE='lyrics show here as the music plays. every line is a Q drop.';
    var data=null,loading=false,lastKey='';
    function load(){if(data||loading)return;loading=true;
      fetch('/data/album/lyric-drops.json').then(function(r){return r.json();}).then(function(j){data=j;loading=false;paint(window.trdPod&&window.trdPod.state());}).catch(function(){loading=false;});}
    function pad(n){return n<10?'0'+n:''+n;}
    function idle(k,s,t){K.textContent=k;S.textContent=s;box.classList.remove('is-on');A.hidden=true;P.hidden=false;if(PT.textContent!==t)PT.textContent=t;lastKey='';}
    function paint(st){
      if(!st||st.src!=='album'||!st.started){idle((window.matchMedia&&window.matchMedia('(min-width:900px)').matches)?'Side A \u00b7 The Red Pill Album':'the red pill album','22 tracks',IDLE);return;}
      load();
      var n=st.i+1,L=data&&data[String(n)];
      K.textContent=pad(n)+' \u00b7 '+(st.title||'');S.textContent=st.playing?'playing':'paused';box.classList.toggle('is-on',!!st.playing);
      if(!L){P.hidden=false;A.hidden=true;PT.textContent='\u266a loading the lyrics\u2026';return;}
      var t=(st.t||0)+0.08,idx=-1,i;for(i=0;i<L.length;i++){if(t>=L[i][0])idx=i;else break;}
      var key=n+':'+idx;if(key===lastKey)return;lastKey=key;
      var row=idx>=0?L[idx]:null;
      if(!row||!row[2]){A.hidden=true;P.hidden=false;PT.textContent='\u266a';PT.style.animation='none';void PT.offsetWidth;PT.style.animation='';return;}
      var d=row[3],href=d?'/drops/'+d+'/':'/ledger.html?q='+encodeURIComponent(row[2]);
      P.hidden=true;A.hidden=false;AT.textContent=row[2];
      A.setAttribute('href',href);A.setAttribute('data-d',d||'');
      GO.textContent=d?'Q drop #'+d:'search the drops';
      A.setAttribute('aria-label','Lyric: '+row[2]+'. '+(d?'Open Q drop '+d+'.':'Search the drops for this line.'));
      AT.style.animation='none';void AT.offsetWidth;AT.style.animation='';
    }
    A.addEventListener('click',function(){track(A.getAttribute('data-d')?'click/lyric-drop':'click/lyric-search',A.getAttribute('data-d')?'Homepage lyric line: opened its Q drop':'Homepage lyric line: searched the drops');});
    document.addEventListener('trdpod:state',function(e){paint(e.detail);});
    document.addEventListener('trdpod:repaint',function(){paint(window.trdPod&&window.trdPod.state());});
    paint(window.trdPod&&window.trdPod.state());
  })();
})();
;
/* INSTALL APP button on the homepage: plain link to /app/#install. Hidden when running as the installed app (iOS home-screen mode too). */
(function(){
  var a=document.getElementById('trd-install-home'); if(!a) return;
  if(navigator.standalone===true) a.hidden=true;
  window.addEventListener('appinstalled',function(){a.hidden=true;});
  a.addEventListener('click',function(){try{if(window.trdTrack)window.trdTrack('event/pwa/home-install-tap','PWA: home install tap',0);}catch(e){}});
})();
;
/* PREVIEW ONLY: one gold "NOW ACCEPTING XRP ON EVERYTHING" pill.
   Desktop (>=900px): placed right under the two top-right header store cards, spanning their width.
   Mobile / web app (<900px): moved up to sit centered right under the two header buttons, above the Install App / seal row.
   The pill links to /pay-xrp/ (same destination as the "How it works" link in the original bar). */
(function(){
  var mq=window.matchMedia('(min-width:900px)');
  function makeLink(bar){
    if(bar.tagName==='A') return bar;
    var a=document.createElement('a');
    for(var i=0;i<bar.attributes.length;i++){a.setAttribute(bar.attributes[i].name,bar.attributes[i].value);}
    a.removeAttribute('role');
    while(bar.firstChild) a.appendChild(bar.firstChild);
    bar.parentNode.replaceChild(a,bar);
    return a;
  }
  function placeDesk(bar){
    var left=document.querySelector('.banner .hb-left');
    var coin=document.getElementById('hello-mission');
    if(!left) return;
    if(coin && coin.parentNode===left){
      if(coin.nextElementSibling!==bar) coin.insertAdjacentElement('afterend', bar);
    } else if(bar.parentNode!==left){
      left.appendChild(bar);
    }
    bar.classList.remove('xrp-top-mob'); bar.classList.add('xrp-top','xrp-top-desk');
    bar.style.width=''; bar.style.left=''; bar.style.top=''; bar.style.right='';
    document.body.classList.add('xrp-by-coin');
  }
  function placeMob(bar){
    var hello=document.querySelector('header.hello, .hello');
    if(!hello) return;
    if(bar.parentNode!==hello) hello.appendChild(bar);
    bar.classList.remove('xrp-top-desk'); bar.classList.add('xrp-top','xrp-top-mob');
    bar.style.width=''; bar.style.left=''; bar.style.top=''; bar.style.right='';
    document.body.classList.add('xrp-by-coin');
  }
  function place(){
    var bar=document.querySelector('.xrp-bar'); if(!bar) return;
    bar=makeLink(bar);
    bar.href='/pay-xrp/';
    bar.setAttribute('aria-label','Now accepting XRP on everything. How it works');
    var pill=bar.querySelector('.xrp-bar-pill');
    if(pill){
      if(mq.matches){
        if(!pill.querySelector('.xrp-w') || pill.querySelector('.xrp-lines')) pill.innerHTML='<i></i>Now Accepting <span class="xrp-w">XRP</span> on everything';
      } else if(!pill.querySelector('.xrp-lines')){
        pill.innerHTML='<span class="xrp-lines"><span class="xrp-l1"><i></i>Now Accepting <span class="xrp-w">XRP</span></span><span class="xrp-l2">on everything</span></span>';
      }
    }
    bar.classList.remove('xrp-compact');
    if(mq.matches) placeDesk(bar); else placeMob(bar);
  }
  function start(){place(); if(mq.addEventListener) mq.addEventListener('change',place); else mq.addListener(place);
    window.addEventListener('resize',place);
    var n=0,t=setInterval(function(){place(); if(++n>20)clearInterval(t);},150);
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start); else start();
  window.addEventListener('load',function(){place(); setTimeout(place,500);});
  if(document.fonts&&document.fonts.ready) document.fonts.ready.then(place);
})();
;
/* PREVIEW ONLY: desktop >=900px shows six tapes in each of the two stacks (mobile keeps all twelve in the single stack). */
(function(){
  var mq=window.matchMedia('(min-width:900px)');
  function split(){
    var N=[].slice.call(document.querySelectorAll('.tc-tapes')); if(N.length<2) return;
    var all=[].slice.call(N[0].children).concat([].slice.call(N[1].children)).filter(function(e){return e.classList&&e.classList.contains('spine')});
    all.forEach(function(e){e.parentNode.removeChild(e);});
    if(!mq.matches){ all.forEach(function(e){ if(e.parentNode!==N[0]) N[0].appendChild(e); }); return; }
    var half=Math.ceil(all.length/2);
    all.forEach(function(e,i){ var t=i<half?N[0]:N[1]; if(e.parentNode!==t) t.appendChild(e); });
  }
  function start(){ split(); setTimeout(split,300); setTimeout(split,1200); if(mq.addEventListener) mq.addEventListener('change',function(){setTimeout(split,50)}); }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start); else start();
  window.addEventListener('load',function(){setTimeout(split,100)});
})();
;
(function(){
  var busy=false;
  var mq=window.matchMedia('(min-width:900px)');
  var marks={};
  function mark(key,el){ if(!marks[key]){ var m=document.createComment('home-'+key); el.parentNode.insertBefore(m,el); marks[key]=m; } }
  function back(key,el){ var m=marks[key]; if(m && el && m.parentNode && (el.previousSibling!==m)) m.parentNode.insertBefore(el,m.nextSibling); }
  function arrange(){
    var onair=document.querySelector('.trd-onair'), logo=document.querySelector('.trd-nav .tn-logo');
    var inst=document.getElementById('trd-install-home'), search=document.querySelector('.trd-nav .tn-search');
    var coin=document.getElementById('hello-mission'), left=document.querySelector('.banner .hb-left');
    var spon=document.querySelector('.banner .hb-spon'), right=document.querySelector('.banner .hb-right');
    if(inst) mark('inst',inst); if(coin) mark('coin',coin); if(spon) mark('spon',spon);
    var moved=false;
    if(mq.matches){
      if(onair&&logo&&logo.nextElementSibling!==onair){ logo.insertAdjacentElement('afterend',onair); }
      if(onair){ onair.classList.add('in-nav','compact'); onair.style.top=''; }
      if(inst&&search&&inst.nextElementSibling!==search){ search.parentNode.insertBefore(inst,search); }
      if(coin&&left&&coin.parentNode!==left){ left.appendChild(coin); }
      if(spon&&right&&right.lastElementChild!==spon){ right.appendChild(spon); moved=true; }
      if(moved&&!busy){ busy=true; window.dispatchEvent(new Event('resize')); busy=false; }
    }else{
      var wasMoved=(coin&&marks.coin&&coin.previousSibling!==marks.coin); if(inst) back('inst',inst); if(coin) back('coin',coin); if(spon) back('spon',spon); if(wasMoved&&!busy){busy=true; window.dispatchEvent(new Event('resize')); busy=false;}
    }
  }
  window.__arrange=arrange;
  function start(){arrange(); window.addEventListener('resize',function(){setTimeout(arrange,0);setTimeout(arrange,60);});
    if(mq.addEventListener) mq.addEventListener('change',function(){setTimeout(arrange,0)});
    var n=0,t=setInterval(function(){arrange(); if(++n>25)clearInterval(t);},150);
    var nav=document.querySelector('.trd-nav .tn-in');
    if(nav&&window.MutationObserver) new MutationObserver(function(){ if(mq.matches){ var o=document.querySelector('.trd-onair'), l=document.querySelector('.trd-nav .tn-logo'); if(o&&l&&l.nextElementSibling!==o) arrange(); } }).observe(document.body,{childList:true});
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start); else start();
  window.addEventListener('load',function(){arrange();setTimeout(arrange,400);});
})();
;
/* PREVIEW v2: on PC, move the stack-your-tapes hint and the rooms caption under the right stack when there are two stacks. */
(function(){
  var mq=window.matchMedia('(min-width:900px)');
  var mark=null,capMark=null,capHome=null;
  function place(){
    var bar=document.querySelector('.stk-bar');
    var cap=capHome||document.querySelector('.b-bay2 .tc-cap');
    if(!bar||!cap) return;
    if(!mark){ mark=document.createComment('stk-bar-home'); if(bar.parentNode) bar.parentNode.insertBefore(mark, bar); }
    if(!capMark){ capHome=cap; capMark=document.createComment('tc-cap-home'); if(cap.parentNode) cap.parentNode.insertBefore(capMark, cap); }
    var right=document.querySelector('.b-bay3 .tcase-wrap-b');
    if(mq.matches){
      if(right&&right.getBoundingClientRect().width>0){
        if(cap.parentNode!==right) right.appendChild(cap);
      } else if(cap.previousSibling!==capMark){
        capMark.parentNode.insertBefore(cap,capMark.nextSibling);
      }
      if(bar.nextElementSibling!==cap) cap.insertAdjacentElement('beforebegin', bar);
      bar.classList.add('stk-bar-bottom');
    } else {
      if(cap.previousSibling!==capMark) capMark.parentNode.insertBefore(cap,capMark.nextSibling);
      if(mark && mark.parentNode && bar.previousSibling!==mark) mark.parentNode.insertBefore(bar, mark.nextSibling);
      bar.classList.remove('stk-bar-bottom');
    }
  }
  function start(){ place(); setTimeout(place,300); setTimeout(place,1200); setTimeout(place,2500);
    if(mq.addEventListener) mq.addEventListener('change', function(){ setTimeout(place,60); });
    window.addEventListener('resize', function(){ setTimeout(place,60); });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.addEventListener('load', function(){ setTimeout(place,200); });
})();
;

(function(){
 function loadImg(img){
   var ss=img.getAttribute('data-trd-srcset'),s=img.getAttribute('data-trd-src');
   if(ss){img.setAttribute('srcset',ss);img.removeAttribute('data-trd-srcset');}
   if(s){img.setAttribute('src',s);img.removeAttribute('data-trd-src');}
 }
 var imgs=[].slice.call(document.querySelectorAll('img[data-trd-src]'));
 if('IntersectionObserver' in window){
   var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){loadImg(e.target);io.unobserve(e.target);}});},{rootMargin:'300px 0px'});
   imgs.forEach(function(img){io.observe(img);});
 }else imgs.forEach(loadImg);

 var desktop=matchMedia('(min-width:900px)').matches;
 var list=[{"src":"/assets/trd/suggest.js?v=ctxfix1"},{"src":"/assets/trd/bookbanner.js?v=20261226d"},{"src":"/assets/trd/pwa.js?v=20261121a"},{"src":"/assets/trd/analytics.js?v=20261221sb"},{"src":"/assets/trd/support-strip.js?v=20261226qdl","skipDesktop":true},{"src":"/assets/xrp/xrp-buttons.js?v=1","skipDesktop":true},{"src":"/assets/trd/site-chrome.js?v=20270101fp3","skipDesktop":true}],done=false,fontsDone=desktop;
 function loadFonts(){
   if(fontsDone)return;fontsDone=true;
   window.__trdLoadCss("/assets/trd/home-fonts-v2-20261230.js");
   var l=document.createElement('link');l.rel='stylesheet';l.href='/assets/trd/signup-pop.css?v=20261123f2';document.head.appendChild(l);
 }
 function loadAll(){
   if(done)return;done=true;
   events.forEach(function(ev){window.removeEventListener(ev,loadAll);});
   loadFonts();
   list.forEach(function(item){
     if(desktop&&item.skipDesktop)return;
     var s=document.createElement('script');s.src=item.src;s.async=true;
     document.head.appendChild(s);
   });
 }
 var events=['pointerdown','keydown','scroll','touchstart'];
 events.forEach(function(ev){window.addEventListener(ev,loadAll,{once:true,passive:true});});
 function schedule(){setTimeout(loadAll,4500);}
 if(document.readyState==='complete')schedule();else window.addEventListener('load',schedule,{once:true});
})();
