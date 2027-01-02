/* Subscriber check for pages such as /gttf/.
   Load this file at startup. isSignalSubscriber() returns a plain true or false,
   never a Promise. The value is preloaded and cached. */
(function (w) {
  var cached = false;
  var readyResolve;
  var ready = new Promise(function (resolve) { readyResolve = resolve; });

  function apiBase() {
    try {
      if (location.hostname === 'therubberduck.net' || location.hostname === 'www.therubberduck.net') return '';
    } catch (e) {}
    return 'https://therubberduck.net';
  }

  function isSignalSubscriber() {
    return cached === true;
  }

  function preload() {
    return fetch(apiBase() + '/api/signal-delivery/subscriber', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' }
    }).then(function (res) {
      if (!res.ok) return false;
      return res.json().then(function (data) {
        return !!(data && data.subscriber);
      });
    }).catch(function () {
      return false;
    }).then(function (ok) {
      cached = ok === true;
      readyResolve(cached);
      return cached;
    });
  }

  w.isSignalSubscriber = isSignalSubscriber;
  w.TRDSignal = w.TRDSignal || {};
  w.TRDSignal.isSignalSubscriber = isSignalSubscriber;
  w.TRDSignal.preload = preload;
  w.TRDSignal.ready = ready;
  w.TRDSignal.cached = function () { return cached === true; };
  preload();
})(window);
