/* Closed-beta sign-in: invite + email one-time code, with optional passkey. */
(function () {
  'use strict';
  var root = document.getElementById('rx-signin');
  if (!root) return;
  var params = new URLSearchParams(location.search);
  var next = params.get('next') || '/swap-shop/barter/';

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

  function render(step, extra) {
    extra = extra || {};
    root.innerHTML = '<section class="rx-card"><p class="rx-kicker">Closed beta</p><h1>Member sign-in</h1>' +
      '<p>Invite-only membership. Sign in with a passkey or an email one-time code. No Google, Facebook, or Apple login.</p>' +
      (step === 'code'
        ? '<form class="rx-form" id="rx-code-form"><label>One-time code<input class="rx-field" name="code" inputmode="numeric" required></label>' +
          '<button class="rx-btn primary" type="submit">Verify code</button></form>'
        : '<form class="rx-form" id="rx-start-form">' +
          '<label>Email<input class="rx-field" name="email" type="email" required></label>' +
          '<label>Handle<input class="rx-field" name="handle" maxlength="24" placeholder="needed for a new account"></label>' +
          '<label>Invite code<input class="rx-field" name="invite" placeholder="needed for a new account"></label>' +
          '<button class="rx-btn primary" type="submit">Email me a one-time code</button></form>' +
          '<p><button type="button" class="rx-btn" id="rx-passkey-login">Sign in with a passkey</button></p>' +
          '<p><button type="button" class="rx-btn" id="rx-passkey-reg">Create account with a passkey</button></p>') +
      '<p class="rx-note" id="rx-signin-status"' + (extra.msg ? '' : ' hidden') + '>' + (extra.msg || '') + '</p></section>';

    var start = document.getElementById('rx-start-form');
    if (start) start.onsubmit = function (ev) {
      ev.preventDefault();
      var payload = { email: start.email.value, handle: start.handle.value, invite: start.invite.value };
      sessionStorage.setItem('rx.signin', JSON.stringify(payload));
      TrdSwapApi.post('/api/swap/auth/start', payload).then(function (res) {
        if (!res._ok) { render('start', { msg: res.error || 'Could not start sign-in' }); return; }
        render('code', { msg: res.devCode ? 'Local test code: ' + res.devCode : 'If this email can join, a code was sent.' });
      });
    };
    var codeForm = document.getElementById('rx-code-form');
    if (codeForm) codeForm.onsubmit = function (ev) {
      ev.preventDefault();
      var saved = {};
      try { saved = JSON.parse(sessionStorage.getItem('rx.signin') || '{}'); } catch (e) {}
      TrdSwapApi.post('/api/swap/auth/verify', { email: saved.email, handle: saved.handle, code: codeForm.code.value }).then(function (res) {
        if (!res._ok) { render('code', { msg: res.error || 'Invalid code' }); return; }
        location.href = next;
      });
    };
    var pkLogin = document.getElementById('rx-passkey-login');
    if (pkLogin) pkLogin.onclick = async function () {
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
        if (!res._ok) { render('start', { msg: res.error || 'Passkey sign-in failed' }); return; }
        location.href = next;
      } catch (err) {
        render('start', { msg: 'Passkey sign-in was cancelled or is unavailable on this device.' });
      }
    };
    var pkReg = document.getElementById('rx-passkey-reg');
    if (pkReg) pkReg.onclick = async function () {
      var email = prompt('Email for this closed-beta account');
      var handle = prompt('Handle');
      var invite = prompt('Invite code');
      try {
        var opt = await TrdSwapApi.post('/api/swap/auth/passkey/register/options', { email: email, handle: handle, invite: invite });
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
        var res = await TrdSwapApi.post('/api/swap/auth/passkey/register', {
          challengeId: opt.challengeId,
          response: {
            clientDataJSON: bufToB64url(cred.response.clientDataJSON),
            attestationObject: bufToB64url(cred.response.attestationObject)
          }
        });
        if (!res._ok) { render('start', { msg: res.error || 'Passkey registration failed' }); return; }
        location.href = next;
      } catch (err) {
        render('start', { msg: 'Passkey registration was cancelled or is unavailable on this device.' });
      }
    };
  }
  render('start');
})();
