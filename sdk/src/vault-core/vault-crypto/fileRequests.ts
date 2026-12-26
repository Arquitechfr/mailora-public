// Generated from the Mailora apps, which use this same code. Do not edit.
import type { VaultCryptoPlatform } from './platform.js';
import { KEY_LENGTH, openEnvelope, sealEnvelope, unwrapKey, wrapKey } from './aead.js';
import { fromBase64Url, fromUtf8, toBase64Url, utf8, wipe } from './encoding.js';
import { openSealed, sealToRecipient } from './grant.js';
import type { IdentitySecrets } from './identity.js';
import { hkdfLabel } from './kdf.js';

export const fileRequestContext = (requestId: string) => `mailora:v1:file-request:${requestId}`;
export const fileRequestKeyContext = (vaultId: string, requestId: string) =>
  `mailora:v1:file-request-key:${vaultId}:${requestId}`;
export const dropKeyContext = (requestId: string, dropId: string, fileId: string) =>
  `mailora:v1:drop:${requestId}:${dropId}:${fileId}`;
const dropMetaContext = (dropId: string) => `mailora:v1:drop-meta:${dropId}`;

export interface FileRequestPayload {
  v: 1;
  title: string;
  message: string;
  ownerKey: string;
  fingerprint: string;
}

export interface DropMeta {
  name: string;
  mimeType: string;
  size: number;
}

export async function sealFileRequest(
  platform: VaultCryptoPlatform,
  key: Uint8Array,
  requestId: string,
  payload: FileRequestPayload,
) {
  return toBase64Url(await sealEnvelope(platform, key, utf8(JSON.stringify(payload)), fileRequestContext(requestId)));
}

export async function openFileRequest(
  platform: VaultCryptoPlatform,
  key: Uint8Array,
  requestId: string,
  ciphertext: string,
): Promise<FileRequestPayload> {
  const raw = JSON.parse(
    fromUtf8(await openEnvelope(platform, key, fromBase64Url(ciphertext), fileRequestContext(requestId))),
  ) as Partial<FileRequestPayload>;
  if (typeof raw.ownerKey !== 'string' || typeof raw.fingerprint !== 'string') throw new Error('file-request: format');
  return {
    v: 1,
    title: typeof raw.title === 'string' ? raw.title.slice(0, 200) : '',
    message: typeof raw.message === 'string' ? raw.message.slice(0, 2_000) : '',
    ownerKey: raw.ownerKey,
    fingerprint: raw.fingerprint,
  };
}

export async function wrapFileRequestKey(
  platform: VaultCryptoPlatform,
  vaultKey: Uint8Array,
  vaultId: string,
  requestId: string,
  key: Uint8Array,
) {
  return toBase64Url(await wrapKey(platform, vaultKey, key, fileRequestKeyContext(vaultId, requestId)));
}

export async function unwrapFileRequestKey(
  platform: VaultCryptoPlatform,
  vaultKey: Uint8Array,
  vaultId: string,
  requestId: string,
  wrapped: string,
) {
  return unwrapKey(platform, vaultKey, fromBase64Url(wrapped), fileRequestKeyContext(vaultId, requestId));
}

export async function sealDrop(
  platform: VaultCryptoPlatform,
  ownerKey: string,
  ids: { requestId: string; dropId: string; fileId: string },
  fileKey: Uint8Array,
  meta: DropMeta,
) {
  if (fileKey.length !== KEY_LENGTH) throw new Error('file-request: key');
  const metaKey = hkdfLabel(fileKey, 'drop-meta');
  try {
    return {
      sealedKey: await sealToRecipient(
        platform,
        ownerKey,
        fileKey,
        dropKeyContext(ids.requestId, ids.dropId, ids.fileId),
      ),
      sealedMeta: toBase64Url(
        await sealEnvelope(platform, metaKey, utf8(JSON.stringify(meta)), dropMetaContext(ids.dropId)),
      ),
    };
  } finally {
    wipe(metaKey);
  }
}

export async function openDrop(
  platform: VaultCryptoPlatform,
  identity: IdentitySecrets,
  ids: { requestId: string; dropId: string; fileId: string },
  sealed: { sealedKey: string; sealedMeta: string },
): Promise<{ fileKey: Uint8Array; meta: DropMeta }> {
  const fileKey = await openSealed(
    platform,
    identity,
    sealed.sealedKey,
    dropKeyContext(ids.requestId, ids.dropId, ids.fileId),
  );
  const metaKey = hkdfLabel(fileKey, 'drop-meta');
  try {
    const raw = JSON.parse(
      fromUtf8(await openEnvelope(platform, metaKey, fromBase64Url(sealed.sealedMeta), dropMetaContext(ids.dropId))),
    ) as Partial<DropMeta>;
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 255) : 'file';
    return {
      fileKey,
      meta: { name, mimeType: typeof raw.mimeType === 'string' ? raw.mimeType : '', size: Number(raw.size) || 0 },
    };
  } catch (error) {
    wipe(fileKey);
    throw error;
  } finally {
    wipe(metaKey);
  }
}
