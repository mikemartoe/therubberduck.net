function b64urlToBuf(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
function bufToB64url(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function api(path, body) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

async function register(setupSecret) {
  const opt = await api('/api/studio/passkey/register/options', { setupSecret });
  const pk = opt.publicKey;
  pk.challenge = b64urlToBuf(pk.challenge);
  pk.user.id = b64urlToBuf(pk.user.id);
  const cred = await navigator.credentials.create({ publicKey: pk });
  await api('/api/studio/passkey/register', {
    challengeId: opt.challengeId,
    clientDataJSON: bufToB64url(cred.response.clientDataJSON),
    attestationObject: bufToB64url(cred.response.attestationObject),
  });
}

async function login() {
  const opt = await api('/api/studio/passkey/login/options', {});
  const pk = opt.publicKey;
  pk.challenge = b64urlToBuf(pk.challenge);
  const cred = await navigator.credentials.get({ publicKey: pk });
  await api('/api/studio/passkey/login', {
    challengeId: opt.challengeId,
    id: cred.id,
    clientDataJSON: bufToB64url(cred.response.clientDataJSON),
    authenticatorData: bufToB64url(cred.response.authenticatorData),
    signature: bufToB64url(cred.response.signature),
  });
}

window.studioLogin = { api, register, login };
