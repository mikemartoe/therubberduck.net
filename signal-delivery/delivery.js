(function () {
  var form = document.getElementById('sd-form');
  if (!form) return;
  var msg = document.getElementById('sd-msg');
  var go = document.getElementById('sd-go');
  var phone = document.getElementById('sd-phone');
  var consent = document.getElementById('sd-sms');
  var phoneWrap = document.getElementById('sd-phone-wrap');
  var smsWrap = document.getElementById('sd-sms-wrap');
  var manage = document.getElementById('sd-manage');
  var manageMsg = document.getElementById('sd-manage-msg');
  var login = document.getElementById('sd-login');
  var loginMsg = document.getElementById('sd-login-msg');
  var resub = document.getElementById('sd-resub');
  var resubMsg = document.getElementById('sd-resub-msg');
  var smsOn = false;

  function apiBase() {
    if (location.hostname === 'therubberduck.net' || location.hostname === 'www.therubberduck.net') {
      return '';
    }
    return 'https://therubberduck.net';
  }

  function setMsg(el, text, err) {
    el.textContent = text || '';
    el.classList.toggle('err', !!err);
  }

  fetch(apiBase() + '/api/signal-delivery/health', { headers: { Accept: 'application/json' } })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      smsOn = !!(j && j.smsEnabled);
      if (smsOn) {
        if (phoneWrap) phoneWrap.hidden = false;
        if (smsWrap) smsWrap.hidden = false;
      }
    })
    .catch(function () { /* texts stay hidden while the preview Worker is offline */ });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var plan = (form.querySelector('input[name=plan]:checked') || {}).value;
    var email = (document.getElementById('sd-email').value || '').trim();
    var mobile = smsOn && phone ? (phone.value || '').trim() : '';
    var sms = smsOn && consent ? !!consent.checked : false;
    if (!plan) return setMsg(msg, 'Choose a monthly or yearly plan.', true);
    if (!email) return setMsg(msg, 'Enter the email that should receive THE SIGNAL.', true);
    if (sms && !mobile) return setMsg(msg, 'Add a mobile number, or leave the text box unchecked.', true);
    if (mobile && !sms) return setMsg(msg, 'Check the text consent box to add a mobile number, or clear the number for email only.', true);
    go.disabled = true;
    setMsg(msg, 'Opening checkout…');
    fetch(apiBase() + '/api/signal-delivery/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        plan: plan,
        email: email,
        phone: mobile,
        sms_consent: sms,
        consent_text: sms && consent ? (consent.getAttribute('data-consent') || '') : ''
      })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); })
      .then(function (res) {
        if (res.j && res.j.url) {
          location.href = res.j.url;
          return;
        }
        go.disabled = false;
        if (res.j && res.j.manage) {
          setMsg(msg, res.j.error || 'This email already has an active subscription. Use cancel or manage.', true);
          var box = document.getElementById('cancel-box');
          if (box) box.scrollIntoView({ behavior: 'smooth' });
          return;
        }
        setMsg(msg, (res.j && res.j.error) || 'Checkout is not open yet. This page is a preview.', true);
      })
      .catch(function () {
        go.disabled = false;
        setMsg(msg, 'Checkout is not open yet. This page is a preview.', true);
      });
  });

  if (login) {
    login.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (document.getElementById('sd-login-email').value || '').trim();
      if (!email) return setMsg(loginMsg, 'Enter the email on the subscription.', true);
      setMsg(loginMsg, 'Sending a sign-in link if that email is on file…');
      fetch(apiBase() + '/api/signal-delivery/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: email })
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          setMsg(loginMsg, (res.j && res.j.message) || 'If that email is on file, a sign-in link is on the way.', !res.ok);
        })
        .catch(function () {
          setMsg(loginMsg, 'Sign-in links open after the delivery Worker is live.', true);
        });
    });
  }

  if (manage) {
    manage.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (document.getElementById('sd-manage-email').value || '').trim();
      if (!email) return setMsg(manageMsg, 'Enter the email on the subscription.', true);
      setMsg(manageMsg, 'Opening a fresh cancel page…');
      fetch(apiBase() + '/api/signal-delivery/portal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: email })
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (res.j && res.j.url) {
            location.href = res.j.url;
            return;
          }
          setMsg(manageMsg, 'Sending a manage and cancel link if that email is on file…');
          return fetch(apiBase() + '/api/signal-delivery/manage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ email: email })
          }).then(function (r) { return r.json(); }).then(function (j) {
            setMsg(manageMsg, (j && j.message) || 'If that email is on file, a manage and cancel link is on the way.');
          });
        })
        .catch(function () {
          setMsg(manageMsg, 'Cancel and manage open after the delivery Worker is live.', true);
        });
    });
  }

  if (resub) {
    resub.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (document.getElementById('sd-resub-email').value || '').trim();
      if (!email) return setMsg(resubMsg, 'Enter the email on the subscription.', true);
      setMsg(resubMsg, 'Turning delivery email back on if that subscription is active…');
      fetch(apiBase() + '/api/signal-delivery/resubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: email })
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          setMsg(resubMsg, (res.j && (res.j.message || res.j.error)) || 'If that email has an active delivery subscription, delivery email is on again.', !res.ok);
        })
        .catch(function () {
          setMsg(resubMsg, 'Email resubscribe opens after the delivery Worker is live.', true);
        });
    });
  }
})();
