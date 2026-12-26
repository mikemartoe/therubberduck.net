/* E2EE trade messages. Browser encrypts; preview store keeps ciphertext only. */
(function () {
  'use strict';
  var root = document.getElementById('bb-messages') || document.getElementById('rx-messages');
  if (!root) return;
  var member = TrdSwapSession.requireMember();
  var params = new URLSearchParams(location.search);
  var peer = (params.get('with') || 'duckcards').replace(/^@+/, '');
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
    if (!member) {
      member = TrdSwapSession.demoLogin('previewduck');
    }
    var me = await identityFor(member.handle);
    var them = await identityFor(peer);
    var msgs = TrdSwapStore.loadMessages().filter(function (m) {
      return (m.from === member.handle && m.to === peer) || (m.from === peer && m.to === member.handle);
    });
    var rows = [];
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      var text = await TrdSwapE2EE.decryptMessage(me.privateJwk, them.publicJwk, m.envelope);
      rows.push('<div class="rx-bubble"><b>@' + esc(m.from) + '</b><p>' + esc(text) + '</p>' +
        '<p class="rx-meta">Ciphertext only: ' + esc(m.envelope.ciphertext.slice(0, 24)) + '…</p></div>');
    }
    root.innerHTML = '<section class="rx-card"><h1>Encrypted messages with @' + esc(peer) + '</h1>' +
      '<p class="rx-muted">Encrypted in the browser with ECDH P-256 and AES-GCM. Private keys stay on this device. The site does not hold escrow.</p>' +
      '<div class="rx-chat">' + (rows.join('') || '<p class="rx-muted">No messages yet.</p>') + '</div>' +
      '<form class="rx-form" id="rx-msg-form"><label>Message or shipping note<textarea class="rx-field" name="body" required></textarea></label>' +
      '<button class="rx-btn primary" type="submit">Send encrypted message</button></form></section>';
    document.getElementById('rx-msg-form').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var body = ev.target.body.value.trim();
      if (!body) return;
      var envelope = await TrdSwapE2EE.encryptMessage(me.privateJwk, them.publicJwk, body);
      var all = TrdSwapStore.loadMessages();
      all.push({ id: 'msg-' + Date.now().toString(36), from: member.handle, to: peer, listingId: listingId, envelope: envelope, at: new Date().toISOString() });
      TrdSwapStore.saveMessages(all);
      fetch('/api/swap/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-swap-member': member.handle },
        body: JSON.stringify({ from: member.handle, to: peer, envelope: envelope })
      }).catch(function () {});
      render();
    });
  }
  render();
})();
