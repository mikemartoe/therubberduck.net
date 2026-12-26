/* Client-side E2EE for Swap Shop trade messages.
   ECDH P-256 + AES-GCM. Private keys stay in the browser. */
(function (root) {
  'use strict';

  function subtle() {
    var c = root.crypto || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!c || !c.subtle) throw new Error('Web Crypto unavailable');
    return c.subtle;
  }

  function bufToB64(buf) {
    var bytes = new Uint8Array(buf);
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function b64ToBuf(b64) {
    var s = atob(b64);
    var bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes.buffer;
  }

  async function generateIdentity() {
    var pair = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
    var pub = await subtle().exportKey('jwk', pair.publicKey);
    var priv = await subtle().exportKey('jwk', pair.privateKey);
    return { publicJwk: pub, privateJwk: priv };
  }

  async function importPrivate(jwk) {
    return subtle().importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  }
  async function importPublic(jwk) {
    return subtle().importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  }

  async function deriveAes(privateJwk, publicJwk) {
    var priv = await importPrivate(privateJwk);
    var pub = await importPublic(publicJwk);
    return subtle().deriveKey(
      { name: 'ECDH', public: pub },
      priv,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function encryptMessage(privateJwk, recipientPublicJwk, plaintext) {
    var key = await deriveAes(privateJwk, recipientPublicJwk);
    var iv = (root.crypto || globalThis.crypto).getRandomValues(new Uint8Array(12));
    var encoded = new TextEncoder().encode(String(plaintext));
    var cipher = await subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, encoded);
    return {
      alg: 'ECDH-P256+AES-GCM',
      iv: bufToB64(iv.buffer),
      ciphertext: bufToB64(cipher)
    };
  }

  async function decryptMessage(privateJwk, senderPublicJwk, envelope) {
    var key = await deriveAes(privateJwk, senderPublicJwk);
    var iv = new Uint8Array(b64ToBuf(envelope.iv));
    var plain = await subtle().decrypt({ name: 'AES-GCM', iv: iv }, key, b64ToBuf(envelope.ciphertext));
    return new TextDecoder().decode(plain);
  }

  function serverSeesCiphertextOnly(envelope) {
    if (!envelope || !envelope.ciphertext || !envelope.iv) return false;
    var blob = JSON.stringify(envelope);
    return blob.indexOf('plaintext') === -1;
  }

  var api = {
    generateIdentity: generateIdentity,
    encryptMessage: encryptMessage,
    decryptMessage: decryptMessage,
    serverSeesCiphertextOnly: serverSeesCiphertextOnly
  };
  root.TrdSwapE2EE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
