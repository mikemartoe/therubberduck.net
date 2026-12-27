/* E2EE trade messages. Browser encrypts; server stores ciphertext only. */
(function () {
  'use strict';
  var root = document.getElementById('bb-messages') || document.getElementById('rx-messages');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var peer = (params.get('with') || '').replace(/^@+/, '');
  var listingId = params.get('listing') || '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  async function identityFor(handle) {
    var keys = TrdSwapStore.loadKeys();
    if (!keys[handle]) {
      keys[handle] = await TrdSwapE2EE.generateIdentity();
      TrdSwapStore.saveKeys(keys);
    }
    return keys[handle];
  }

  async function render() {
    var member = await TrdSwapSession.ready();
    if (!member) {
      root.innerHTML = '<p class="rx-note">Sign in to use encrypted messages. <a href="/swap-shop/barter/signin/?next=/swap-shop/barter/messages/">Member sign-in</a></p>';
      return;
    }
    if (!peer) {
      var rooms = await TrdSwapApi.get('/api/swap/negotiate/rooms');
      var roomRows = (rooms.rooms || []).map(function (r) {
        var other = r.partyA === member.handle ? r.partyB : r.partyA;
        return '<p><button type="button" class="rx-btn" data-room="' + esc(r.id) + '">Negotiating Room with @' + esc(other) + '</button></p>';
      }).join('');
      root.innerHTML = '<section class="rx-card"><h1>Encrypted messages</h1><p>Open a listing and message that member. Private keys stay on this device.</p>' +
        (roomRows ? '<h2>Negotiating Rooms</h2>' + roomRows : '') + '</section>';
      root.querySelectorAll('[data-room]').forEach(function (btn) {
        btn.addEventListener('click', function () { TrdNegotiate.openRoom(btn.getAttribute('data-room')); });
      });
      return;
    }
    var me = await identityFor(member.handle);
    await TrdSwapApi.post('/api/swap/keys', { publicJwk: me.publicJwk });
    var peerKey = await TrdSwapApi.get('/api/swap/keys?handle=' + encodeURIComponent(peer));
    var inbox = await TrdSwapApi.get('/api/swap/messages?with=' + encodeURIComponent(peer));
    if (inbox._status === 402) {
      root.innerHTML = '<p class="rx-note">Paid membership is required for encrypted messages. Community Chat and Blog stay free. Ask the owner to confirm PayPal Personal payment.</p>';
      return;
    }
    var rows = [];
    var msgs = inbox.messages || [];
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      var text = '[Unable to decrypt on this device]';
      try {
        var otherPub = m.from === member.handle ? (peerKey.publicJwk) : (m.senderPub || peerKey.publicJwk);
        if (otherPub) text = await TrdSwapE2EE.decryptMessage(me.privateJwk, otherPub, m.envelope);
      } catch (e) {}
      rows.push('<div class="rx-bubble"><b>@' + esc(m.from) + '</b><p>' + esc(text) + '</p>' +
        '<p class="rx-meta">Ciphertext only: ' + esc((m.envelope.ciphertext || '').slice(0, 24)) + '…</p></div>');
    }
    root.innerHTML = '<section class="rx-card"><h1>Encrypted messages with @' + esc(peer) + '</h1>' +
      (listingId ? '<p><button type="button" class="rx-btn primary" id="rx-nego-from-msg">Open Negotiating Room</button></p>' : '') +
      '<p class="rx-muted">Encrypted in the browser with ECDH P-256 and AES-GCM. The server stores ciphertext only. Private keys stay on this device. A new device or cleared site data cannot read old messages. Community chat and blog are not end-to-end encrypted. The site does not hold escrow.</p>' +
      (peerKey._ok ? '' : '<p class="rx-note">@' + esc(peer) + ' has not published a message key from their device yet.</p>') +
      '<div class="rx-chat">' + (rows.join('') || '<p class="rx-muted">No messages yet.</p>') + '</div>' +
      '<form class="rx-form" id="rx-msg-form"><label>Message or shipping note<textarea class="rx-field" name="body" required></textarea></label>' +
      '<button class="rx-btn primary" type="submit">Send encrypted message</button></form></section>';
    var negoBtn = document.getElementById('rx-nego-from-msg');
    if (negoBtn) negoBtn.addEventListener('click', function () {
      TrdNegotiate.open({ listingId: listingId, peer: peer });
    });
    var form = document.getElementById('rx-msg-form');
    if (!form) return;
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var body = ev.target.body.value.trim();
      if (!body || !peerKey.publicJwk) return;
      var envelope = await TrdSwapE2EE.encryptMessage(me.privateJwk, peerKey.publicJwk, body);
      await TrdSwapApi.post('/api/swap/messages', { to: peer, listingId: listingId, envelope: envelope, senderPub: me.publicJwk });
      render();
    });
  }
  render();
})();
