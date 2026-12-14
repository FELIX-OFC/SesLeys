import { concat, fromBase64, fromUtf8, isBase64, toHex, u32le, utf8, copyBytes } from '../bytes.js';
import { sodium } from '../sodium.js';
import crypto from 'crypto';

export class OnionPathError extends Error {
  constructor(httpStatus, text, nodeNotFound) {
    super(`onion path error ${httpStatus}${text ? `: ${text.slice(0, 120)}` : ''}`);
    this.name = 'OnionPathError';
    this.httpStatus = httpStatus;
    this.text = text;
    this.nodeNotFound = nodeNotFound;
  }
}

const LOKI_SALT = utf8('LOKI');

async function deriveSymmetricKey(theirX25519, ourSk) {
  const shared = sodium().crypto_scalarmult(ourSk, theirX25519);
  const hmac = crypto.createHmac('sha256', LOKI_SALT);
  hmac.update(shared);
  const out = new Uint8Array(hmac.digest());
  shared.fill(0);
  return out;
}

export async function aesGcmEncrypt(key, plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', copyBytes(key), iv);
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return concat(iv, ct, tag);
}

export async function aesGcmDecrypt(key, data) {
  if (data.length < 12 + 16) throw new Error('onion response too short');
  const iv = data.subarray(0, 12);
  const tag = data.subarray(data.length - 16);
  const ct = data.subarray(12, data.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', copyBytes(key), iv);
  decipher.setAuthTag(tag);
  return new Uint8Array(Buffer.concat([decipher.update(ct), decipher.final()]));
}

export async function encryptForX25519(x25519Hex, plaintext) {
  const s = sodium();
  const eph = s.crypto_box_keypair();
  const pk = s.from_hex(x25519Hex);
  const symmetricKey = await deriveSymmetricKey(pk, eph.privateKey);
  eph.privateKey.fill(0);
  const ciphertext = await aesGcmEncrypt(symmetricKey, plaintext);
  return { ciphertext, symmetricKey, ephemeralKey: eph.publicKey };
}

function withJson(ciphertext, json) {
  return concat(u32le(ciphertext.length), ciphertext, utf8(JSON.stringify(json)));
}

export async function buildSnodeOnion(path, target, rpc) {
  const body = utf8(JSON.stringify({ jsonrpc: '2.0', method: rpc.method, params: rpc.params }));
  const inner = withJson(body, { headers: { 'Content-Type': 'application/json' }, body: null });
  const dest = await encryptForX25519(target.x25519, inner);
  let ctx = dest;
  for (let i = path.length - 1; i >= 0; i--) {
    let routing;
    if (i === path.length - 1) {
      routing = { destination: target.ed25519, ephemeral_key: toHex(ctx.ephemeralKey) };
    } else {
      routing = { destination: path[i + 1].ed25519, ephemeral_key: toHex(ctx.ephemeralKey) };
    }
    ctx = await encryptForX25519(path[i].x25519, withJson(ctx.ciphertext, routing));
  }
  const payload = withJson(ctx.ciphertext, { ephemeral_key: toHex(ctx.ephemeralKey) });
  return { payload, key: dest.symmetricKey };
}

function checkPath(httpStatus, body) {
  if (httpStatus === 200) return;
  let text = '';
  try {
    text = fromUtf8(body, true);
  } catch {
    text = '';
  }
  const nnf = text.startsWith('Next node not found: ') ? text.slice(20).trim() : null;
  throw new OnionPathError(httpStatus, text, nnf);
}

export async function parseSnodeOnionResponse(httpStatus, body, key) {
  checkPath(httpStatus, body);
  let text = fromUtf8(body).trim();
  if (!text) throw new OnionPathError(httpStatus, 'empty response', null);
  try {
    const j = JSON.parse(text);
    if (j && typeof j.result === 'string') text = j.result;
  } catch {}
  if (!isBase64(text)) throw new OnionPathError(httpStatus, 'response is not base64', null);
  const plain = await aesGcmDecrypt(key, fromBase64(text));
  const j = JSON.parse(fromUtf8(plain));
  const status = typeof j.status_code === 'number' ? j.status_code : j.status;
  const b = typeof j.body === 'string' ? j.body : JSON.stringify(j.body ?? j);
  return { status: typeof status === 'number' ? status : 0, body: b };
}
