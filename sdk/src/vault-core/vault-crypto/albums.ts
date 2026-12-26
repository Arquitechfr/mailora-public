// Generated from the Mailora apps, which use this same code. Do not edit.
import type { VaultCryptoPlatform } from './platform.js';
import { KEY_LENGTH, openEnvelope, sealEnvelope, unwrapKey, wrapKey } from './aead.js';
import { fromBase64Url, fromUtf8, toBase64Url, utf8, wipe } from './encoding.js';
import { linkContentContext } from './link.js';

export const albumKeyContext = (vaultId: string, albumId: string) => `mailora:v1:album-key:${vaultId}:${albumId}`;
export const albumContext = (albumId: string) => `mailora:v1:album:${albumId}`;

export const ALBUM_NAME_MAX = 200;

export interface AlbumData {
  name: string;

  photos: string[];

  link?: { id: string; key: string; contentKey: string } | null;
}

export interface SealedAlbum {
  wrappedKey: string;
  ciphertext: string;
}

function parseAlbum(raw: unknown): AlbumData {
  const value = (raw ?? {}) as Partial<AlbumData>;
  const photos = Array.isArray(value.photos) ? value.photos.filter((p): p is string => typeof p === 'string') : [];
  const link =
    value.link &&
    typeof value.link.id === 'string' &&
    typeof value.link.key === 'string' &&
    typeof value.link.contentKey === 'string'
      ? { id: value.link.id, key: value.link.key, contentKey: value.link.contentKey }
      : null;
  return { name: typeof value.name === 'string' ? value.name.slice(0, ALBUM_NAME_MAX) : '', photos, link };
}

export async function sealAlbum(
  platform: VaultCryptoPlatform,
  vaultKey: Uint8Array,
  vaultId: string,
  albumId: string,
  data: AlbumData,
): Promise<SealedAlbum> {
  const ak = platform.randomBytes(KEY_LENGTH);
  const plaintext = utf8(JSON.stringify(parseAlbum(data)));
  try {
    return {
      wrappedKey: toBase64Url(await wrapKey(platform, vaultKey, ak, albumKeyContext(vaultId, albumId))),
      ciphertext: toBase64Url(await sealEnvelope(platform, ak, plaintext, albumContext(albumId))),
    };
  } finally {
    wipe(ak, plaintext);
  }
}

export async function openAlbum(
  platform: VaultCryptoPlatform,
  vaultKey: Uint8Array,
  vaultId: string,
  albumId: string,
  sealed: SealedAlbum,
): Promise<AlbumData> {
  const ak = await unwrapKey(platform, vaultKey, fromBase64Url(sealed.wrappedKey), albumKeyContext(vaultId, albumId));
  try {
    const plain = await openEnvelope(platform, ak, fromBase64Url(sealed.ciphertext), albumContext(albumId));
    try {
      return parseAlbum(JSON.parse(fromUtf8(plain)));
    } finally {
      wipe(plain);
    }
  } finally {
    wipe(ak);
  }
}

export interface AlbumLinkPhoto {
  fileId: string;
  name: string;
  mimeType: string;
  size: number;

  wrappedFileKey: string;
}

export interface AlbumLinkSnapshot {
  v: 1;
  kind: 'album';
  name: string;
  photos: AlbumLinkPhoto[];
}

export async function sealAlbumSnapshot(
  platform: VaultCryptoPlatform,
  contentKey: Uint8Array,
  linkId: string,
  snapshot: AlbumLinkSnapshot,
): Promise<string> {
  return toBase64Url(
    await sealEnvelope(platform, contentKey, utf8(JSON.stringify(snapshot)), linkContentContext(linkId)),
  );
}

export async function openAlbumSnapshot(
  platform: VaultCryptoPlatform,
  contentKey: Uint8Array,
  linkId: string,
  ciphertext: string,
): Promise<AlbumLinkSnapshot> {
  const plain = await openEnvelope(platform, contentKey, fromBase64Url(ciphertext), linkContentContext(linkId));
  const raw = JSON.parse(fromUtf8(plain)) as Partial<AlbumLinkSnapshot>;
  const photos = (Array.isArray(raw.photos) ? raw.photos : []).filter(
    (p): p is AlbumLinkPhoto =>
      Boolean(p) && typeof p.fileId === 'string' && typeof p.wrappedFileKey === 'string' && typeof p.name === 'string',
  );
  return { v: 1, kind: 'album', name: typeof raw.name === 'string' ? raw.name : '', photos };
}
