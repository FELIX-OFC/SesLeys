import { sodium, sodiumReady } from './sodium.js';
import { SignalService } from './proto.js';
import { concat } from './bytes.js';

const PADDING_BYTE = 0x00;

export function removeMessagePadding(paddedPlaintext) {
  for (let i = paddedPlaintext.length - 1; i >= 0; i -= 1) {
    if (paddedPlaintext[i] === 0x80) {
      const plaintext = new Uint8Array(i);
      plaintext.set(paddedPlaintext.subarray(0, i));
      return plaintext;
    }
    if (paddedPlaintext[i] !== PADDING_BYTE) {
      return paddedPlaintext;
    }
  }
  throw new Error('Invalid padding');
}

export function addMessagePadding(messageBuffer) {
  const plaintext = new Uint8Array(getPaddedMessageLength(messageBuffer.byteLength + 1) - 1);
  plaintext.set(new Uint8Array(messageBuffer));
  plaintext[messageBuffer.byteLength] = 0x80;
  return plaintext;
}

function getPaddedMessageLength(originalLength) {
  const messageLengthWithTerminator = originalLength + 1;
  let messagePartCount = Math.floor(messageLengthWithTerminator / 160);
  if (messageLengthWithTerminator % 160 !== 0) {
    messagePartCount += 1;
  }
  return messagePartCount * 160;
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

export async function encryptUsingSessionProtocol(senderKeys, recipient, plaintext) {
  const s = sodium();
  const recipientX25519PublicKey = Buffer.from(recipient.replace(/^05/, ''), 'hex');
  const verificationData = concat(plaintext, senderKeys.edPk, recipientX25519PublicKey);
  const signature = s.crypto_sign_detached(verificationData, senderKeys.edSk);
  const plaintextWithMetadata = concat(plaintext, senderKeys.edPk, signature);
  return s.crypto_box_seal(plaintextWithMetadata, recipientX25519PublicKey);
}

export async function buildEnvelope(type, source, timestamp, content) {
  return SignalService.Envelope.encode({
    type,
    source,
    timestamp,
    content,
  }).finish();
}

export function wrapEnvelope(envelopeBytes) {
  const request = SignalService.WebSocketRequestMessage.encode({
    id: 0,
    body: envelopeBytes,
    verb: 'PUT',
    path: '/api/v1/message',
  }).finish();
  return SignalService.WebSocketMessage.encode({
    type: 1,
    request,
  }).finish();
}

export async function encryptAndWrap(senderKeys, destination, plainTextBuffer) {
  const padded = addMessagePadding(plainTextBuffer);
  const ciphertext = await encryptUsingSessionProtocol(senderKeys, destination, padded);
  const envelope = await buildEnvelope(6, undefined, Date.now(), ciphertext);
  const wrapped = wrapEnvelope(envelope);
  return Buffer.from(wrapped).toString('base64');
}
