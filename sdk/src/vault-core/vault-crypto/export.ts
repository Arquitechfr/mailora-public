// Generated from the Mailora apps, which use this same code. Do not edit.
import { KEY_LENGTH, openEnvelope, sealEnvelope, VaultCryptoError } from "./aead.js";
import { fromBase64Url, fromUtf8, toBase64Url, utf8, wipe } from "./encoding.js";
import { hkdfLabel, newKdfParams, normalizeMasterPassword } from "./kdf.js";
import { parseItemData, VAULT_ITEM_TYPES, type VaultItemData, type VaultItemType } from "./items.js";
import { assertKdfParams, type KdfParams, type VaultCryptoPlatform } from "./platform.js";

export const EXPORT_FORMAT = "mailora-vault-export";
const EXPORT_CONTEXT = "mailora:v1:export";

export interface ExportPayload {
  exportedAt: string;
  vaults: { name: string; color: string; icon: string; items: { type: VaultItemType; favorite: boolean; data: VaultItemData }[] }[];
}

export interface EncryptedExport {
  format: typeof EXPORT_FORMAT;
  version: 1;
  kdf: KdfParams;
  ciphertext: string;
}

async function exportKey(platform: VaultCryptoPlatform, password: string, kdf: KdfParams) {
  const pw = normalizeMasterPassword(password);
  const stretched = await platform.argon2id(pw, fromBase64Url(kdf.salt), kdf, KEY_LENGTH);
  const key = hkdfLabel(stretched, "export");
  wipe(pw, stretched);
  return key;
}

export async function encryptExport(platform: VaultCryptoPlatform, password: string, payload: ExportPayload): Promise<EncryptedExport> {
  const kdf = newKdfParams(platform);
  const key = await exportKey(platform, password, kdf);
  try {
    const sealed = await sealEnvelope(platform, key, utf8(JSON.stringify(payload)), EXPORT_CONTEXT);
    return { format: EXPORT_FORMAT, version: 1, kdf, ciphertext: toBase64Url(sealed) };
  } finally {
    wipe(key);
  }
}

export function isEncryptedExport(value: unknown): value is EncryptedExport {
  const v = value as Partial<EncryptedExport> | null;
  return Boolean(v && v.format === EXPORT_FORMAT && v.version === 1 && v.kdf && typeof v.ciphertext === "string");
}

export async function decryptExport(platform: VaultCryptoPlatform, password: string, file: EncryptedExport): Promise<ExportPayload> {
  assertKdfParams(file.kdf);
  const key = await exportKey(platform, password, file.kdf);
  try {
    const raw = JSON.parse(fromUtf8(await openEnvelope(platform, key, fromBase64Url(file.ciphertext), EXPORT_CONTEXT))) as Partial<ExportPayload>;
    if (!Array.isArray(raw.vaults)) throw new VaultCryptoError("format");
    return {
      exportedAt: String(raw.exportedAt ?? ""),
      vaults: raw.vaults.map((v) => ({
        name: String(v?.name ?? ""),
        color: String(v?.color ?? "slate"),
        icon: String(v?.icon ?? "vault"),
        items: (Array.isArray(v?.items) ? v.items : [])
          .filter((i) => (VAULT_ITEM_TYPES as readonly string[]).includes(i?.type))
          .map((i) => ({ type: i.type, favorite: i.favorite === true, data: parseItemData(i.type, i.data) })),
      })),
    };
  } finally {
    wipe(key);
  }
}
