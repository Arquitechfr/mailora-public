// Generated from the Mailora apps, which use this same code. Do not edit.
import { x25519 } from "@noble/curves/ed25519.js";
import { KEY_LENGTH, openEnvelope, sealEnvelope, VaultCryptoError } from "./aead.js";
import { concatBytes, fromBase64Url, toBase64Url, utf8, wipe } from "./encoding.js";
import { signDetached, verifyDetached, type IdentitySecrets, type PublicIdentity } from "./identity.js";
import { hkdfLabel, sha256Bytes } from "./kdf.js";
import type { VaultCryptoPlatform } from "./platform.js";

export const vaultGrantContext = (vaultId: string, epoch: number, recipientId: string) =>
  `mailora:v1:grant:vault:${vaultId}:${epoch}:${recipientId}`;
export const itemGrantContext = (itemId: string, recipientId: string) => `mailora:v1:grant:item:${itemId}:${recipientId}`;

export async function sealToRecipient(
  platform: VaultCryptoPlatform,
  recipientX25519PublicKey: string,
  key: Uint8Array,
  context: string,
): Promise<string> {
  if (key.length !== KEY_LENGTH) throw new VaultCryptoError("params");
  const pub = fromBase64Url(recipientX25519PublicKey);
  const ephemeral = platform.randomBytes(32);
  const ephemeralPub = x25519.getPublicKey(ephemeral);
  const shared = x25519.getSharedSecret(ephemeral, pub);
  const k = hkdfLabel(shared, `seal|${context}`, KEY_LENGTH, concatBytes(ephemeralPub, pub));
  try {
    return toBase64Url(concatBytes(ephemeralPub, await sealEnvelope(platform, k, key, context)));
  } finally {
    wipe(ephemeral, shared, k);
  }
}

export async function openSealed(
  platform: VaultCryptoPlatform,
  identity: IdentitySecrets,
  sealed: string,
  context: string,
): Promise<Uint8Array> {
  const bytes = fromBase64Url(sealed);
  if (bytes.length < 33) throw new VaultCryptoError("format");
  const ephemeralPub = bytes.subarray(0, 32);
  const ownPub = x25519.getPublicKey(identity.x25519SecretKey);
  const shared = x25519.getSharedSecret(identity.x25519SecretKey, ephemeralPub);
  const k = hkdfLabel(shared, `seal|${context}`, KEY_LENGTH, concatBytes(ephemeralPub, ownPub));
  try {
    const key = await openEnvelope(platform, k, bytes.subarray(32), context);
    if (key.length !== KEY_LENGTH) throw new VaultCryptoError("format");
    return key;
  } finally {
    wipe(shared, k);
  }
}

function grantMessage(context: string, sealed: string, recipientFingerprint: string): Uint8Array {
  return concatBytes(utf8(context), sha256Bytes(fromBase64Url(sealed)), utf8(recipientFingerprint));
}

export function signGrant(identity: IdentitySecrets, context: string, sealed: string, recipientFingerprint: string): string {
  return signDetached(identity, grantMessage(context, sealed, recipientFingerprint));
}

export function verifyGrant(
  granter: PublicIdentity,
  context: string,
  sealed: string,
  recipientFingerprint: string,
  signature: string,
): boolean {
  return verifyDetached(granter, grantMessage(context, sealed, recipientFingerprint), signature);
}
