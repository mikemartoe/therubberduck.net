(function(){
'use strict';
var API='https://trd-swap-cart.therubberduck.workers.dev';
var KEY='trd-swap-cart-v1';
var MIN=2500;
var catEl=document.getElementById('ss-cart-catalog');
if(!catEl) return;
var CAT={}; try{CAT=JSON.parse(catEl.textContent);}catch(e){}
var drawer=document.getElementById('ss-cart'), back=document.getElementById('ss-cart-back');
var list=document.getElementById('ss-cart-list'), empty=document.getElementById('ss-cart-empty');
var subEl=document.getElementById('ss-cart-sub'), prog=document.getElementById('ss-cart-prog');
var bar=document.getElementById('ss-cart-bar'), go=document.getElementById('ss-cart-checkout');
var err=document.getElementById('ss-cart-err'), status=document.getElementById('ss-cart-status');
var countEl=document.getElementById('ss-cart-count'), openBtn=document.getElementById('ss-cart-open');
var lastFocus=null, sold={}, busy=false;

function money(c){ return '$'+(c%100===0?(c/100).toFixed(0):(c/100).toFixed(2)); }
function load(){
  var a=[]; try{a=JSON.parse(localStorage.getItem(KEY)||'[]');}catch(e){a=[];}
  if(!Array.isArray(a)) a=[];
  var seen={}, out=[];
  a.forEach(function(id){ if(typeof id==='string' && CAT[id] && !seen[id] && !sold[id]){ seen[id]=1; out.push(id); } });
  return out;
}
function save(a){ try{ localStorage.setItem(KEY, JSON.stringify(a)); }catch(e){} }
var cart=load();

function subtotal(){ return cart.reduce(function(s,id){ return s+CAT[id].c; },0); }

function render(){
  cart=load();
  list.innerHTML='';
  cart.forEach(function(id){
    var it=CAT[id];
    var li=document.createElement('li'); li.className='ss-cart-row';
    var a=document.createElement('a'); a.href=it.u; a.className='ss-cart-thumb';
    var img=document.createElement('img'); img.src=it.i; img.alt=''; img.loading='lazy'; img.decoding='async'; a.appendChild(img);
    var mid=document.createElement('div'); mid.className='ss-cart-info';
    var t=document.createElement('a'); t.href=it.u; t.textContent=it.t; mid.appendChild(t);
    var rm=document.createElement('button'); rm.type='button'; rm.className='ss-cart-rm'; rm.textContent='Remove'; rm.setAttribute('data-rm',id); rm.setAttribute('aria-label','Remove '+it.t+' from cart'); mid.appendChild(rm);
    var p=document.createElement('b'); p.className='ss-cart-price'; p.textContent=money(it.c);
    li.appendChild(a); li.appendChild(mid); li.appendChild(p); list.appendChild(li);
  });
  var st=subtotal(), n=cart.length;
  empty.hidden=n>0; list.hidden=n===0;
  subEl.textContent=money(st);
  var pct=Math.min(100, Math.round(st/MIN*100));
  bar.style.width=pct+'%';
  if(n===0){ prog.textContent='Add items to reach the $25 minimum.'; }
  else if(st<MIN){ prog.textContent=money(MIN-st)+' more to reach the $25 minimum'; }
  else { prog.textContent='You have reached the $25 minimum. Ready to check out.'; }
  prog.classList.toggle('ok', st>=MIN && n>0);
  var ok=st>=MIN && n>0 && !busy;
  go.disabled=!ok;
  go.setAttribute('aria-disabled', ok?'false':'true');
  if(countEl){ countEl.textContent=String(n); countEl.classList.toggle('has', n>0); }
  if(openBtn) openBtn.setAttribute('aria-label','Cart, '+n+(n===1?' item':' items'));
  document.querySelectorAll('.ss-addcart').forEach(function(b){
    var id=b.getAttribute('data-cart-id');
    if(sold[id]){ b.textContent='Sold'; b.disabled=true; b.classList.add('in-cart'); return; }
    var inc=cart.indexOf(id)>=0;
    b.textContent=inc?'In your cart':'Add to cart';
    b.classList.toggle('in-cart', inc);
    b.setAttribute('aria-pressed', inc?'true':'false');
  });
}
function showErr(m){ err.textContent=m||''; err.hidden=!m; }
function showStatus(m, kind){ status.textContent=m||''; status.hidden=!m; status.className='ss-cart-msg'+(kind?' '+kind:''); }

function open(){
  lastFocus=document.activeElement;
  render();
  drawer.hidden=false; back.hidden=false;
  document.documentElement.classList.add('ss-cart-lock');
  setTimeout(function(){ document.getElementById('ss-cart-close').focus(); },10);
}
function close(){
  drawer.hidden=true; back.hidden=true;
  document.documentElement.classList.remove('ss-cart-lock');
  if(lastFocus && lastFocus.focus) lastFocus.focus();
}
function add(id){
  if(!CAT[id] || sold[id]) return;
  cart=load();
  if(cart.indexOf(id)<0){ cart.push(id); save(cart); }
  showErr(''); render(); open();
}

document.addEventListener('click', function(e){
  var b=e.target.closest && e.target.closest('.ss-addcart');
  if(b){ e.preventDefault(); var id=b.getAttribute('data-cart-id'); if(cart.indexOf(id)>=0) open(); else add(id); return; }
  var r=e.target.closest && e.target.closest('[data-rm]');
  if(r){ var rid=r.getAttribute('data-rm'); cart=load().filter(function(x){return x!==rid;}); save(cart); showErr(''); render(); return; }
});
if(openBtn) openBtn.addEventListener('click', function(){ showErr(''); open(); });
document.getElementById('ss-cart-close').addEventListener('click', close);
document.getElementById('ss-cart-keep').addEventListener('click', close);
back.addEventListener('click', close);
document.addEventListener('keydown', function(e){ if(e.key==='Escape' && !drawer.hidden) close(); });
window.addEventListener('storage', function(e){ if(e.key===KEY) render(); });

function paypalCartUrl(ids){
  var p=new URLSearchParams();
  p.set('cmd','_cart');
  p.set('upload','1');
  p.set('business','mjmartoe@gmail.com');
  p.set('currency_code','USD');
  p.set('no_shipping','2');
  p.set('handling_cart','4.95');
  p.set('return','https://therubberduck.net/swap-shop/?checkout=success');
  p.set('cancel_return','https://therubberduck.net/swap-shop/?checkout=cancel');
  ids.forEach(function(id,i){
    var n=i+1, it=CAT[id];
    var name=String(it.t||id);
    if(name.length>127) name=name.slice(0,127);
    p.set('item_name_'+n, name);
    p.set('item_number_'+n, id);
    p.set('amount_'+n, (it.c/100).toFixed(2));
    p.set('quantity_'+n, '1');
  });
  return 'https://www.paypal.com/cgi-bin/webscr?'+p.toString();
}

go.addEventListener('click', function(){
  if(go.disabled || busy) return;
  cart=load();
  if(!cart.length || subtotal()<MIN){ render(); return; }
  busy=true; render(); go.textContent='Opening checkout...'; showErr('');
  window.location.href=paypalCartUrl(cart);
});

// thank-you and cancel states after PayPal checkout
var q=new URLSearchParams(location.search);
var state=q.get('checkout');
if(state==='success'){
  try{ localStorage.removeItem(KEY); }catch(e){}
  showStatus('Thank you! Supporting the site keeps it free. Your order is confirmed, and a receipt is on its way to your email.','ok');
}
if(state==='cancel'){
  showStatus('Checkout was cancelled. Your cart is still here whenever you are ready.');
}
if(state){
  try{ history.replaceState(null,'',location.pathname); }catch(e){}
}

render();
if(state) open();

fetch(API+'/catalog').then(function(r){ return r.ok?r.json():null; }).then(function(j){
  if(!j || !Array.isArray(j.sold)) return;
  j.sold.forEach(function(id){ sold[id]=1; });
  var before=cart.length; cart=load(); save(cart);
  if(cart.length<before && !state) showStatus('An item in your cart has sold and was removed.');
  render();
}).catch(function(){});
})();
