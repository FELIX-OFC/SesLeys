import { sodium, sodiumReady } from './sodium.js';
import { SignalService } from './proto.js';
import { concat } from './bytes.js';

export function removeMessagePadding(data) {
  if (!data || data.byteLength === 0) return data;
  const blockSize = 16;
  const len = data.byteLength;
  if (len < blockSize) return data;
  const lastBlock = data.subarray(len - blockSize);
  const firstNonZero = lastBlock.findIndex(b => b !== 0);
  if (firstNonZero === -1) {
    return data.subarray(0, len - blockSize);
  }
  return data.subarray(0, len - blockSize + firstNonZero);
}

export async function cryptoBoxSealOpen(ciphertext, recipientX25519PublicKey, recipientX25519PrivateKey) {
  await sodiumReady();
  return sodium().crypto_box_seal_open(ciphertext, recipientX25519PublicKey, recipientX25519PrivateKey);
}

export async function cryptoBoxSeal(plaintext, recipientX25519PublicKey) {
  await sodiumReady();
  return sodium().crypto_box_seal(plaintext, recipientX25519PublicKey);
}

export function ed25519Verify(signature, message, publicKey) {
  try {
    return sodium().crypto_sign_verify_detached(signature, message, publicKey);
  } catch {
    return false;
  }
}

export function ed25519PublicKeyToX25519(ed25519PublicKey) {
  return sodium().crypto_sign_ed25519_pk_to_curve25519(ed25519PublicKey);
}

export function ed25519Sign(message, privateKey) {
  return sodium().crypto_sign_detached(message, privateKey);
}

export function extractContent(messageBase64) {
  const dataPlaintext = Buffer.from(messageBase64, 'base64');
  const messageBuf = SignalService.WebSocketMessage.decode(dataPlaintext);
  if (messageBuf.type === 1 && messageBuf.request?.body?.length) {
    return messageBuf.request.body;
  }
  return null;
}

export function decodeMessage(body) {
  const envelope = SignalService.Envelope.decode(body);
  return {
    source: envelope.source,
    content: envelope.content,
    timestamp: envelope.timestamp,
    type: envelope.type,
  };
}

export async function decryptMessage(keypair, envelope) {
  await sodiumReady();
  if (!envelope.content || envelope.content.byteLength === 0) {
    throw new Error('Received an empty envelope.');
  }
  if (envelope.type !== 6) {
    throw new Error('Unknown message type: ' + envelope.type);
  }
  return decryptEnvelopeWithOurKey(keypair, envelope);
}

export async function decryptEnvelopeWithOurKey(keypair, envelope) {
  const plaintext = await decryptWithSessionProtocol(keypair, envelope);
  return removeMessagePadding(plaintext);
}

export async function decryptWithSessionProtocol(keypair, envelope) {
  await sodiumReady();
  const s = sodium();
  const recipientX25519PublicKey = keypair.xPk;
  const recipientX25519PrivateKey = keypair.xSk;

  const plaintextWithMetadata = s.crypto_box_seal_open(
    envelope.content,
    recipientX25519PublicKey,
    recipientX25519PrivateKey
  );
  if (!plaintextWithMetadata || plaintextWithMetadata.byteLength <= 96) {
    throw new Error('Decryption failed.');
  }

  const signatureSize = 64;
  const ed25519PublicKeySize = 32;
  const signatureStart = plaintextWithMetadata.byteLength - signatureSize;
  const signature = plaintextWithMetadata.subarray(signatureStart);
  const pubkeyStart = plaintextWithMetadata.byteLength - (signatureSize + ed25519PublicKeySize);
  const pubkeyEnd = plaintextWithMetadata.byteLength - signatureSize;
  const senderED25519PublicKey = plaintextWithMetadata.subarray(pubkeyStart, pubkeyEnd);
  const plainTextEnd = plaintextWithMetadata.byteLength - (signatureSize + ed25519PublicKeySize);
  const plaintext = plaintextWithMetadata.subarray(0, plainTextEnd);

  const verificationData = concat(plaintext, senderED25519PublicKey, recipientX25519PublicKey);
  const isValid = ed25519Verify(signature, verificationData, senderED25519PublicKey);
  if (!isValid) {
    throw new Error('Invalid message signature');
  }

  const senderX25519PublicKey = ed25519PublicKeyToX25519(senderED25519PublicKey);
  envelope.source = '05' + Buffer.from(senderX25519PublicKey).toString('hex');

  return plaintext;
}
