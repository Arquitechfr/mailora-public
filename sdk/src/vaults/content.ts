import { sha256 } from '@noble/hashes/sha2.js';
import { chunkCountFor, encryptedSizeFor, FILE_CHUNK_SIZE } from '../vault-core/vault-crypto/stream.js';
import { toHex } from '../vault-core/vault-crypto/encoding.js';
import { VaultError } from './errors.js';
import type { VaultSession } from './session.js';
import type { ItemRecord } from './vault.js';

export type FileContent = string | Uint8Array | ArrayBuffer | Blob;
export type Progress = (done: number, total: number) => void;

const PARALLEL = 3;

/** A `Blob` is read piece by piece: `fs.openAsBlob(path)` sends a large file without loading it. */
export const toBlob = (content: FileContent): Blob => (content instanceof Blob ? content : new Blob([content as BlobPart]));

const sliceOf = async (blob: Blob, index: number) =>
  new Uint8Array(await blob.slice(index * FILE_CHUNK_SIZE, (index + 1) * FILE_CHUNK_SIZE).arrayBuffer());

export async function sha256Of(blob: Blob): Promise<string> {
  const hash = sha256.create();
  for (let index = 0; index < chunkCountFor(blob.size); index += 1) hash.update(await sliceOf(blob, index));
  return toHex(hash.digest());
}

type KeyRecord = Pick<ItemRecord, 'id' | 'wrappedItemKey' | 'ikEpoch'>;
const keyed = (record: KeyRecord) => ({ id: record.id, wrappedItemKey: record.wrappedItemKey, ikEpoch: record.ikEpoch, type: 'file' as const });

/** Encrypts and sends a file for an existing item. */
export async function sendFile(session: VaultSession, vaultId: string, record: KeyRecord, fileId: string, blob: Blob, onProgress?: Progress): Promise<void> {
  const { files, keys } = session;
  const chunkCount = chunkCountFor(blob.size);
  const { header, wrappedFileKey } = await keys.prepareFile(vaultId, keyed(record), fileId, FILE_CHUNK_SIZE);
  try {
    await files.create({
      vaultId, fileId, itemId: record.id, header, wrappedFileKey, chunkSize: FILE_CHUNK_SIZE, chunkCount, sizeBytes: encryptedSizeFor(blob.size),
    });
    let next = 0;
    let sent = 0;
    const worker = async () => {
      while (next < chunkCount) {
        const index = next++;
        const plain = await sliceOf(blob, index);
        const sealed = await keys.encryptChunk(fileId, index, index === chunkCount - 1, plain);
        await files.putChunk({ vaultId, fileId, index, body: new Blob([sealed as BlobPart], { type: 'application/octet-stream' }) });
        onProgress?.((sent += plain.length), blob.size);
      }
    };
    // All workers settle before the file key is released.
    const results = await Promise.allSettled(Array.from({ length: Math.min(PARALLEL, chunkCount) }, () => worker().catch((error) => { next = chunkCount; throw error; })));
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) throw failed.reason;
    await files.complete({ vaultId, fileId });
  } finally {
    keys.releaseFile(fileId);
  }
}

/** Downloads and decrypts a file, one chunk at a time. A missing or altered chunk is an error, never a shorter file. */
export async function* readFile(session: VaultSession, vaultId: string, record: KeyRecord, fileId: string): AsyncGenerator<Uint8Array> {
  const { files, keys } = session;
  const { file } = await files.get({ vaultId, fileId });
  if (file.state !== 'ready') throw new VaultError('content_unavailable', 'This file is still being uploaded.');
  await keys.openFile(vaultId, keyed(record), fileId, file.header, file.wrappedFileKey);
  try {
    for (let index = 0; index < file.chunkCount; index += 1) {
      const sealed = (await files.getChunk({ vaultId, fileId, index })) as Blob;
      let plain: Uint8Array;
      try {
        plain = await keys.decryptChunk(fileId, index, index === file.chunkCount - 1, new Uint8Array(await sealed.arrayBuffer()));
      } catch {
        throw new VaultError('content_unavailable', 'The content of this file was altered.');
      }
      yield plain;
    }
  } finally {
    keys.releaseFile(fileId);
  }
}
