// Generated from the Mailora apps, which use this same code. Do not edit.
import type { VaultCryptoPlatform } from './platform.js';
import { openEnvelope, sealEnvelope } from './aead.js';
import { fromBase64Url, fromUtf8, toBase64Url, utf8, wipe } from './encoding.js';

export const commentContext = (itemId: string, commentId: string) => `mailora:v1:comment:${itemId}:${commentId}`;

export const COMMENT_MAX_LENGTH = 4_000;

export interface CommentBody {
  v: 1;
  text: string;
}

export async function encryptComment(
  platform: VaultCryptoPlatform,
  itemKey: Uint8Array,
  itemId: string,
  commentId: string,
  text: string,
): Promise<string> {
  const body: CommentBody = { v: 1, text: text.slice(0, COMMENT_MAX_LENGTH) };
  const plaintext = utf8(JSON.stringify(body));
  try {
    return toBase64Url(await sealEnvelope(platform, itemKey, plaintext, commentContext(itemId, commentId)));
  } finally {
    wipe(plaintext);
  }
}

export async function decryptComment(
  platform: VaultCryptoPlatform,
  itemKey: Uint8Array,
  itemId: string,
  commentId: string,
  ciphertext: string,
): Promise<string> {
  const plain = await openEnvelope(platform, itemKey, fromBase64Url(ciphertext), commentContext(itemId, commentId));
  try {
    const body = JSON.parse(fromUtf8(plain)) as Partial<CommentBody>;
    return typeof body.text === 'string' ? body.text.slice(0, COMMENT_MAX_LENGTH) : '';
  } finally {
    wipe(plain);
  }
}
