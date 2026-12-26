// Generated from the Mailora apps, which use this same code. Do not edit.
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { KEY_LENGTH } from "./aead.js";
import { fromBase64Url, toBase64Url, utf8, wipe } from "./encoding.js";
import { assertKdfParams, DEFAULT_KDF, type KdfParams, type VaultCryptoPlatform } from "./platform.js";

export const HKDF_SALT = utf8("mailora-vault-v1");
export const KDF_SALT_LENGTH = 16;
export const MIN_MASTER_PASSWORD_LENGTH = 12;

export function hkdfLabel(ikm: Uint8Array, label: string, length = KEY_LENGTH, salt: Uint8Array = HKDF_SALT): Uint8Array {
  return hkdf(sha256, ikm, salt, utf8(label), length);
}

export function sha256Bytes(data: Uint8Array): Uint8Array {
  return sha256(data);
}

export function normalizeMasterPassword(password: string): Uint8Array {
  return utf8(password.normalize("NFKC"));
}

export function newKdfParams(platform: VaultCryptoPlatform, base: Pick<KdfParams, "m" | "t" | "p"> = DEFAULT_KDF): KdfParams {
  assertKdfParams(base);
  return { alg: "argon2id", m: base.m, t: base.t, p: base.p, salt: toBase64Url(platform.randomBytes(KDF_SALT_LENGTH)) };
}

export interface PasswordSecrets {
  kek: Uint8Array;

  authKey: string;
}

export async function derivePasswordSecrets(
  platform: VaultCryptoPlatform,
  password: string,
  kdf: KdfParams,
  onProgress?: (fraction: number) => void,
): Promise<PasswordSecrets> {
  if (kdf.alg !== "argon2id") throw new Error("vault-crypto: unsupported KDF");
  assertKdfParams(kdf);
  const passwordBytes = normalizeMasterPassword(password);
  const mk = await platform.argon2id(passwordBytes, fromBase64Url(kdf.salt), kdf, KEY_LENGTH, onProgress);
  try {
    const authKey = hkdfLabel(mk, "auth");
    const secrets = { kek: hkdfLabel(mk, "kek"), authKey: toBase64Url(authKey) };
    wipe(authKey);
    return secrets;
  } finally {
    wipe(mk, passwordBytes);
  }
}

export interface RecoverySecrets {
  kek: Uint8Array;

  recoveryAuth: string;
}

export function deriveRecoverySecrets(recoveryKey: Uint8Array): RecoverySecrets {
  const auth = hkdfLabel(recoveryKey, "recovery-auth");
  const secrets = { kek: hkdfLabel(recoveryKey, "recovery-kek"), recoveryAuth: toBase64Url(auth) };
  wipe(auth);
  return secrets;
}

export function prfEvalInput(prfSalt: Uint8Array): Uint8Array {
  return sha256(new Uint8Array([...utf8("mailora-vault-prf-v1"), ...prfSalt]));
}

export function derivePrfKek(prfOutput: Uint8Array): Uint8Array {
  return hkdfLabel(prfOutput, "prf-kek");
}
