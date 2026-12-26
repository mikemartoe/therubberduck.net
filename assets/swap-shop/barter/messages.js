/* E2EE trade messages. Browser encrypts; preview store/Worker only keep ciphertext. */
(function () {
  'use strict';
  var root = document.getElementById('bb-messages');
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
      root.innerHTML = '<section class="bb-card"><p class="bb-warn">Messaging is for signed-in members.</p>' +
        '<button type="button" class="ss-btn primary" id="bb-demo-login">Continue as preview member</button></section>';
      document.getElementById('bb-demo-login').onclick = function () {
        TrdSwapSession.demoLogin('previewduck');
        location.reload();
      };
      return;
    }
    var me = await identityFor(member.handle);
    var them = await identityFor(peer);
    var msgs = TrdSwapStore.loadMessages().filter(function (m) {
      return (m.from === member.handle && m.to === peer) || (m.from === peer && m.to === member.handle);
    });
    var rows = [];
    for (var i = 0; i < msgs.length; i++) {
      var m = msgs[i];
      var mine = m.from === member.handle;
      var senderKeys = TrdSwapStore.loadKeys()[m.from];
      var readerPriv = mine ? me.privateJwk : me.privateJwk;
      var otherPub = mine ? them.publicJwk : senderKeys.publicJwk;
      var text = await TrdSwapE2EE.decryptMessage(readerPriv, otherPub, m.envelope);
      rows.push('<div class="bb-msg' + (mine ? ' me' : '') + '"><b>@' + esc(m.from) + '</b><p>' + esc(text) + '</p>' +
        '<p class="bb-muted">Stored ciphertext only: ' + esc(m.envelope.ciphertext.slice(0, 24)) + '…</p></div>');
    }
    root.innerHTML = '<section class="bb-card"><h2>Encrypted messages with @' + esc(peer) + '</h2>' +
      '<p>Messages and shipping addresses are encrypted in the browser with ECDH P-256 and AES-GCM. The preview store keeps ciphertext only. Private keys never leave this browser.</p>' +
      '<div class="bb-thread">' + (rows.join('') || '<p class="bb-muted">No messages yet.</p>') + '</div>' +
      '<form class="bb-form" id="bb-msg-form"><label>Message or shipping note<textarea name="body" required></textarea></label>' +
      '<button class="ss-btn primary" type="submit">Send encrypted message</button></form>' +
      '<p class="bb-muted">Sandbox: open a second preview handle by sending as this member, then switch the demo peer. Use the same browser so both demo identities can decrypt.</p></section>';
    document.getElementById('bb-msg-form').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var body = ev.target.body.value.trim();
      if (!body) return;
      var envelope = await TrdSwapE2EE.encryptMessage(me.privateJwk, them.publicJwk, body);
      var all = TrdSwapStore.loadMessages();
      all.push({
        id: 'msg-' + Date.now().toString(36),
        from: member.handle,
        to: peer,
        listingId: listingId,
        envelope: envelope,
        at: new Date().toISOString()
      });
      TrdSwapStore.saveMessages(all);
      try {
        await fetch('/api/swap/messages', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-swap-member': member.handle },
          body: JSON.stringify({ from: member.handle, to: peer, envelope: envelope })
        });
      } catch (e) { /* preview still works offline */ }
      render();
    });
  }
  render();
})();
