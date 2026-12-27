/* Server session for closed-beta members. No preview demo login. */
(function (root) {
  'use strict';
  var cached = null;
  var readyPromise = null;

  function get() { return cached; }

  function set(member) { cached = member; }

  function requireMember() {
    return cached && cached.handle ? cached : null;
  }

  function refresh() {
    if (!root.TrdSwapApi) return Promise.resolve(null);
    return TrdSwapApi.get('/api/swap/me').then(function (data) {
      cached = data && data.member ? data.member : null;
      return cached;
    }).catch(function () {
      cached = null;
      return null;
    });
  }

  function ready() {
    if (!readyPromise) readyPromise = refresh();
    return readyPromise;
  }

  function logout() {
    return TrdSwapApi.post('/api/swap/auth/logout', {}).then(function () {
      cached = null;
      readyPromise = Promise.resolve(null);
    });
  }

  function demoLogin() {
    return null;
  }

  root.TrdSwapSession = {
    get: get,
    set: set,
    requireMember: requireMember,
    refresh: refresh,
    ready: ready,
    logout: logout,
    demoLogin: demoLogin
  };
  if (typeof document !== 'undefined') ready();
})(typeof window !== 'undefined' ? window : globalThis);
