// Generated from the Mailora apps, which use this same code. Do not edit.
import { concatBytes, utf8 } from "./encoding.js";
import type { VaultCryptoPlatform } from "./platform.js";

export const ENVELOPE_VERSION = 0x01;
export const NONCE_LENGTH = 12;
export const TAG_LENGTH = 16;
export const KEY_LENGTH = 32;
export const ENVELOPE_OVERHEAD = 1 + NONCE_LENGTH + TAG_LENGTH;

export class VaultCryptoError extends Error {
  constructor(public readonly code: "decrypt" | "format" | "signature" | "params") {
    super(`vault-crypto: ${code}`);
    this.name = "VaultCryptoError";
  }
}

function buf(bytes: Uint8Array): ArrayBuffer {
  return bytes.slice().buffer as ArrayBuffer;
}

export async function importAesKey(platform: VaultCryptoPlatform, raw: Uint8Array): Promise<CryptoKey> {
  if (raw.length !== KEY_LENGTH) throw new VaultCryptoError("params");
  return platform.subtle.importKey("raw", buf(raw), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function aesGcmEncrypt(
  platform: VaultCryptoPlatform,
  key: Uint8Array,
  nonce: Uint8Array,
  plaintext: Uint8Array,
  aad: Uint8Array,
): Promise<Uint8Array> {
  const cryptoKey = await importAesKey(platform, key);
  const out = await platform.subtle.encrypt(
    { name: "AES-GCM", iv: buf(nonce), additionalData: buf(aad), tagLength: TAG_LENGTH * 8 },
    cryptoKey,
    buf(plaintext),
  );
  return new Uint8Array(out);
}

export async function aesGcmDecrypt(
  platform: VaultCryptoPlatform,
  key: Uint8Array,
  nonce: Uint8Array,
  ciphertext: Uint8Array,
  aad: Uint8Array,
): Promise<Uint8Array> {
  const cryptoKey = await importAesKey(platform, key);
  try {
    const out = await platform.subtle.decrypt(
      { name: "AES-GCM", iv: buf(nonce), additionalData: buf(aad), tagLength: TAG_LENGTH * 8 },
      cryptoKey,
      buf(ciphertext),
    );
    return new Uint8Array(out);
  } catch {
    throw new VaultCryptoError("decrypt");
  }
}

export async function sealEnvelope(
  platform: VaultCryptoPlatform,
  key: Uint8Array,
  plaintext: Uint8Array,
  context: string,
): Promise<Uint8Array> {
  const nonce = platform.randomBytes(NONCE_LENGTH);
  const ciphertext = await aesGcmEncrypt(platform, key, nonce, plaintext, utf8(context));
  return concatBytes(Uint8Array.of(ENVELOPE_VERSION), nonce, ciphertext);
}

export async function openEnvelope(
  platform: VaultCryptoPlatform,
  key: Uint8Array,
  envelope: Uint8Array,
  context: string,
): Promise<Uint8Array> {
  if (envelope.length < ENVELOPE_OVERHEAD || envelope[0] !== ENVELOPE_VERSION) {
    throw new VaultCryptoError("format");
  }
  const nonce = envelope.subarray(1, 1 + NONCE_LENGTH);
  return aesGcmDecrypt(platform, key, nonce, envelope.subarray(1 + NONCE_LENGTH), utf8(context));
}

export async function wrapKey(platform: VaultCryptoPlatform, kek: Uint8Array, key: Uint8Array, context: string) {
  if (key.length !== KEY_LENGTH) throw new VaultCryptoError("params");
  return sealEnvelope(platform, kek, key, context);
}

export async function unwrapKey(platform: VaultCryptoPlatform, kek: Uint8Array, wrapped: Uint8Array, context: string) {
  const key = await openEnvelope(platform, kek, wrapped, context);
  if (key.length !== KEY_LENGTH) throw new VaultCryptoError("format");
  return key;
}
