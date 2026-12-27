/* Compact WebAuthn helpers for ES256 passkeys. */

export function b64url(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function b64urlToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function decodeCbor(bytes, offset = 0) {
  const view = bytes;
  const first = view[offset];
  const major = first >> 5;
  const add = first & 31;
  let i = offset + 1;
  let len = add;
  if (add === 24) { len = view[i]; i += 1; }
  else if (add === 25) { len = (view[i] << 8) | view[i + 1]; i += 2; }
  else if (add === 26) { len = ((view[i] << 24) | (view[i + 1] << 16) | (view[i + 2] << 8) | view[i + 3]) >>> 0; i += 4; }
  if (major === 0) return { value: len, offset: i };
  if (major === 1) return { value: -1 - len, offset: i };
  if (major === 2) return { value: view.slice(i, i + len), offset: i + len };
  if (major === 3) return { value: new TextDecoder().decode(view.slice(i, i + len)), offset: i + len };
  if (major === 4) {
    const arr = [];
    for (let n = 0; n < len; n++) {
      const item = decodeCbor(view, i);
      arr.push(item.value);
      i = item.offset;
    }
    return { value: arr, offset: i };
  }
  if (major === 5) {
    const map = new Map();
    for (let n = 0; n < len; n++) {
      const k = decodeCbor(view, i);
      const v = decodeCbor(view, k.offset);
      map.set(k.value, v.value);
      i = v.offset;
    }
    return { value: map, offset: i };
  }
  throw new Error('unsupported cbor');
}

function coseToJwk(cose) {
  const kty = cose.get(1);
  const alg = cose.get(3);
  const crv = cose.get(-1);
  const x = cose.get(-2);
  const y = cose.get(-3);
  if (kty !== 2 || alg !== -7 || crv !== 1) throw new Error('only ES256 passkeys are supported');
  return { kty: 'EC', crv: 'P-256', x: b64url(x), y: b64url(y), ext: true };
}

export function parseAttestation(attestationObject) {
  const decoded = decodeCbor(attestationObject).value;
  const authData = decoded.get('authData');
  const credIdLen = (authData[53] << 8) | authData[54];
  const credId = authData.slice(55, 55 + credIdLen);
  const coseBytes = authData.slice(55 + credIdLen);
  const cose = decodeCbor(coseBytes).value;
  return {
    credId: b64url(credId),
    publicJwk: coseToJwk(cose),
    signCount: (authData[33] << 24) | (authData[34] << 16) | (authData[35] << 8) | authData[36],
    authData
  };
}

export async function verifyRpId(authenticatorData, rpId) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rpId)));
  if (authenticatorData.length < 37) throw new Error('authenticator data too short');
  for (let i = 0; i < 32; i++) {
    if (authenticatorData[i] !== hash[i]) throw new Error('rpId hash mismatch');
  }
  if ((authenticatorData[32] & 0x01) === 0) throw new Error('user presence required');
}

export async function verifyClientData(clientDataJSON, expectedType, expectedChallenge, expectedOrigin) {
  const data = JSON.parse(new TextDecoder().decode(clientDataJSON));
  if (data.type !== expectedType) throw new Error('webauthn type mismatch');
  if (data.challenge !== expectedChallenge) throw new Error('webauthn challenge mismatch');
  if (expectedOrigin && data.origin !== expectedOrigin && !String(data.origin).startsWith('http://127.0.0.1') && !String(data.origin).startsWith('http://localhost')) {
    throw new Error('webauthn origin mismatch');
  }
  return data;
}

export async function verifyAssertion({ publicJwk, authenticatorData, clientDataJSON, signature }) {
  const key = await crypto.subtle.importKey('jwk', publicJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataJSON));
  const signed = concat(authenticatorData, clientHash);
  const sig = derToRaw(signature);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, signed);
  if (!ok) throw new Error('passkey signature failed');
}

function derToRaw(sig) {
  if (sig.length === 64) return sig;
  let offset = 2;
  if (sig[1] & 0x80) offset += sig[1] & 0x7f;
  if (sig[offset] !== 0x02) return sig;
  const rLen = sig[offset + 1];
  let r = sig.slice(offset + 2, offset + 2 + rLen);
  offset = offset + 2 + rLen;
  const sLen = sig[offset + 1];
  let s = sig.slice(offset + 2, offset + 2 + sLen);
  if (r.length > 32) r = r.slice(r.length - 32);
  if (s.length > 32) s = s.slice(s.length - 32);
  const out = new Uint8Array(64);
  out.set(r, 32 - r.length);
  out.set(s, 64 - s.length);
  return out;
}
