import { sodium, sodiumReady } from './sodium.js';
import { identityFromSeed, wipeIdentity } from './keys.js';
import { seedFromMnemonic } from './mnemonic.js';
import { fromBase64, toBase64 } from './bytes.js';

const DEFAULT_KDF = { ops: 3, mem: 16 * 1024 * 1024 };

export class Identity {
  constructor(identity) {
    this.identity = identity;
    this.sessionId = identity.sessionId;
  }

  static async fromSeed(seed) {
    return new Identity(await identityFromSeed(seed));
  }

  static async fromMnemonic(mnemonic, password, kdfOptions = DEFAULT_KDF) {
    await sodiumReady();
    const seed = seedFromMnemonic(mnemonic);
    const identity = await identityFromSeed(seed);
    const salt = sodium().randombytes_buf(sodium().crypto_pwhash_SALTBYTES);
    const key = await Identity.deriveKey(password, salt, kdfOptions);
    const nonce = sodium().randombytes_buf(sodium().crypto_secretbox_NONCEBYTES);
    const encryptedSeed = sodium().crypto_secretbox_easy(identity.seed, nonce, key);
    const vault = {
      version: 1,
      kdf: kdfOptions,
      salt: toBase64(salt),
      nonce: toBase64(nonce),
      seed: toBase64(encryptedSeed)
    };
    return { identity: new Identity(identity), vault };
  }

  static async unlock(vault, password) {
    await sodiumReady();
    const salt = fromBase64(vault.salt);
    const nonce = fromBase64(vault.nonce);
    const encryptedSeed = fromBase64(vault.seed);
    const key = await Identity.deriveKey(password, salt, vault.kdf);
    let seed;
    try {
      seed = sodium().crypto_secretbox_open_easy(encryptedSeed, nonce, key);
    } catch {
      throw new Error('Incorrect password');
    }
    return new Identity(await identityFromSeed(seed));
  }

  static async deriveKey(password, salt, kdfOptions) {
    await sodiumReady();
    const s = sodium();
    const alg = s.crypto_pwhash_ALG_ARGON2ID13;
    return s.crypto_pwhash(
      32,
      new TextEncoder().encode(password.normalize('NFKC')),
      salt,
      kdfOptions.ops,
      kdfOptions.mem,
      alg
    );
  }

  destroy() {
    wipeIdentity(this.identity);
  }
}
