// Generated from the Mailora apps, which use this same code. Do not edit.
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { KEY_LENGTH, unwrapKey, wrapKey } from "./aead.js";
import { fromBase64Url, toBase64Url, utf8 } from "./encoding.js";
import type { VaultItemData, VaultItemType } from "./items.js";
import type { VaultCryptoPlatform } from "./platform.js";
import { canonicalDriveName } from "../drive-names.js";

export { canonicalDriveName } from "../drive-names.js";

export const NAME_INDEX_KEY_LENGTH = KEY_LENGTH;
export const NAME_HASH_LENGTH = 43;

export const nameIndexKeyContext = (vaultId: string) => `mailora:v1:drive-name-index:${vaultId}`;

export function driveItemDisplayName(type: VaultItemType, data: VaultItemData): string {
  if (type === "file") {
    const fields = data.fields as { fileName?: string };
    return fields.fileName || data.name;
  }
  return data.name;
}

export function driveNameHash(nameIndexKey: Uint8Array, parentId: string | null, name: string): string {
  if (nameIndexKey.length !== NAME_INDEX_KEY_LENGTH) throw new Error("vault-crypto: invalid name index key");
  const input = utf8(`mailora:drive-name:v1\0${parentId ?? "root"}\0${canonicalDriveName(name)}`);
  return toBase64Url(hmac(sha256, nameIndexKey, input));
}

export function newNameIndexKey(platform: VaultCryptoPlatform): Uint8Array {
  return platform.randomBytes(NAME_INDEX_KEY_LENGTH);
}

export async function wrapNameIndexKey(
  platform: VaultCryptoPlatform,
  vaultKey: Uint8Array,
  vaultId: string,
  nameIndexKey: Uint8Array,
): Promise<string> {
  return toBase64Url(await wrapKey(platform, vaultKey, nameIndexKey, nameIndexKeyContext(vaultId)));
}

export async function unwrapNameIndexKey(
  platform: VaultCryptoPlatform,
  vaultKey: Uint8Array,
  vaultId: string,
  wrapped: string,
): Promise<Uint8Array> {
  return unwrapKey(platform, vaultKey, fromBase64Url(wrapped), nameIndexKeyContext(vaultId));
}
