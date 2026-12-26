/* Free community chat and blog. Local preview plus BroadcastChannel. */
(function () {
  'use strict';
  var chatRoot = document.getElementById('rx-chat');
  var blogRoot = document.getElementById('rx-blog');
  if (!chatRoot && !blogRoot) return;
  var CHAT = 'rx.community.chat.v1';
  var BLOG = 'rx.community.blog.v1';
  var bc = ('BroadcastChannel' in window) ? new BroadcastChannel('rx-community') : null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch (e) { return fallback; }
  }
  function seedChat() {
    var rows = read(CHAT, null);
    if (rows) return rows;
    rows = [
      { handle: 'duckcards', text: 'Closed beta is open. Post what you have and what you want.', at: '2026-12-26T12:00:00Z' },
      { handle: 'gardenshare', text: 'Wanted: a push mower, local pickup. Happy to trade plants or tools.', at: '2026-12-26T12:05:00Z' }
    ];
    localStorage.setItem(CHAT, JSON.stringify(rows));
    return rows;
  }
  function seedBlog() {
    var rows = read(BLOG, null);
    if (rows) return rows;
    rows = [
      { handle: 'localfix', title: 'How local skill swaps work', body: 'Meet in public, agree the scope, and confirm both sides when the work is done.', at: '2026-12-26T11:00:00Z' }
    ];
    localStorage.setItem(BLOG, JSON.stringify(rows));
    return rows;
  }
  function renderChat() {
    if (!chatRoot) return;
    var rows = seedChat();
    chatRoot.innerHTML = rows.map(function (m) {
      return '<div class="rx-bubble"><b>@' + esc(m.handle) + '</b><p>' + esc(m.text) + '</p></div>';
    }).join('');
    chatRoot.scrollTop = chatRoot.scrollHeight;
  }
  function renderBlog() {
    if (!blogRoot) return;
    blogRoot.innerHTML = seedBlog().map(function (p) {
      return '<article class="rx-card"><h3>' + esc(p.title) + '</h3><p class="rx-muted">@' + esc(p.handle) + '</p><p>' + esc(p.body) + '</p></article>';
    }).join('');
  }
  function handle() {
    var m = window.TrdSwapSession && TrdSwapSession.get();
    return (m && m.handle) || localStorage.getItem('rx.visitor') || 'visitor';
  }
  var chatForm = document.getElementById('rx-chat-form');
  if (chatForm) chatForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var text = chatForm.text.value.trim();
    if (!text) return;
    var rows = seedChat();
    rows.push({ handle: handle(), text: text, at: new Date().toISOString() });
    localStorage.setItem(CHAT, JSON.stringify(rows));
    if (bc) bc.postMessage({ type: 'chat' });
    chatForm.reset();
    renderChat();
    fetch('/api/swap/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle: handle(), text: text }) }).catch(function () {});
  });
  var blogForm = document.getElementById('rx-blog-form');
  if (blogForm) blogForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var title = blogForm.title.value.trim();
    var body = blogForm.body.value.trim();
    if (!title || !body) return;
    var rows = seedBlog();
    rows.unshift({ handle: handle(), title: title, body: body, at: new Date().toISOString() });
    localStorage.setItem(BLOG, JSON.stringify(rows));
    if (bc) bc.postMessage({ type: 'blog' });
    blogForm.reset();
    renderBlog();
  });
  if (bc) bc.onmessage = function () { renderChat(); renderBlog(); };
  setInterval(function () { renderChat(); renderBlog(); }, 2500);
  renderChat();
  renderBlog();
})();
