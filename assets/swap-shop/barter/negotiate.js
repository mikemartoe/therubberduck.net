/* Negotiating Room: private live pop-up for the two parties. Ciphertext only on the server. */
(function (root) {
  'use strict';
  if (!root.document) return;

  var KEYS_KEY = 'trd.swapBarter.e2ee.v3';
  var panel = null;
  var inboxWs = null;
  var roomWs = null;
  var current = null;
  var toastTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function kindLabel(k) {
    return k === 'want' ? 'WANTED' : k === 'sale' ? 'For Sale' : 'For Barter';
  }

  function loadKeys() {
    try { return JSON.parse(localStorage.getItem(KEYS_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveKeys(keys) { localStorage.setItem(KEYS_KEY, JSON.stringify(keys)); }

  async function identityFor(handle) {
    var keys = loadKeys();
    if (!keys[handle]) {
      keys[handle] = await TrdSwapE2EE.generateIdentity();
      saveKeys(keys);
    }
    return keys[handle];
  }

  function wsUrl(path) {
    var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return proto + '//' + location.host + path;
  }

  function ensureChrome() {
    if (document.getElementById('rx-nego-toast')) return;
    var toast = document.createElement('div');
    toast.id = 'rx-nego-toast';
    toast.className = 'rx-nego-toast';
    toast.hidden = true;
    document.body.appendChild(toast);
    panel = document.createElement('div');
    panel.id = 'rx-nego';
    panel.className = 'rx-nego';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Negotiating Room');
    document.body.appendChild(panel);
  }

  function showToast(notice) {
    ensureChrome();
    var toast = document.getElementById('rx-nego-toast');
    var label = notice.kind === 'opened' ? 'A Negotiating Room opened' :
      notice.kind === 'proposal' || notice.kind === 'counter' ? 'New terms in the Negotiating Room' :
      notice.kind === 'accept' ? 'Terms accepted in the Negotiating Room' :
      'New message in the Negotiating Room';
    toast.innerHTML = '<p><b>' + esc(label) + '</b>' +
      (notice.from ? ' · @' + esc(notice.from) : '') + '</p>' +
      '<button type="button" class="rx-btn primary" data-open-room="' + esc(notice.roomId) + '">Open</button>' +
      '<button type="button" class="rx-btn" data-dismiss-toast>Later</button>';
    toast.hidden = false;
    toast.querySelector('[data-open-room]').onclick = function () {
      toast.hidden = true;
      openRoom(notice.roomId);
    };
    toast.querySelector('[data-dismiss-toast]').onclick = function () { toast.hidden = true; };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.hidden = true; }, 12000);
  }

  function closePanel() {
    if (roomWs) { try { roomWs.close(); } catch (e) {} roomWs = null; }
    current = null;
    if (panel) panel.hidden = true;
  }

  function termsHtml(terms) {
    if (!terms) return '';
    var bits = [];
    if (terms.give) bits.push('Offers: ' + terms.give);
    if (terms.receive) bits.push('Asks: ' + terms.receive);
    if (terms.price) bits.push('Price: $' + terms.price);
    return bits.length ? '<p class="rx-nego-terms">' + esc(bits.join(' · ')) + '</p>' : '';
  }

  async function decryptRow(me, peerPub, row, myHandle) {
    var text = '[Unable to decrypt on this device]';
    var parsed = null;
    try {
      var otherPub = row.from === myHandle ? peerPub : (row.senderPub || peerPub);
      if (otherPub) text = await TrdSwapE2EE.decryptMessage(me.privateJwk, otherPub, row.envelope);
      try { parsed = JSON.parse(text); } catch (e) { parsed = { text: text }; }
    } catch (e) {
      parsed = { text: text };
    }
    return parsed || { text: text };
  }

  async function renderRoom(data, member) {
    ensureChrome();
    current = data;
    var room = data.room;
    var listing = data.listing || {};
    var peer = room.partyA === member.handle ? room.partyB : room.partyA;
    var me = await identityFor(member.handle);
    await TrdSwapApi.post('/api/swap/keys', { publicJwk: me.publicJwk });
    var peerKey = await TrdSwapApi.get('/api/swap/keys?handle=' + encodeURIComponent(peer));
    var rows = [];
    var msgs = data.messages || [];
    for (var i = 0; i < msgs.length; i++) {
      var parsed = await decryptRow(me, peerKey.publicJwk, msgs[i], member.handle);
      var mine = msgs[i].from === member.handle;
      rows.push('<div class="rx-bubble' + (mine ? ' rx-nego-mine' : '') + '"><b>@' + esc(msgs[i].from) + '</b>' +
        (msgs[i].kind !== 'chat' ? '<span class="rx-badge">' + esc(msgs[i].kind) + '</span>' : '') +
        '<p>' + esc(parsed.text || '') + '</p>' + termsHtml(parsed.terms) + '</div>');
    }
    var canAccept = room.state === 'proposed' && room.proposalFrom && room.proposalFrom !== member.handle;
    panel.hidden = false;
    panel.innerHTML =
      '<div class="rx-nego-head">' +
        '<div><p class="rx-kicker">Negotiating Room</p><h2>' + esc(listing.title || 'This listing') + '</h2>' +
        '<p class="rx-meta">' + esc(kindLabel(listing.kind)) + ' · with @' + esc(peer) + ' · private to you two</p></div>' +
        '<button type="button" class="rx-btn" id="rx-nego-close" aria-label="Close Negotiating Room">Close</button>' +
      '</div>' +
      '<p class="rx-muted">You two set the terms. Messages stay encrypted in the browser. The site does not hold escrow.</p>' +
      (listing.kind === 'sale' && Number(listing.estimatedValue) > 0 ? '<p class="rx-terms">Asking price $' + esc(listing.estimatedValue) + '</p>' : '') +
      (listing.acceptsInTrade ? '<p class="rx-muted">Would trade for ' + esc(listing.acceptsInTrade) + '</p>' : '') +
      (room.state === 'agreed' ? '<p class="rx-note">Terms accepted. This agreement is now in the trade flow. Continue shipment or pickup on the listing.</p>' : '') +
      '<div class="rx-chat rx-nego-log" id="rx-nego-log">' + (rows.join('') || '<p class="rx-muted">No messages yet. Say hello and propose terms when you are ready.</p>') + '</div>' +
      (canAccept ? '<div class="rx-toolbar"><button type="button" class="rx-btn primary" id="rx-nego-accept">Accept terms</button></div>' : '') +
      '<form class="rx-form" id="rx-nego-form">' +
        '<label>Message<textarea class="rx-field" name="text" maxlength="500" placeholder="Write to the other member"></textarea></label>' +
        '<details class="rx-nego-propose"><summary>Propose terms</summary>' +
          '<label>What you offer<input class="rx-field" name="give" maxlength="120" placeholder="A drill, garden help, or cash"></label>' +
          '<label>What you ask in return<input class="rx-field" name="receive" maxlength="120" placeholder="The listed item, or another trade"></label>' +
          '<label>Price you set, if any<input class="rx-field" name="price" inputmode="decimal" maxlength="12" placeholder="Optional"></label>' +
        '</details>' +
        '<button class="rx-btn primary" type="submit">Send</button>' +
      '</form>';
    var log = document.getElementById('rx-nego-log');
    if (log) log.scrollTop = log.scrollHeight;
    document.getElementById('rx-nego-close').onclick = closePanel;
    var acceptBtn = document.getElementById('rx-nego-accept');
    if (acceptBtn) acceptBtn.onclick = function () { sendPayload(member, peer, me, peerKey, 'accept', { text: 'Accepted the proposed terms.' }); };
    document.getElementById('rx-nego-form').onsubmit = function (ev) {
      ev.preventDefault();
      var form = ev.target;
      var text = form.text.value.trim();
      var terms = {
        give: form.give.value.trim(),
        receive: form.receive.value.trim(),
        price: form.price.value.trim()
      };
      var proposing = !!(terms.give || terms.receive || terms.price);
      if (!text && !proposing) return;
      var kind = proposing ? (room.state === 'proposed' && room.proposalFrom !== member.handle ? 'counter' : 'proposal') : 'chat';
      sendPayload(member, peer, me, peerKey, kind, { text: text || 'Proposed terms.', terms: proposing ? terms : null });
    };
    connectRoom(room.id, member);
  }

  async function sendPayload(member, peer, me, peerKey, kind, payload) {
    if (!peerKey.publicJwk) {
      alert('The other member has not published a message key from their device yet.');
      return;
    }
    var envelope = await TrdSwapE2EE.encryptMessage(me.privateJwk, peerKey.publicJwk, JSON.stringify(payload));
    var res = await TrdSwapApi.post('/api/swap/negotiate/rooms/' + encodeURIComponent(current.room.id) + '/messages', {
      kind: kind, envelope: envelope, senderPub: me.publicJwk
    });
    if (!res._ok) { alert(res.error || 'Could not send'); return; }
    openRoom(current.room.id);
  }

  function connectRoom(roomId, member) {
    if (roomWs) { try { roomWs.close(); } catch (e) {} }
    if (!('WebSocket' in window)) return;
    try {
      roomWs = new WebSocket(wsUrl('/api/swap/negotiate/rooms/' + encodeURIComponent(roomId) + '/ws'));
      roomWs.onmessage = function (ev) {
        try {
          var data = JSON.parse(ev.data);
          if (data.type === 'message' && current && current.room && current.room.id === roomId) openRoom(roomId);
        } catch (e) {}
      };
    } catch (e) {}
  }

  async function openRoom(roomId) {
    var member = await TrdSwapSession.ready();
    if (!member) {
      location.href = '/swap-shop/barter/signin/?next=' + encodeURIComponent(location.pathname + location.search);
      return;
    }
    if (!member.paid) {
      alert('Paid membership is required for the Negotiating Room. Community Chat and Blog stay free.');
      return;
    }
    var data = await TrdSwapApi.get('/api/swap/negotiate/rooms/' + encodeURIComponent(roomId));
    if (data._status === 402) {
      alert('Paid membership is required for the Negotiating Room.');
      return;
    }
    if (!data._ok) { alert(data.error || 'Could not open the Negotiating Room'); return; }
    await renderRoom(data, member);
  }

  async function openFor(opts) {
    opts = opts || {};
    var member = await TrdSwapSession.ready();
    if (!member) {
      location.href = '/swap-shop/barter/signin/?next=' + encodeURIComponent(location.pathname + location.search);
      return;
    }
    var created = await TrdSwapApi.post('/api/swap/negotiate/rooms', {
      listingId: opts.listingId || '',
      peer: opts.peer || '',
      tradeId: opts.tradeId || '',
      dealId: opts.dealId || ''
    });
    if (!created._ok) { alert(created.error || 'Could not open the Negotiating Room'); return; }
    await openRoom(created.room.id);
  }

  function connectInbox() {
    if (!('WebSocket' in window) || inboxWs) return;
    try {
      inboxWs = new WebSocket(wsUrl('/api/swap/negotiate/inbox/ws'));
      inboxWs.onmessage = function (ev) {
        try {
          var data = JSON.parse(ev.data);
          if (data.type === 'notice' && data.notice) {
            if (current && current.room && current.room.id === data.notice.roomId) return;
            showToast(data.notice);
          }
        } catch (e) {}
      };
      inboxWs.onclose = function () { inboxWs = null; };
    } catch (e) {}
  }

  async function boot() {
    if (!root.TrdSwapSession || !root.TrdSwapApi) return;
    var member = await TrdSwapSession.ready();
    if (!member || !member.paid) return;
    ensureChrome();
    connectInbox();
    var notices = await TrdSwapApi.get('/api/swap/negotiate/notices');
    var unread = (notices.notices || []).filter(function (n) { return !n.seen; })[0];
    if (unread) showToast(unread);
    var params = new URLSearchParams(location.search);
    if (params.get('room')) openRoom(params.get('room'));
  }

  root.TrdNegotiate = { open: openFor, openRoom: openRoom, close: closePanel };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof window !== 'undefined' ? window : globalThis);
