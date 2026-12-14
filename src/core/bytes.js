import crypto from 'crypto';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function utf8(str) {
  return encoder.encode(str);
}

export function fromUtf8(bytes, ignoreErrors = false) {
  if (ignoreErrors) {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  return decoder.decode(bytes);
}

export function toHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function fromHex(hex) {
  if (hex.length % 2 !== 0) throw new Error('Invalid hex string');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

export function toBase64(bytes) {
  return Buffer.from(bytes).toString('base64');
}

export function fromBase64(str) {
  return new Uint8Array(Buffer.from(str, 'base64'));
}

export function concat(...arrays) {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

export function u32le(n) {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
}

export function copyBytes(bytes) {
  const out = new Uint8Array(bytes.length);
  out.set(bytes);
  return out;
}

export function isBase64(str) {
  try {
    return Buffer.from(str, 'base64').toString('base64') === str;
  } catch {
    return false;
  }
}

export function randomBytes(n) {
  return new Uint8Array(crypto.randomBytes(n));
}
