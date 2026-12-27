/* Same-origin Swap Shop API client. Session cookie is HttpOnly. */
(function (root) {
  'use strict';
  function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ 'content-type': 'application/json' }, opts.headers || {});
    return fetch(path, {
      method: opts.method || 'GET',
      credentials: 'include',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      var type = res.headers.get('content-type') || '';
      if (type.indexOf('application/json') >= 0) {
        return res.json().then(function (data) {
          data._status = res.status;
          data._ok = res.ok;
          return data;
        });
      }
      return { _ok: res.ok, _status: res.status };
    });
  }
  root.TrdSwapApi = {
    get: function (path) { return api(path); },
    post: function (path, body) { return api(path, { method: 'POST', body: body || {} }); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
