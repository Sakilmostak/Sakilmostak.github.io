// A working Google Pay token, in Google's ECv2 format. `sealToken` plays
// Google's part with throwaway keys. `openToken` takes the same steps as the
// decryptor in Hyperswitch (crates/router/src/core/payments/helpers.rs).
//
// One difference: browsers sign in the raw form of ECDSA, where Google uses DER.

const SENDER = 'Google';
const PROTOCOL = 'ECv2';
const RECIPIENT = 'merchant:demo';
const DAY = 24 * 60 * 60 * 1000;

const HASH = 'SHA-256';
const SIGNING = { name: 'ECDSA', namedCurve: 'P-256', hash: HASH };
const AGREEING = { name: 'ECDH', namedCurve: 'P-256' };
const SEALING = { name: 'HMAC', hash: HASH };
const LOCKING = { name: 'AES-CTR', counter: new Uint8Array(16), length: 128 };

const { subtle } = crypto;
const bytes = (words) => new TextEncoder().encode(words);
const encode = (data) => btoa(String.fromCharCode(...new Uint8Array(data)));

/** Strict base64: the same bytes must give back the same letters. */
const decode = (letters) => {
  const data = Uint8Array.from(atob(letters), (letter) => letter.charCodeAt(0));
  if (encode(data) !== letters) throw new Error('Not valid base64');
  return data;
};

const join = (...parts) => {
  const all = parts.map((part) => new Uint8Array(part));
  const out = new Uint8Array(all.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of all) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

/** What gets signed: each part, with its length in front as four little-endian bytes. */
const signedData = (...parts) => join(...parts.flatMap((part) => {
  const data = bytes(part);
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, data.length, true);
  return [size.buffer, data];
}));

/** Two keys from one agreement: the first unlocks the message, the second checks its seal. */
const deriveKeys = async (privateKey, publicKey, ephemeralKey) => {
  const shared = await subtle.deriveBits({ ...AGREEING, public: publicKey }, privateKey, 256);
  const material = await subtle.importKey('raw', join(ephemeralKey, shared), 'HKDF', false, ['deriveBits']);
  const recipe = { name: 'HKDF', hash: HASH, salt: new Uint8Array(32), info: bytes(SENDER) };
  const derived = await subtle.deriveBits(recipe, material, 512);
  return [derived.slice(0, 32), derived.slice(32)];
};

const signingPair = () => subtle.generateKey(SIGNING, true, ['sign', 'verify']);
const agreeingPair = () => subtle.generateKey(AGREEING, true, ['deriveBits']);

/** Google's root key and the merchant's own key. */
export async function makeKeys() {
  const [root, merchant] = await Promise.all([signingPair(), agreeingPair()]);
  return { root, merchant };
}

export async function sealToken({ root, merchant }, card) {
  const [intermediate, ephemeral] = await Promise.all([signingPair(), agreeingPair()]);
  const expiry = String(Date.now() + DAY);

  // Google's root key vouches for a short-lived key, and that key signs the message.
  const signedKey = JSON.stringify({
    keyValue: encode(await subtle.exportKey('spki', intermediate.publicKey)),
    keyExpiration: expiry,
  });
  const voucher = await subtle.sign(SIGNING, root.privateKey, signedData(SENDER, PROTOCOL, signedKey));

  const ephemeralKey = await subtle.exportKey('raw', ephemeral.publicKey);
  const [lockKey, sealKey] = await deriveKeys(ephemeral.privateKey, merchant.publicKey, ephemeralKey);
  const message = JSON.stringify({
    messageId: encode(crypto.getRandomValues(new Uint8Array(12))),
    messageExpiration: expiry,
    paymentMethod: 'CARD',
    paymentMethodDetails: card,
  });
  const lock = await subtle.importKey('raw', lockKey, LOCKING, false, ['encrypt']);
  const encrypted = await subtle.encrypt(LOCKING, lock, bytes(message));
  const seal = await subtle.importKey('raw', sealKey, SEALING, false, ['sign']);
  const signedMessage = JSON.stringify({
    encryptedMessage: encode(encrypted),
    ephemeralPublicKey: encode(ephemeralKey),
    tag: encode(await subtle.sign(SEALING, seal, encrypted)),
  });
  const signature = await subtle.sign(SIGNING, intermediate.privateKey, signedData(SENDER, RECIPIENT, PROTOCOL, signedMessage));

  return JSON.stringify({
    signature: encode(signature),
    intermediateSigningKey: { signedKey, signatures: [encode(voucher)] },
    protocolVersion: PROTOCOL,
    signedMessage,
  });
}

const insist = (passed, problem) => {
  if (!passed) throw new Error(problem);
};
const insistInDate = (expiry, problem) => insist(Number(expiry) > Date.now(), problem);

/** Opens a token one check at a time. It throws at the first check that fails. */
export async function* openToken(token, { root, merchant }) {
  const { signature, intermediateSigningKey, protocolVersion, signedMessage } = JSON.parse(token);
  insist(protocolVersion === PROTOCOL, 'Unknown protocol version');

  // 1. The signing key must carry a signature from Google's root key, and be in date.
  const { signedKey, signatures } = intermediateSigningKey;
  const vouched = await Promise.all(signatures.map((voucher) => (
    subtle.verify(SIGNING, root.publicKey, decode(voucher), signedData(SENDER, PROTOCOL, signedKey))
  )));
  insist(vouched.includes(true), 'The signing key isn’t Google’s');
  const { keyValue, keyExpiration } = JSON.parse(signedKey);
  insistInDate(keyExpiration, 'The signing key has expired');
  yield;

  // 2. That key must have signed this exact message, for this merchant.
  const signingKey = await subtle.importKey('spki', decode(keyValue), SIGNING, false, ['verify']);
  const data = signedData(SENDER, RECIPIENT, PROTOCOL, signedMessage);
  insist(await subtle.verify(SIGNING, signingKey, decode(signature), data), 'The signature doesn’t match');
  yield;

  // 3. The merchant's private key and the token's public key give the same secret Google used.
  const { encryptedMessage, ephemeralPublicKey, tag } = JSON.parse(signedMessage);
  const ephemeralKey = decode(ephemeralPublicKey);
  const publicKey = await subtle.importKey('raw', ephemeralKey, AGREEING, false, []);
  const [lockKey, sealKey] = await deriveKeys(merchant.privateKey, publicKey, ephemeralKey);
  yield;

  // 4. The seal shows whether the locked message was touched.
  const encrypted = decode(encryptedMessage);
  const seal = await subtle.importKey('raw', sealKey, SEALING, false, ['verify']);
  insist(await subtle.verify(SEALING, seal, decode(tag), encrypted), 'The seal is broken');
  yield;

  // 5. Unlock it, and make sure it hasn't expired.
  const lock = await subtle.importKey('raw', lockKey, LOCKING, false, ['decrypt']);
  const message = JSON.parse(new TextDecoder().decode(await subtle.decrypt(LOCKING, lock, encrypted)));
  insistInDate(message.messageExpiration, 'The token has expired');
  yield message.paymentMethodDetails;
}

/** Where each value sits in the token's text, in order. */
export function fieldsOf(token) {
  const { signature, intermediateSigningKey, signedMessage } = JSON.parse(token);
  const values = {
    signature,
    ...JSON.parse(intermediateSigningKey.signedKey),
    signatures: intermediateSigningKey.signatures[0],
    ...JSON.parse(signedMessage),
  };
  return Object.entries(values)
    .map(([name, value]) => ({ name, start: token.indexOf(value), end: token.indexOf(value) + value.length }))
    .sort((a, b) => a.start - b.start);
}
