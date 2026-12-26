/* Preview member session. Public listing cards show handles only. */
(function (root) {
  'use strict';
  var KEY = 'trd.swapBarter.member.v1';
  function get() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
  }
  function set(member) {
    localStorage.setItem(KEY, JSON.stringify(member));
  }
  function requireMember() {
    var m = get();
    if (m && m.handle) return m;
    return null;
  }
  function demoLogin(handle) {
    var h = String(handle || 'previewduck').replace(/^@+/, '');
    var m = { handle: h, verified: true, preview: true };
    set(m);
    return m;
  }
  root.TrdSwapSession = { get: get, set: set, requireMember: requireMember, demoLogin: demoLogin };
})(typeof window !== 'undefined' ? window : globalThis);
