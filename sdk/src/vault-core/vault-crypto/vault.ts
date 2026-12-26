// Generated from the Mailora apps, which use this same code. Do not edit.
import { KEY_LENGTH, openEnvelope, sealEnvelope, unwrapKey, wrapKey } from "./aead.js";
import { fromBase64Url, fromUtf8, toBase64Url, utf8, wipe } from "./encoding.js";
import type { VaultCryptoPlatform } from "./platform.js";
import { parseItemData, type VaultItemData, type VaultItemType } from "./items.js";

export const vaultKeyContext = (vaultId: string, epoch: number) => `mailora:v1:vk:${vaultId}:${epoch}`;
export const vaultMetaContext = (vaultId: string) => `mailora:v1:vault-meta:${vaultId}`;
export const itemKeyContext = (vaultId: string, itemId: string, epoch: number) =>
  `mailora:v1:ik:${vaultId}:${itemId}:${epoch}`;
export const itemDataContext = (itemId: string, type: VaultItemType) => `mailora:v1:item:${itemId}:${type}`;

export interface VaultMeta {
  v: 1;
  name: string;

  color: string;
  icon: string;
  description?: string;
}

export function newVaultKey(platform: VaultCryptoPlatform): Uint8Array {
  return platform.randomBytes(KEY_LENGTH);
}

export async function wrapVaultKey(platform: VaultCryptoPlatform, userKey: Uint8Array, vaultId: string, epoch: number, vaultKey: Uint8Array) {
  return toBase64Url(await wrapKey(platform, userKey, vaultKey, vaultKeyContext(vaultId, epoch)));
}

export async function unwrapVaultKey(platform: VaultCryptoPlatform, userKey: Uint8Array, vaultId: string, epoch: number, wrapped: string) {
  return unwrapKey(platform, userKey, fromBase64Url(wrapped), vaultKeyContext(vaultId, epoch));
}

export async function encryptVaultMeta(platform: VaultCryptoPlatform, vaultKey: Uint8Array, vaultId: string, meta: VaultMeta) {
  return toBase64Url(await sealEnvelope(platform, vaultKey, utf8(JSON.stringify(meta)), vaultMetaContext(vaultId)));
}

export async function decryptVaultMeta(platform: VaultCryptoPlatform, vaultKey: Uint8Array, vaultId: string, encrypted: string): Promise<VaultMeta> {
  const plain = await openEnvelope(platform, vaultKey, fromBase64Url(encrypted), vaultMetaContext(vaultId));
  const parsed = JSON.parse(fromUtf8(plain)) as Partial<VaultMeta>;
  return {
    v: 1,
    name: String(parsed.name ?? ""),
    color: String(parsed.color ?? "slate"),
    icon: String(parsed.icon ?? "vault"),
    ...(parsed.description ? { description: String(parsed.description) } : {}),
  };
}

export interface EncryptedItem {
  wrappedItemKey: string;
  ciphertext: string;
  ikEpoch: number;

  nameHash?: string;
}

export async function encryptNewItem(
  platform: VaultCryptoPlatform,
  vaultKey: Uint8Array,
  vaultId: string,
  epoch: number,
  itemId: string,
  type: VaultItemType,
  data: VaultItemData,
): Promise<EncryptedItem> {
  const itemKey = platform.randomBytes(KEY_LENGTH);
  try {
    return {
      wrappedItemKey: toBase64Url(await wrapKey(platform, vaultKey, itemKey, itemKeyContext(vaultId, itemId, epoch))),
      ciphertext: await encryptItemData(platform, itemKey, itemId, type, data),
      ikEpoch: epoch,
    };
  } finally {
    wipe(itemKey);
  }
}

export async function unwrapItemKey(
  platform: VaultCryptoPlatform,
  vaultKey: Uint8Array,
  vaultId: string,
  epoch: number,
  itemId: string,
  wrapped: string,
): Promise<Uint8Array> {
  return unwrapKey(platform, vaultKey, fromBase64Url(wrapped), itemKeyContext(vaultId, itemId, epoch));
}

export async function rewrapItemKey(
  platform: VaultCryptoPlatform,
  itemKey: Uint8Array,
  vaultKey: Uint8Array,
  vaultId: string,
  epoch: number,
  itemId: string,
): Promise<string> {
  return toBase64Url(await wrapKey(platform, vaultKey, itemKey, itemKeyContext(vaultId, itemId, epoch)));
}

export async function encryptItemData(
  platform: VaultCryptoPlatform,
  itemKey: Uint8Array,
  itemId: string,
  type: VaultItemType,
  data: VaultItemData,
): Promise<string> {
  const plaintext = utf8(JSON.stringify(data));
  try {
    return toBase64Url(await sealEnvelope(platform, itemKey, plaintext, itemDataContext(itemId, type)));
  } finally {
    wipe(plaintext);
  }
}

export async function decryptItemData(
  platform: VaultCryptoPlatform,
  itemKey: Uint8Array,
  itemId: string,
  type: VaultItemType,
  ciphertext: string,
): Promise<VaultItemData> {
  const plaintext = await openEnvelope(platform, itemKey, fromBase64Url(ciphertext), itemDataContext(itemId, type));
  try {
    return parseItemData(type, JSON.parse(fromUtf8(plaintext)));
  } finally {
    wipe(plaintext);
  }
}
