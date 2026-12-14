import { toHex } from './bytes.js';
import { sodium, sodiumReady } from './sodium.js';

export async function identityFromSeed(seed) {
  await sodiumReady();
  if (seed.length !== 32) throw new Error('seed must be 32 bytes');
  const s = sodium();
  const kp = s.crypto_sign_seed_keypair(seed);
  const xPk = s.crypto_sign_ed25519_pk_to_curve25519(kp.publicKey);
  const xSk = s.crypto_sign_ed25519_sk_to_curve25519(kp.privateKey);
  return {
    seed: seed.slice(),
    edPk: kp.publicKey,
    edSk: kp.privateKey,
    xPk,
    xSk,
    sessionId: `05${toHex(xPk)}`,
  };
}

export function wipeIdentity(id) {
  if (!id) return;
  id.seed.fill(0);
  id.edSk.fill(0);
  id.xSk.fill(0);
}

export function isSessionId(str) {
  return /^05[0-9a-f]{64}$/.test(str);
}

export function sessionIdToX25519(sessionId) {
  if (!isSessionId(sessionId)) throw new Error('not a valid Account ID');
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = parseInt(sessionId.substr(2 + i * 2, 2), 16);
  return out;
}

export function shortId(sessionId) {
  return `${sessionId.slice(0, 6)}…${sessionId.slice(-4)}`;
}
