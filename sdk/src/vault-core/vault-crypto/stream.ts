// Generated from the Mailora apps, which use this same code. Do not edit.
import { aesGcmDecrypt, aesGcmEncrypt, KEY_LENGTH, TAG_LENGTH, unwrapKey, VaultCryptoError, wrapKey } from "./aead.js";
import { concatBytes, fromBase64Url, objectIdBytes, toBase64Url, u32be, utf8 } from "./encoding.js";
import { sha256Bytes } from "./kdf.js";
import type { VaultCryptoPlatform } from "./platform.js";

export const FILE_CHUNK_SIZE = 4 * 1024 * 1024;
const MAGIC = utf8("MLVF");
const FORMAT_VERSION = 0x01;
const NONCE_PREFIX_LENGTH = 7;
export const FILE_HEADER_LENGTH = MAGIC.length + 1 + 4 + NONCE_PREFIX_LENGTH + 12;

export const fileKeyContext = (itemId: string, fileId: string) => `mailora:v1:fk:${itemId}:${fileId}`;

export interface FileHeader {
  bytes: Uint8Array;
  chunkSize: number;
  noncePrefix: Uint8Array;
  digest: Uint8Array;
}

export function chunkCountFor(size: number, chunkSize = FILE_CHUNK_SIZE): number {
  return Math.max(1, Math.ceil(size / chunkSize));
}

export function encryptedSizeFor(size: number, chunkSize = FILE_CHUNK_SIZE): number {
  return size + chunkCountFor(size, chunkSize) * TAG_LENGTH;
}

export function createFileHeader(platform: VaultCryptoPlatform, fileId: string, chunkSize = FILE_CHUNK_SIZE): FileHeader {
  const noncePrefix = platform.randomBytes(NONCE_PREFIX_LENGTH);
  const bytes = concatBytes(MAGIC, Uint8Array.of(FORMAT_VERSION), u32be(chunkSize), noncePrefix, objectIdBytes(fileId));
  return { bytes, chunkSize, noncePrefix, digest: sha256Bytes(bytes) };
}

export function parseFileHeader(encoded: string, fileId: string): FileHeader {
  const bytes = fromBase64Url(encoded);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magicOk = bytes.length === FILE_HEADER_LENGTH && MAGIC.every((b, i) => bytes[i] === b);
  if (!magicOk || bytes[4] !== FORMAT_VERSION) throw new VaultCryptoError("format");
  const expectedId = objectIdBytes(fileId);
  if (!expectedId.every((b, i) => bytes[FILE_HEADER_LENGTH - 12 + i] === b)) throw new VaultCryptoError("format");
  const chunkSize = view.getUint32(5, false);
  if (chunkSize < 1024 || chunkSize > 64 * 1024 * 1024) throw new VaultCryptoError("format");
  return { bytes, chunkSize, noncePrefix: bytes.slice(9, 9 + NONCE_PREFIX_LENGTH), digest: sha256Bytes(bytes) };
}

export function encodeFileHeader(header: FileHeader): string {
  return toBase64Url(header.bytes);
}

function chunkNonce(header: FileHeader, index: number, last: boolean): Uint8Array {
  return concatBytes(header.noncePrefix, u32be(index), Uint8Array.of(last ? 1 : 0));
}

function chunkAad(header: FileHeader, index: number, last: boolean): Uint8Array {
  return concatBytes(header.digest, u32be(index), Uint8Array.of(last ? 1 : 0));
}

export async function encryptFileChunk(
  platform: VaultCryptoPlatform,
  fileKey: Uint8Array,
  header: FileHeader,
  index: number,
  last: boolean,
  plaintext: Uint8Array,
): Promise<Uint8Array> {
  if (plaintext.length > header.chunkSize || (!last && plaintext.length !== header.chunkSize)) {
    throw new VaultCryptoError("params");
  }
  return aesGcmEncrypt(platform, fileKey, chunkNonce(header, index, last), plaintext, chunkAad(header, index, last));
}

export async function decryptFileChunk(
  platform: VaultCryptoPlatform,
  fileKey: Uint8Array,
  header: FileHeader,
  index: number,
  last: boolean,
  ciphertext: Uint8Array,
): Promise<Uint8Array> {
  return aesGcmDecrypt(platform, fileKey, chunkNonce(header, index, last), ciphertext, chunkAad(header, index, last));
}

export function newFileKey(platform: VaultCryptoPlatform): Uint8Array {
  return platform.randomBytes(KEY_LENGTH);
}

export async function wrapFileKey(platform: VaultCryptoPlatform, itemKey: Uint8Array, itemId: string, fileId: string, fileKey: Uint8Array) {
  return toBase64Url(await wrapKey(platform, itemKey, fileKey, fileKeyContext(itemId, fileId)));
}

export async function unwrapFileKey(platform: VaultCryptoPlatform, itemKey: Uint8Array, itemId: string, fileId: string, wrapped: string) {
  return unwrapKey(platform, itemKey, fromBase64Url(wrapped), fileKeyContext(itemId, fileId));
}
