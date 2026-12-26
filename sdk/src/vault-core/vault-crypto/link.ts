// Generated from the Mailora apps, which use this same code. Do not edit.
import { KEY_LENGTH, openEnvelope, sealEnvelope, unwrapKey, wrapKey } from "./aead.js";
import { concatBytes, fromBase64Url, fromUtf8, toBase64Url, utf8, wipe } from "./encoding.js";
import { hkdfLabel, normalizeMasterPassword } from "./kdf.js";
import { parseItemData, type VaultItemData, type VaultItemType } from "./items.js";
import { LINK_KDF, type VaultCryptoPlatform } from "./platform.js";

export const linkContentContext = (linkId: string) => `mailora:v1:link:${linkId}`;
export const linkFileKeyContext = (linkId: string, fileId: string) => `mailora:v1:link-fk:${linkId}:${fileId}`;

export interface LinkSnapshot {
  v: 1;
  type: VaultItemType;
  data: VaultItemData;
}

export function newLinkId(platform: VaultCryptoPlatform): string {
  return toBase64Url(platform.randomBytes(16));
}

export function newLinkKey(platform: VaultCryptoPlatform): Uint8Array {
  return platform.randomBytes(KEY_LENGTH);
}

export async function deriveLinkKeys(
  platform: VaultCryptoPlatform,
  linkKey: Uint8Array,
  password?: { value: string; salt: string },
): Promise<{ contentKey: Uint8Array; proof: string }> {
  let material = linkKey;
  if (password) {
    const pwBytes = normalizeMasterPassword(password.value);
    const stretched = await platform.argon2id(pwBytes, fromBase64Url(password.salt), LINK_KDF, KEY_LENGTH);
    material = concatBytes(linkKey, stretched);
    wipe(pwBytes, stretched);
  }
  const contentKey = hkdfLabel(material, "link-content");
  const proof = hkdfLabel(contentKey, "link-proof");
  if (material !== linkKey) wipe(material);
  const encoded = toBase64Url(proof);
  wipe(proof);
  return { contentKey, proof: encoded };
}

export async function sealLinkSnapshot(platform: VaultCryptoPlatform, contentKey: Uint8Array, linkId: string, snapshot: LinkSnapshot) {
  return toBase64Url(await sealEnvelope(platform, contentKey, utf8(JSON.stringify(snapshot)), linkContentContext(linkId)));
}

export async function openLinkSnapshot(platform: VaultCryptoPlatform, contentKey: Uint8Array, linkId: string, ciphertext: string): Promise<LinkSnapshot> {
  const plain = await openEnvelope(platform, contentKey, fromBase64Url(ciphertext), linkContentContext(linkId));
  const raw = JSON.parse(fromUtf8(plain)) as { type?: VaultItemType; data?: unknown };
  const type = raw.type ?? "note";
  return { v: 1, type, data: parseItemData(type, raw.data) };
}

export async function wrapLinkFileKey(platform: VaultCryptoPlatform, contentKey: Uint8Array, linkId: string, fileId: string, fileKey: Uint8Array) {
  return toBase64Url(await wrapKey(platform, contentKey, fileKey, linkFileKeyContext(linkId, fileId)));
}

export async function unwrapLinkFileKey(platform: VaultCryptoPlatform, contentKey: Uint8Array, linkId: string, fileId: string, wrapped: string) {
  return unwrapKey(platform, contentKey, fromBase64Url(wrapped), linkFileKeyContext(linkId, fileId));
}

export function encodeLinkKey(linkKey: Uint8Array): string {
  return toBase64Url(linkKey);
}

export function decodeLinkKey(fragment: string): Uint8Array | null {
  try {
    const key = fromBase64Url(fragment.replace(/^#/, ""));
    return key.length === KEY_LENGTH ? key : null;
  } catch {
    return null;
  }
}
