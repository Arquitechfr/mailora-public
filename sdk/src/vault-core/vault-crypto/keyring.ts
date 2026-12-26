// Generated from the Mailora apps, which use this same code. Do not edit.
import { KEY_LENGTH, openEnvelope, sealEnvelope, unwrapKey, wrapKey } from "./aead.js";
import { fromBase64Url, fromUtf8, toBase64Url, utf8, wipe } from "./encoding.js";
import { encryptIdentity, generateIdentity, type IdentitySecrets, type PublicIdentity } from "./identity.js";
import {
  derivePasswordSecrets,
  derivePrfKek,
  deriveRecoverySecrets,
  newKdfParams,
  prfEvalInput,
} from "./kdf.js";
import type { KdfParams, VaultCryptoPlatform } from "./platform.js";
import { decodeRecoveryKey, encodeRecoveryKey, RECOVERY_KEY_BYTES } from "./recovery-key.js";

export const uskPasswordContext = (userId: string) => `mailora:v1:usk:pw:${userId}`;
export const uskRecoveryContext = (userId: string) => `mailora:v1:usk:rec:${userId}`;
export const uskPrfContext = (userId: string, credentialId: string) => `mailora:v1:usk:prf:${userId}:${credentialId}`;
export const settingsContext = (userId: string) => `mailora:v1:settings:${userId}`;

export interface VaultPrivateSettings {
  v: 1;
  pinnedFingerprints: Record<string, string>;
}

export const EMPTY_PRIVATE_SETTINGS: VaultPrivateSettings = { v: 1, pinnedFingerprints: {} };

export interface PasswordWrap {
  kdf: KdfParams;
  authKey: string;
  wrappedUserKey: string;
}

export interface RecoveryWrap {
  recoveryAuth: string;
  recoveryWrappedUserKey: string;
}

export interface KeyringSetupPayload extends PasswordWrap, RecoveryWrap {
  encryptedIdentity: string;
  encryptedSettings: string;
  publicIdentity: PublicIdentity;
}

export interface CreatedKeyring {
  payload: KeyringSetupPayload;
  userKey: Uint8Array;
  identity: IdentitySecrets;

  recoveryKey: string;
}

export async function wrapUserKeyForPassword(
  platform: VaultCryptoPlatform,
  userId: string,
  userKey: Uint8Array,
  password: string,
  kdfBase?: Pick<KdfParams, "m" | "t" | "p">,
  onProgress?: (fraction: number) => void,
): Promise<PasswordWrap> {
  const kdf = newKdfParams(platform, kdfBase);
  const { kek, authKey } = await derivePasswordSecrets(platform, password, kdf, onProgress);
  try {
    const wrapped = await wrapKey(platform, kek, userKey, uskPasswordContext(userId));
    return { kdf, authKey, wrappedUserKey: toBase64Url(wrapped) };
  } finally {
    wipe(kek);
  }
}

export async function wrapUserKeyForRecovery(
  platform: VaultCryptoPlatform,
  userId: string,
  userKey: Uint8Array,
): Promise<RecoveryWrap & { recoveryKey: string }> {
  const raw = platform.randomBytes(RECOVERY_KEY_BYTES);
  const { kek, recoveryAuth } = deriveRecoverySecrets(raw);
  try {
    const wrapped = await wrapKey(platform, kek, userKey, uskRecoveryContext(userId));
    return { recoveryAuth, recoveryWrappedUserKey: toBase64Url(wrapped), recoveryKey: encodeRecoveryKey(raw) };
  } finally {
    wipe(kek, raw);
  }
}

export async function encryptPrivateSettings(
  platform: VaultCryptoPlatform,
  userKey: Uint8Array,
  userId: string,
  settings: VaultPrivateSettings,
): Promise<string> {
  const sealed = await sealEnvelope(platform, userKey, utf8(JSON.stringify(settings)), settingsContext(userId));
  return toBase64Url(sealed);
}

export async function decryptPrivateSettings(
  platform: VaultCryptoPlatform,
  userKey: Uint8Array,
  userId: string,
  encrypted: string,
): Promise<VaultPrivateSettings> {
  const plaintext = await openEnvelope(platform, userKey, fromBase64Url(encrypted), settingsContext(userId));
  const parsed = JSON.parse(fromUtf8(plaintext)) as Partial<VaultPrivateSettings>;
  return { v: 1, pinnedFingerprints: parsed.pinnedFingerprints ?? {} };
}

export async function createKeyring(
  platform: VaultCryptoPlatform,
  userId: string,
  password: string,
  kdfBase?: Pick<KdfParams, "m" | "t" | "p">,
  onProgress?: (fraction: number) => void,
): Promise<CreatedKeyring> {
  const userKey = platform.randomBytes(KEY_LENGTH);
  const { secrets, publicIdentity } = generateIdentity(platform);
  const passwordWrap = await wrapUserKeyForPassword(platform, userId, userKey, password, kdfBase, onProgress);
  const { recoveryKey, ...recoveryWrap } = await wrapUserKeyForRecovery(platform, userId, userKey);
  const payload: KeyringSetupPayload = {
    ...passwordWrap,
    ...recoveryWrap,
    encryptedIdentity: await encryptIdentity(platform, userKey, userId, secrets),
    encryptedSettings: await encryptPrivateSettings(platform, userKey, userId, EMPTY_PRIVATE_SETTINGS),
    publicIdentity,
  };
  return { payload, userKey, identity: secrets, recoveryKey };
}

export async function unwrapUserKeyWithPassword(
  platform: VaultCryptoPlatform,
  userId: string,
  kek: Uint8Array,
  wrappedUserKey: string,
): Promise<Uint8Array> {
  return unwrapKey(platform, kek, fromBase64Url(wrappedUserKey), uskPasswordContext(userId));
}

export function recoverySecretsFromInput(input: string) {
  const raw = decodeRecoveryKey(input);
  try {
    return deriveRecoverySecrets(raw);
  } finally {
    wipe(raw);
  }
}

export async function unwrapUserKeyWithRecovery(
  platform: VaultCryptoPlatform,
  userId: string,
  kek: Uint8Array,
  recoveryWrappedUserKey: string,
): Promise<Uint8Array> {
  return unwrapKey(platform, kek, fromBase64Url(recoveryWrappedUserKey), uskRecoveryContext(userId));
}

export function newPrfSalt(platform: VaultCryptoPlatform): { prfSalt: string; evalInput: Uint8Array } {
  const salt = platform.randomBytes(32);
  return { prfSalt: toBase64Url(salt), evalInput: prfEvalInput(salt) };
}

export function prfEvalInputFor(prfSalt: string): Uint8Array {
  return prfEvalInput(fromBase64Url(prfSalt));
}

export async function wrapUserKeyForPrf(
  platform: VaultCryptoPlatform,
  userId: string,
  credentialId: string,
  userKey: Uint8Array,
  prfOutput: Uint8Array,
): Promise<string> {
  const kek = derivePrfKek(prfOutput);
  try {
    return toBase64Url(await wrapKey(platform, kek, userKey, uskPrfContext(userId, credentialId)));
  } finally {
    wipe(kek);
  }
}

export async function unwrapUserKeyWithPrf(
  platform: VaultCryptoPlatform,
  userId: string,
  credentialId: string,
  prfOutput: Uint8Array,
  wrappedUserKey: string,
): Promise<Uint8Array> {
  const kek = derivePrfKek(prfOutput);
  try {
    return await unwrapKey(platform, kek, fromBase64Url(wrappedUserKey), uskPrfContext(userId, credentialId));
  } finally {
    wipe(kek);
  }
}
