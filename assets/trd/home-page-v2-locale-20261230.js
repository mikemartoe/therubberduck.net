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
/* Q PROOFS cassette: running count from data/q-proofs.json (the number in the HTML is the build-time count) */(function(){function go(){fetch("/data/q-proofs.json",{cache:"no-cache"}).then(function(r){return r.ok?r.json():null}).then(function(d){if(!d||!d.proofs)return;var n=d.proofs.length;document.querySelectorAll("[data-qp-count]").forEach(function(e){e.textContent=n;});document.querySelectorAll("[data-qp-count-label]").forEach(function(a){var t=a.getAttribute("data-qp-label-tpl")||"Q PROOFS: {n} proofs, each Q drop set beside its proof";a.setAttribute("aria-label",t.replace("{n}",n));});}).catch(function(){});}if(document.readyState==="complete")setTimeout(go,1200);else addEventListener("load",function(){setTimeout(go,1200);});})();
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
 var list=[{"src":"/assets/trd/suggest.js?v=ctxfix1"},{"src":"/assets/trd/bookbanner.js?v=20261226d"},{"src":"/assets/trd/pwa.js?v=20261121a"},{"src":"/assets/trd/analytics.js?v=20261221sb"},{"src":"/assets/trd/support-strip.js?v=20261226qdl","skipDesktop":true},{"src":"/assets/trd/site-chrome.js?v=20261230fbmenu","skipDesktop":true}],done=false,fontsDone=desktop;
 function loadFonts(){
   if(fontsDone)return;fontsDone=true;
   window.__trdLoadCss("/assets/trd/home-fonts-v2-locale-20261230.js");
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
