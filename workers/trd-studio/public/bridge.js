(function () {
  if (window.__trdStudioBridge) return;
  window.__trdStudioBridge = true;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'IFRAME', 'VIDEO', 'AUDIO']);

  function send(msg) {
    parent.postMessage(Object.assign({ source: 'trd-studio' }, msg), '*');
  }

  function cssPath(el) {
    if (!el || el === document.body) return 'body';
    const parts = [];
    while (el && el.nodeType === 1 && parts.length < 6) {
      let part = el.tagName.toLowerCase();
      if (el.id) { parts.unshift('#' + el.id); break; }
      const parent = el.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === el.tagName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(el) + 1) + ')';
      }
      parts.unshift(part);
      el = parent;
    }
    return parts.join('>');
  }

  document.addEventListener('click', function (e) {
    const ticket = e.target.closest && e.target.closest('.ticket, a.ticket');
    if (ticket && ticket.dataset.id) {
      e.preventDefault();
      e.stopPropagation();
      send({ type: 'movie', id: ticket.dataset.id });
      return;
    }
    const img = e.target.closest && e.target.closest('img');
    if (img && img.getAttribute('src')) {
      e.preventDefault();
      send({
        type: 'image',
        src: img.getAttribute('src'),
        hint: cssPath(img),
      });
      return;
    }
    const link = e.target.closest && e.target.closest('a[href]');
    const editable = e.target.closest && e.target.closest('h1,h2,h3,h4,p,li,span,figcaption,blockquote,td,th,label,button,.tt,.desc');
    if (editable && !SKIP.has(editable.tagName) && !editable.closest('script')) {
      e.preventDefault();
      const original = editable.textContent;
      editable.setAttribute('contenteditable', 'true');
      editable.focus();
      send({
        type: 'select',
        text: original,
        html: editable.innerHTML,
        path: cssPath(editable),
      });
      editable.addEventListener('blur', function onBlur() {
        editable.removeEventListener('blur', onBlur);
        editable.removeAttribute('contenteditable');
        const next = editable.textContent;
        if (next !== original) {
          send({
            type: 'text',
            original: original,
            next: next,
            before: '',
            after: '',
          });
        }
      }, { once: true });
    }
    if (link && e.altKey) {
      e.preventDefault();
      const href = prompt('Link address', link.getAttribute('href') || '');
      if (href != null && href !== link.getAttribute('href')) {
        send({ type: 'attr', attr: 'href', original: link.getAttribute('href'), next: href, hint: '' });
        link.setAttribute('href', href);
      }
    }
  }, true);

  document.addEventListener('play', function (e) {
    e.target.pause && e.target.pause();
  }, true);

  send({ type: 'ready', title: document.title, path: location.pathname });
})();
