/* Passkey-first closed-beta sign-in. Email codes appear only when the Worker says they are enabled. */
(function () {
  'use strict';
  var root = document.getElementById('rx-signin');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var next = params.get('next') || '/swap-shop/barter/';
  var config = { passkey: true, email: false };

  function bufToB64url(buf) {
    var bytes = new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  function b64urlToBuf(s) {
    var pad = '='.repeat((4 - (s.length % 4)) % 4);
    var b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  async function createPasskey(opt) {
    var cred = await navigator.credentials.create({
      publicKey: {
        challenge: b64urlToBuf(opt.publicKey.challenge),
        rp: opt.publicKey.rp,
        user: {
          id: b64urlToBuf(opt.publicKey.user.id),
          name: opt.publicKey.user.name,
          displayName: opt.publicKey.user.displayName
        },
        pubKeyCredParams: opt.publicKey.pubKeyCredParams,
        authenticatorSelection: opt.publicKey.authenticatorSelection,
        timeout: opt.publicKey.timeout
      }
    });
    return TrdSwapApi.post('/api/swap/auth/passkey/register', {
      challengeId: opt.challengeId,
      response: {
        clientDataJSON: bufToB64url(cred.response.clientDataJSON),
        attestationObject: bufToB64url(cred.response.attestationObject)
      }
    });
  }

  function render(extra) {
    extra = extra || {};
    root.innerHTML = '<section class="rx-card"><p class="rx-kicker">Closed beta</p><h1>Member sign-in</h1>' +
      '<p>Create a passkey on this device. No Google, Facebook, or Apple login.</p>' +
      '<form class="rx-form" id="rx-join-form">' +
      '<label>Handle<input class="rx-field" name="handle" maxlength="24" required placeholder="your handle"></label>' +
      '<label>Invite code<input class="rx-field" name="invite" required placeholder="from the owner"></label>' +
      '<button class="rx-btn primary" type="submit">Create account with a passkey</button></form>' +
      '<p><button type="button" class="rx-btn block" id="rx-passkey-login">Sign in with a passkey</button></p>' +
      (config.emailBound
        ? '<form class="rx-form" id="rx-start-form"><p class="rx-muted">Or use an email one-time code.</p>' +
          '<label>Email<input class="rx-field" name="email" type="email" required></label>' +
          '<button class="rx-btn" type="submit">Email me a one-time code</button></form>'
        : '') +
      '<details class="rx-card"><summary>Owner setup or recover a passkey</summary>' +
      '<form class="rx-form" id="rx-owner-form"><label>Owner email<input class="rx-field" name="email" type="email"></label>' +
      '<label>Owner setup secret<input class="rx-field" name="secret" type="password"></label>' +
      '<button class="rx-btn" type="submit">Start owner setup</button></form>' +
      '<form class="rx-form" id="rx-recover-form"><label>Handle<input class="rx-field" name="handle"></label>' +
      '<label>Recovery code<input class="rx-field" name="code"></label>' +
      '<button class="rx-btn" type="submit">Recover with a new passkey</button></form></details>' +
      '<p class="rx-note" id="rx-signin-status"' + (extra.msg ? '' : ' hidden') + '>' + (extra.msg || '') + '</p></section>';

    document.getElementById('rx-join-form').onsubmit = async function (ev) {
      ev.preventDefault();
      try {
        var opt = await TrdSwapApi.post('/api/swap/auth/passkey/register/options', {
          handle: ev.target.handle.value, invite: ev.target.invite.value
        });
        if (!opt._ok) { render({ msg: opt.error || 'Could not start passkey setup' }); return; }
        var res = await createPasskey(opt);
        if (!res._ok) { render({ msg: res.error || 'Passkey registration failed' }); return; }
        location.href = next;
      } catch (err) {
        render({ msg: 'Passkey registration was cancelled or is unavailable on this device.' });
      }
    };
    document.getElementById('rx-passkey-login').onclick = async function () {
      try {
        var opt = await TrdSwapApi.post('/api/swap/auth/passkey/login/options', {});
        var cred = await navigator.credentials.get({
          publicKey: {
            challenge: b64urlToBuf(opt.publicKey.challenge),
            rpId: opt.publicKey.rpId,
            userVerification: opt.publicKey.userVerification,
            timeout: opt.publicKey.timeout
          }
        });
        var res = await TrdSwapApi.post('/api/swap/auth/passkey/login', {
          challengeId: opt.challengeId,
          id: cred.id,
          response: {
            clientDataJSON: bufToB64url(cred.response.clientDataJSON),
            authenticatorData: bufToB64url(cred.response.authenticatorData),
            signature: bufToB64url(cred.response.signature)
          }
        });
        if (!res._ok) { render({ msg: res.error || 'Passkey sign-in failed' }); return; }
        location.href = next;
      } catch (err) {
        render({ msg: 'Passkey sign-in was cancelled or is unavailable on this device.' });
      }
    };
    var start = document.getElementById('rx-start-form');
    if (start) start.onsubmit = function (ev) {
      ev.preventDefault();
      TrdSwapApi.post('/api/swap/auth/start', { email: start.email.value }).then(function (res) {
        render({ msg: res._ok ? (res.devCode ? 'Local test code: ' + res.devCode : 'If this email can join, a code was sent.') : (res.error || 'Could not start email sign-in') });
      });
    };
    document.getElementById('rx-owner-form').onsubmit = async function (ev) {
      ev.preventDefault();
      var boot = await TrdSwapApi.post('/api/swap/auth/admin-bootstrap', {
        email: ev.target.email.value, secret: ev.target.secret.value, handle: 'owner'
      });
      if (!boot._ok) { render({ msg: boot.error || 'Owner setup rejected' }); return; }
      try {
        var opt = await TrdSwapApi.post('/api/swap/auth/passkey/register/options', {});
        var res = await createPasskey(opt);
        if (!res._ok) { render({ msg: 'Owner session started. Add a passkey from this device when ready.' }); return; }
        location.href = '/swap-shop/barter/admin/';
      } catch (err) {
        location.href = '/swap-shop/barter/admin/';
      }
    };
    document.getElementById('rx-recover-form').onsubmit = async function (ev) {
      ev.preventDefault();
      try {
        var opt = await TrdSwapApi.post('/api/swap/auth/recover', { handle: ev.target.handle.value, code: ev.target.code.value });
        if (!opt._ok) { render({ msg: opt.error || 'Recovery rejected' }); return; }
        var res = await createPasskey(opt);
        if (!res._ok) { render({ msg: res.error || 'Could not save the new passkey' }); return; }
        location.href = next;
      } catch (err) {
        render({ msg: 'Recovery was cancelled or is unavailable on this device.' });
      }
    };
  }

  TrdSwapApi.get('/api/swap/auth/config').then(function (data) {
    config = data || config;
    render();
  }).catch(function () { render(); });
})();
