/* Subscriber check for pages such as /gttf/.
   Load this file, then call:
     const ok = await isSignalSubscriber();
   It asks GET /api/signal-delivery/subscriber with the signed cookie
   set after checkout claim or magic-link login. */
(function (w) {
  async function isSignalSubscriber() {
    try {
      var res = await fetch('/api/signal-delivery/subscriber', {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' }
      });
      if (!res.ok) return false;
      var data = await res.json();
      return !!(data && data.subscriber);
    } catch (e) {
      return false;
    }
  }
  w.isSignalSubscriber = isSignalSubscriber;
  w.TRDSignal = w.TRDSignal || {};
  w.TRDSignal.isSignalSubscriber = isSignalSubscriber;
})(window);
