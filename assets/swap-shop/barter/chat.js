/* Free community chat and blog on the shared backend. Chat is live via WebSocket. */
(function () {
  'use strict';
  var chatRoot = document.getElementById('rx-chat');
  var blogRoot = document.getElementById('rx-blog');
  if (!chatRoot && !blogRoot) return;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  var messages = [];
  function renderChat() {
    if (!chatRoot) return;
    chatRoot.innerHTML = messages.map(function (m) {
      return '<div class="rx-bubble"><b>@' + esc(m.handle) + '</b><p>' + esc(m.text) + '</p></div>';
    }).join('') || '<p class="rx-muted">No community messages yet.</p>';
    chatRoot.scrollTop = chatRoot.scrollHeight;
  }
  function renderBlog(posts) {
    if (!blogRoot) return;
    blogRoot.innerHTML = (posts || []).map(function (p) {
      return '<article class="rx-card"><h3>' + esc(p.title) + '</h3><p class="rx-muted">@' + esc(p.handle) + '</p><p>' + esc(p.body) + '</p></article>';
    }).join('') || '<p class="rx-muted">No community posts yet.</p>';
  }
  function load() {
    TrdSwapApi.get('/api/swap/chat').then(function (data) {
      messages = data.messages || [];
      renderChat();
    });
    TrdSwapApi.get('/api/swap/blog').then(function (data) { renderBlog(data.posts || []); });
  }
  function connectLive() {
    if (!('WebSocket' in window)) return;
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    try {
      var ws = new WebSocket(proto + '//' + location.host + '/api/swap/chat/ws');
      ws.onmessage = function (ev) {
        try {
          var data = JSON.parse(ev.data);
          if (data.type === 'chat' && data.message) {
            messages.push(data.message);
            renderChat();
          }
        } catch (e) {}
      };
    } catch (e) {}
  }
  var chatForm = document.getElementById('rx-chat-form');
  if (chatForm) chatForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var text = chatForm.text.value.trim();
    if (!text) return;
    TrdSwapSession.ready().then(function (member) {
      if (!member) { location.href = '/swap-shop/barter/signin/?next=/swap-shop/barter/chat/'; return; }
      return TrdSwapApi.post('/api/swap/chat', { text: text }).then(function (res) {
        if (!res._ok) { alert(res.error || 'Could not send'); return; }
        chatForm.reset();
        if (!messages.some(function (m) { return m.id === res.message.id; })) messages.push(res.message);
        renderChat();
      });
    });
  });
  var blogForm = document.getElementById('rx-blog-form');
  if (blogForm) blogForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    TrdSwapSession.ready().then(function (member) {
      if (!member) { location.href = '/swap-shop/barter/signin/?next=/swap-shop/barter/chat/'; return; }
      return TrdSwapApi.post('/api/swap/blog', { title: blogForm.title.value.trim(), body: blogForm.body.value.trim() }).then(function (res) {
        if (!res._ok) { alert(res.error || 'Could not publish'); return; }
        blogForm.reset();
        load();
      });
    });
  });
  load();
  connectLive();
  setInterval(load, 4000);
})();
