// Generated from the Mailora apps, which use this same code. Do not edit.
import { KEY_LENGTH, VaultCryptoError } from "./aead.js";
import { concatBytes, fromBase64Url, toBase64Url, toHex, utf8, wipe } from "./encoding.js";
import { publicIdentityOf, signDetached, verifyDetached, type IdentitySecrets, type PublicIdentity } from "./identity.js";
import { hkdfLabel } from "./kdf.js";
import type { VaultCryptoPlatform } from "./platform.js";

const OWNER_PIN_LENGTH = 16;

export type ApiAccessRole = "read" | "write";

export interface ApiAccessTerms {
  accessId: string;
  role: ApiAccessRole;
  vaultIds: string[];
}

export interface ApiAccessSecrets {
  identity: IdentitySecrets;

  ownerPin: string;
}

const ownerPinOf = (fingerprint: string) => fingerprint.replaceAll(" ", "").slice(0, OWNER_PIN_LENGTH * 2);

function identityFrom(seed: Uint8Array): IdentitySecrets {
  return { x25519SecretKey: hkdfLabel(seed, "api-access-x25519"), ed25519Seed: hkdfLabel(seed, "api-access-ed25519") };
}

function termsMessage(terms: ApiAccessTerms, keyFingerprint: string): Uint8Array {
  const vaults = [...terms.vaultIds].sort().join(",");
  return utf8(`mailora:v1:api-access:${terms.accessId}:${terms.role}:${vaults}:${keyFingerprint}`);
}

export function createApiAccess(
  platform: VaultCryptoPlatform,
  owner: IdentitySecrets,
  terms: ApiAccessTerms,
): { secret: string; identity: PublicIdentity; signature: string } {
  const seed = platform.randomBytes(KEY_LENGTH);
  const own = identityFrom(seed);
  const identity = publicIdentityOf(own);
  const pin = Uint8Array.from(ownerPinOf(publicIdentityOf(owner).fingerprint).match(/../g)!, (hex) => parseInt(hex, 16));
  const secret = toBase64Url(concatBytes(seed, pin));
  wipe(seed, own.x25519SecretKey, own.ed25519Seed);
  return { secret, identity, signature: signDetached(owner, termsMessage(terms, identity.fingerprint)) };
}

export function verifyApiAccess(owner: PublicIdentity, terms: ApiAccessTerms, identity: PublicIdentity, signature: string): boolean {
  return verifyDetached(owner, termsMessage(terms, identity.fingerprint), signature);
}

export function openApiAccessSecret(secret: string): ApiAccessSecrets {
  const bytes = fromBase64Url(secret);
  if (bytes.length !== KEY_LENGTH + OWNER_PIN_LENGTH) throw new VaultCryptoError("format");
  return { identity: identityFrom(bytes.subarray(0, KEY_LENGTH)), ownerPin: toHex(bytes.subarray(KEY_LENGTH)) };
}

export function isApiAccessOwner(secrets: ApiAccessSecrets, owner: PublicIdentity): boolean {
  return ownerPinOf(owner.fingerprint) === secrets.ownerPin;
}
