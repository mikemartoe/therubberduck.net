/* Evening Scripture signup.
   Scripture checkbox -> official MailerLite embed (form W4SyZn, Daily Scripture group, double opt-in, reCAPTCHA).
   Newsletter checkbox -> Substack handoff, same as the rest of the site.
   Both ticked: both happen. Neither: we stop and ask. */
(function () {
  var SUB = 'https://therubberduck78.substack.com/subscribe';
  var box = document.querySelector('.es-form-col');
  if (!box) return;
  var msg = box.querySelector('.signup-msg');
  var scriptureCb = document.getElementById('es-opt-scripture') || document.getElementById('join-opt-scripture');
  var sauceCb = document.getElementById('es-opt-sauce') || document.getElementById('join-opt-sauce');

  function say(text, isErr) {
    if (!msg) return;
    msg.className = isErr ? 'signup-msg err' : 'signup-msg';
    msg.innerHTML = text;
  }
  function ticked(el) { return !!(el && el.checked); }
  function emailOf(form) {
    var input = form && form.querySelector('input[type="email"], input[name="fields[email]"], input[name="email"]');
    return input ? String(input.value || '').trim() : '';
  }
  function openSubstack(email) {
    var url = SUB + '?utm_source=therubberduck.net&utm_medium=evening-scripture';
    if (email) url += '&email=' + encodeURIComponent(email);
    var win = window.open(url, '_blank', 'noopener');
    return !!win;
  }
  function restyle(form) {
    var btn = form.querySelector('button.primary, button[type="submit"]');
    if (btn && !btn.getAttribute('data-es-label')) {
      var page = location.pathname.indexOf('join') !== -1 ? 'Join the list' : 'Sign me up';
      if ((btn.textContent || '').trim() && (btn.textContent || '').trim() !== 'Loading...') {
        btn.textContent = page;
        btn.setAttribute('data-es-label', '1');
      }
    }
    if (!document.getElementById('es-ml-skin')) {
      var s = document.createElement('style');
      s.id = 'es-ml-skin';
      s.textContent = [
        '.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-fieldRow input{background:#0d0b08!important;color:#f3ead6!important;border:1px solid #4a3716!important;border-radius:6px!important;padding:12px 16px!important;font-size:16px!important;width:100%!important;box-sizing:border-box!important;}',
        '.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-embedSubmit button{background:#e3a82b!important;color:#140e05!important;border:0!important;border-radius:6px!important;font-weight:800!important;padding:12px 16px!important;cursor:pointer!important;}',
        '.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-embedSubmit button:hover{background:#ffcc5a!important;}',
        '.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-recaptcha{float:none!important;margin:12px auto 8px!important;width:auto!important;display:flex!important;justify-content:center!important;}',
        '.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-embedContent,.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-embedContent h4,.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-embedContent p{display:none!important;}',
        '@media (min-width:481px){.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-block-form{display:flex!important;flex-wrap:wrap!important;gap:8px!important;align-items:flex-start!important;}.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-formContent{flex:1!important;}.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-embedSubmit{flex:none!important;margin:0!important;}.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-recaptcha{flex:1 0 100%!important;}}',
        '@media (max-width:480px){.es-ml #mlb2-49512985.ml-form-embedContainer .ml-form-embedWrapper .ml-form-embedBody .ml-form-embedSubmit button{width:100%!important;}}'
      ].join('');
      document.head.appendChild(s);
    }
  }
  function ready(form) {
    if (form.getAttribute('data-es-bound') === '1') return;
    form.setAttribute('data-es-bound', '1');
    restyle(form);
    form.addEventListener('submit', function (ev) {
      var wantScripture = ticked(scriptureCb);
      var wantSauce = ticked(sauceCb);
      if (!wantScripture && !wantSauce) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        say('Tick at least one: the evening scripture, the newsletter, or both.', true);
        return;
      }
      var email = emailOf(form);
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        say('Enter a valid email address.', true);
        return;
      }
      if (!wantScripture && wantSauce) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        var opened = openSubstack(email);
        say('Almost there. Press <b>subscribe</b> on the Substack tab ' +
            (opened ? 'that just opened' : 'here') +
            ' to join the weekly newsletter. The evening scripture was left unticked, so it was not added.', false);
        return;
      }
      if (wantSauce) openSubstack(email);
      /* Scripture is ticked: let MailerLite's official handler run (it owns reCAPTCHA and the POST). */
      if (wantSauce) {
        say('Check the confirmation email for Evening Scripture, and press <b>subscribe</b> on the Substack tab for the weekly newsletter.', false);
      } else {
        say('Check your email to confirm Daily Evening Scripture. Nothing is sent until you confirm.', false);
      }
    }, true);
  }

  function findForm() {
    return box.querySelector('form.ml-block-form, .ml-embedded form, form[action*="mailerlite.com"]');
  }
  function hook() {
    var form = findForm();
    if (form) ready(form);
    return !!form;
  }
  if (hook()) return;
  var n = 0;
  var t = setInterval(function () {
    n += 1;
    if (hook() || n > 40) clearInterval(t);
  }, 250);
})();
