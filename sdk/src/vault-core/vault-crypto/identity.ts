// Generated from the Mailora apps, which use this same code. Do not edit.
import { ed25519, x25519 } from "@noble/curves/ed25519.js";
import { openEnvelope, sealEnvelope, VaultCryptoError } from "./aead.js";
import { concatBytes, fromBase64Url, toBase64Url, toHex, utf8, wipe } from "./encoding.js";
import { sha256Bytes } from "./kdf.js";
import type { VaultCryptoPlatform } from "./platform.js";

export interface PublicIdentity {
  x25519PublicKey: string;
  ed25519PublicKey: string;
  xPubSig: string;
  fingerprint: string;
}

export interface IdentitySecrets {
  x25519SecretKey: Uint8Array;
  ed25519Seed: Uint8Array;
}

const XPUB_PREFIX = utf8("mailora:v1:xpub:");

export const identityContext = (userId: string) => `mailora:v1:identity:${userId}`;

export function fingerprintOf(ed25519PublicKey: Uint8Array): string {
  return toHex(sha256Bytes(ed25519PublicKey)).match(/.{4}/g)!.join(" ");
}

export function generateIdentity(platform: VaultCryptoPlatform): { secrets: IdentitySecrets; publicIdentity: PublicIdentity } {
  const secrets = { x25519SecretKey: platform.randomBytes(32), ed25519Seed: platform.randomBytes(32) };
  return { secrets, publicIdentity: publicIdentityOf(secrets) };
}

export function publicIdentityOf(secrets: IdentitySecrets): PublicIdentity {
  const xPub = x25519.getPublicKey(secrets.x25519SecretKey);
  const edPub = ed25519.getPublicKey(secrets.ed25519Seed);
  const xPubSig = ed25519.sign(concatBytes(XPUB_PREFIX, xPub), secrets.ed25519Seed);
  return {
    x25519PublicKey: toBase64Url(xPub),
    ed25519PublicKey: toBase64Url(edPub),
    xPubSig: toBase64Url(xPubSig),
    fingerprint: fingerprintOf(edPub),
  };
}

export function verifyPublicIdentity(identity: PublicIdentity): boolean {
  try {
    const xPub = fromBase64Url(identity.x25519PublicKey);
    const edPub = fromBase64Url(identity.ed25519PublicKey);
    if (xPub.length !== 32 || edPub.length !== 32) return false;
    const ok = ed25519.verify(fromBase64Url(identity.xPubSig), concatBytes(XPUB_PREFIX, xPub), edPub);
    return ok && fingerprintOf(edPub) === identity.fingerprint;
  } catch {
    return false;
  }
}

export async function encryptIdentity(
  platform: VaultCryptoPlatform,
  userKey: Uint8Array,
  userId: string,
  secrets: IdentitySecrets,
): Promise<string> {
  const plaintext = concatBytes(secrets.x25519SecretKey, secrets.ed25519Seed);
  try {
    return toBase64Url(await sealEnvelope(platform, userKey, plaintext, identityContext(userId)));
  } finally {
    wipe(plaintext);
  }
}

export async function decryptIdentity(
  platform: VaultCryptoPlatform,
  userKey: Uint8Array,
  userId: string,
  encrypted: string,
): Promise<IdentitySecrets> {
  const plaintext = await openEnvelope(platform, userKey, fromBase64Url(encrypted), identityContext(userId));
  if (plaintext.length !== 64) throw new VaultCryptoError("format");
  const secrets = { x25519SecretKey: plaintext.slice(0, 32), ed25519Seed: plaintext.slice(32) };
  wipe(plaintext);
  return secrets;
}

export function signDetached(secrets: IdentitySecrets, message: Uint8Array): string {
  return toBase64Url(ed25519.sign(message, secrets.ed25519Seed));
}

export function verifyDetached(identity: PublicIdentity, message: Uint8Array, signature: string): boolean {
  try {
    return ed25519.verify(fromBase64Url(signature), message, fromBase64Url(identity.ed25519PublicKey));
  } catch {
    return false;
  }
}

export function safetyNumber(a: PublicIdentity, b: PublicIdentity): string {
  const [first, second] = [a.ed25519PublicKey, b.ed25519PublicKey].sort();
  const digest = sha256Bytes(concatBytes(utf8("mailora:v1:safety:"), fromBase64Url(first!), fromBase64Url(second!)));
  const blocks: string[] = [];
  for (let i = 0; i < 12; i++) {
    const chunk = (digest[i * 2]! << 16) | (digest[i * 2 + 1]! << 8) | digest[24 + (i % 8)]!;
    blocks.push(String(chunk % 100_000).padStart(5, "0"));
  }
  return blocks.join(" ");
}
