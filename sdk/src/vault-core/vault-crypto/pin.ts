// Generated from the Mailora apps, which use this same code. Do not edit.
import { unwrapKey, wrapKey } from "./aead.js";
import { fromBase64Url, toBase64Url, utf8, wipe } from "./encoding.js";
import { hkdfLabel, KDF_SALT_LENGTH } from "./kdf.js";
import { assertKdfParams, MIN_KDF, type KdfParams, type VaultCryptoPlatform } from "./platform.js";

export const PIN_SHARE_BYTES = 32;

export const PIN_MIN_DIGITS = 4;
export const PIN_MAX_DIGITS = 12;

export const PIN_KDF = MIN_KDF;

export const uskPinContext = (userId: string, pinId: string) => `mailora:v1:usk:pin:${userId}:${pinId}`;

export interface LocalPinRecord {
  v: 1;
  pinId: string;
  userId: string;
  kdf: KdfParams;
  wrappedUserKey: string;
  createdAt: string;

  digits?: number;
}

export interface PinServerEnrollment {
  pinId: string;
  proof: string;
  serverShare: string;
}

export function isValidPin(pin: string, minDigits = PIN_MIN_DIGITS): boolean {
  return new RegExp(`^\\d{${Math.max(PIN_MIN_DIGITS, minDigits)},${PIN_MAX_DIGITS}}$`).test(pin);
}

async function derivePinKey(platform: VaultCryptoPlatform, pin: string, kdf: KdfParams): Promise<Uint8Array> {
  if (!isValidPin(pin)) throw new Error("vault-crypto: invalid PIN");
  if (kdf.alg !== "argon2id") throw new Error("vault-crypto: unsupported KDF");
  assertKdfParams(kdf);
  return platform.argon2id(utf8(pin), fromBase64Url(kdf.salt), kdf, 32);
}

function pinKek(pinKey: Uint8Array, serverShare: Uint8Array): Uint8Array {
  const ikm = new Uint8Array(pinKey.length + serverShare.length);
  ikm.set(pinKey);
  ikm.set(serverShare, pinKey.length);
  try {
    return hkdfLabel(ikm, "pin-kek");
  } finally {
    wipe(ikm);
  }
}

export async function enrollPin(
  platform: VaultCryptoPlatform,
  userId: string,
  userKey: Uint8Array,
  pin: string,
  pinId: string,
): Promise<{ local: LocalPinRecord; server: PinServerEnrollment }> {
  const kdf: KdfParams = { alg: "argon2id", ...PIN_KDF, salt: toBase64Url(platform.randomBytes(KDF_SALT_LENGTH)) };
  const pinKey = await derivePinKey(platform, pin, kdf);
  const share = platform.randomBytes(PIN_SHARE_BYTES);
  const proof = hkdfLabel(pinKey, "pin-auth");
  const kek = pinKek(pinKey, share);
  try {
    const wrapped = await wrapKey(platform, kek, userKey, uskPinContext(userId, pinId));
    return {
      local: { v: 1, pinId, userId, kdf, wrappedUserKey: toBase64Url(wrapped), createdAt: new Date().toISOString() },
      server: { pinId, proof: toBase64Url(proof), serverShare: toBase64Url(share) },
    };
  } finally {
    wipe(pinKey, share, proof, kek);
  }
}

export async function derivePinProof(platform: VaultCryptoPlatform, pin: string, local: LocalPinRecord): Promise<{ pinKey: Uint8Array; proof: string }> {
  const pinKey = await derivePinKey(platform, pin, local.kdf);
  const proof = hkdfLabel(pinKey, "pin-auth");
  try {
    return { pinKey, proof: toBase64Url(proof) };
  } finally {
    wipe(proof);
  }
}

export async function unwrapUserKeyWithPin(
  platform: VaultCryptoPlatform,
  pinKey: Uint8Array,
  serverShare: string,
  local: LocalPinRecord,
): Promise<Uint8Array> {
  const share = fromBase64Url(serverShare);
  const kek = pinKek(pinKey, share);
  try {
    return await unwrapKey(platform, kek, fromBase64Url(local.wrappedUserKey), uskPinContext(local.userId, local.pinId));
  } finally {
    wipe(kek, share);
  }
}

export function parseLocalPinRecord(value: unknown): LocalPinRecord | null {
  if (!value || typeof value !== "object") return null;
  const r = value as Partial<LocalPinRecord>;
  if (r.v !== 1 || typeof r.pinId !== "string" || typeof r.userId !== "string" || typeof r.wrappedUserKey !== "string") return null;
  if (!r.kdf || r.kdf.alg !== "argon2id" || typeof r.kdf.salt !== "string") return null;

  if (r.digits !== undefined && (!Number.isInteger(r.digits) || r.digits < PIN_MIN_DIGITS || r.digits > PIN_MAX_DIGITS)) return null;
  return r as LocalPinRecord;
}
