import { toBase64, toHex, utf8 } from '../bytes.js';
import { sodium } from '../sodium.js';

export const NS = {
  Default: 0,
  UserProfile: 2,
  Contacts: 3,
  ConvoInfoVolatile: 4,
  UserGroups: 5
};

export const TTL = {
  CONTENT: 14 * 24 * 3600 * 1000,
  TYPING: 20 * 1000,
  CONFIG: 30 * 24 * 3600 * 1000
};

export function signRequest(id, data) {
  return toBase64(sodium().crypto_sign_detached(utf8(data), id.edSk));
}

export function retrieveRequest(id, namespace, lastHash, now, maxSize) {
  const signature = signRequest(id, `retrieve${namespace === 0 ? '' : namespace}${now}`);
  const params = {
    namespace,
    pubkey: id.sessionId,
    pubkey_ed25519: toHex(id.edPk),
    signature,
    timestamp: now,
    last_hash: lastHash || ''
  };
  if (maxSize !== undefined) params.max_size = maxSize;
  return { method: 'retrieve', params };
}

export function storeRequest(destination, data, ttlMs, now) {
  return {
    method: 'store',
    params: {
      pubkey: destination,
      timestamp: now,
      namespace: 0,
      ttl: ttlMs,
      data: toBase64(data)
    }
  };
}

export function storeOwnRequest(id, namespace, data, ttlMs, now) {
  return {
    method: 'store',
    params: {
      pubkey: id.sessionId,
      pubkey_ed25519: toHex(id.edPk),
      namespace,
      ttl: ttlMs,
      timestamp: now,
      data: toBase64(data),
      signature: signRequest(id, `store${namespace === 0 ? '' : namespace}${now}`)
    }
  };
}

export function deleteHashesRequest(id, hashes) {
  return {
    method: 'delete',
    params: {
      pubkey: id.sessionId,
      pubkey_ed25519: toHex(id.edPk),
      signature: signRequest(id, `delete${hashes.join('')}`),
      messages: hashes
    }
  };
}

export function deleteBeforeRequest(id, namespace, before) {
  return {
    method: 'delete_before',
    params: {
      pubkey: id.sessionId,
      pubkey_ed25519: toHex(id.edPk),
      signature: signRequest(id, `delete_before${namespace === 0 ? '' : namespace}${before}`),
      before,
      namespace
    }
  };
}

export function expireRequest(id, hashes, expiryMs, mode = 'shorten') {
  const params = {
    pubkey: id.sessionId,
    pubkey_ed25519: toHex(id.edPk),
    signature: signRequest(id, `expire${mode}${expiryMs}${hashes.join('')}`),
    messages: hashes,
    expiry: expiryMs
  };
  if (mode === 'shorten') params.shorten = true;
  if (mode === 'extend') params.extend = true;
  return { method: 'expire', params };
}
