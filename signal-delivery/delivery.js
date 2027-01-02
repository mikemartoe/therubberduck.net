(function () {
  var form = document.getElementById('sd-form');
  if (!form) return;
  var msg = document.getElementById('sd-msg');
  var go = document.getElementById('sd-go');
  var phone = document.getElementById('sd-phone');
  var consent = document.getElementById('sd-sms');
  var manage = document.getElementById('sd-manage');
  var manageMsg = document.getElementById('sd-manage-msg');
  var login = document.getElementById('sd-login');
  var loginMsg = document.getElementById('sd-login-msg');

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

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var plan = (form.querySelector('input[name=plan]:checked') || {}).value;
    var email = (document.getElementById('sd-email').value || '').trim();
    var mobile = (phone.value || '').trim();
    var sms = !!consent.checked;
    if (!plan) return setMsg(msg, 'choose a monthly or yearly plan.', true);
    if (!email) return setMsg(msg, 'enter the email that should receive THE SIGNAL.', true);
    if (sms && !mobile) return setMsg(msg, 'add a mobile number, or leave the text box unchecked.', true);
    if (mobile && !sms) return setMsg(msg, 'check the text consent box to add a mobile number, or clear the number for email only.', true);
    go.disabled = true;
    setMsg(msg, 'opening checkout…');
    fetch(apiBase() + '/api/signal-delivery/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        plan: plan,
        email: email,
        phone: mobile,
        sms_consent: sms,
        consent_text: consent.getAttribute('data-consent') || ''
      })
    }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (res.j && res.j.url) {
          location.href = res.j.url;
          return;
        }
        go.disabled = false;
        setMsg(msg, (res.j && res.j.error) || 'checkout is not open yet. this page is a preview.', true);
      })
      .catch(function () {
        go.disabled = false;
        setMsg(msg, 'checkout is not open yet. this page is a preview.', true);
      });
  });

  if (login) {
    login.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (document.getElementById('sd-login-email').value || '').trim();
      if (!email) return setMsg(loginMsg, 'enter the email on the subscription.', true);
      setMsg(loginMsg, 'sending a sign-in link if that email is on file…');
      fetch(apiBase() + '/api/signal-delivery/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: email })
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          setMsg(loginMsg, (res.j && res.j.message) || 'if that email is on file, a sign-in link is on the way.', !res.ok);
        })
        .catch(function () {
          setMsg(loginMsg, 'sign-in links open after the delivery Worker is live.', true);
        });
    });
  }

  if (manage) {
    manage.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (document.getElementById('sd-manage-email').value || '').trim();
      if (!email) return setMsg(manageMsg, 'enter the email on the subscription.', true);
      setMsg(manageMsg, 'sending a manage link if that email is on file…');
      fetch(apiBase() + '/api/signal-delivery/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ email: email })
      }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          setMsg(manageMsg, (res.j && res.j.message) || 'if that email is on file, a manage link is on the way.', !res.ok);
        })
        .catch(function () {
          setMsg(manageMsg, 'manage links open after the delivery Worker is live.', true);
        });
    });
  }
})();
