// Generated from the Mailora apps, which use this same code. Do not edit.
import { getFileExtension } from './attachment-kind.js';
import type { FileFields, VaultItemData } from './vault-crypto/items.js';

const GENERIC_MIMES = new Set(['', 'application/octet-stream', 'binary/octet-stream', 'application/unknown']);

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  heic: 'image/heic',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  zip: 'application/zip',
};

export function normalizeMime(mime: string | null | undefined): string {
  return (mime ?? '').toLowerCase().split(';')[0]!.trim();
}

export function resolveFileMime(declared: string | null | undefined, fileName: string): string {
  const mime = normalizeMime(declared);
  if (!GENERIC_MIMES.has(mime)) return mime;
  return MIME_BY_EXTENSION[getFileExtension(fileName)] ?? 'application/octet-stream';
}

export function renameKeepingExtension(input: string, original: string): string {
  const name = input.trim();
  if (!name) return original;
  if (getFileExtension(name)) return name;
  const dot = original.lastIndexOf('.');
  return dot > 0 && getFileExtension(original) ? `${name}${original.slice(dot)}` : name;
}

export function renamedItemData(
  type: 'file' | 'folder',
  data: VaultItemData,
  input: string,
  fallbackName: string,
): VaultItemData {
  if (type === 'folder') return { ...data, name: input.trim() };
  const fields = data.fields as FileFields;
  const fileName = renameKeepingExtension(input, fields.fileName || fallbackName);
  return { ...data, name: fileName, fields: { ...fields, fileName } };
}

export function withFileRename(data: VaultItemData, original: { type: string; data?: VaultItemData | null } | undefined): VaultItemData {
  if (original?.type !== 'file' || !original.data) return data;
  const before = (original.data.fields as FileFields).fileName;
  const fields = data.fields as FileFields;
  return { ...data, fields: { ...fields, fileName: renameKeepingExtension(fields.fileName, before) } };
}

export function currentFileId(item: { fileIds: string[]; liveFileId?: string | null; data?: VaultItemData | null }): string | null {
  const declared = (item.data?.fields as Partial<FileFields> | undefined)?.fileId;
  if (declared && item.fileIds.includes(declared)) return declared;
  if (item.liveFileId && item.fileIds.includes(item.liveFileId)) return item.liveFileId;
  return item.fileIds.length === 1 ? item.fileIds[0]! : null;
}

export function fileMarks(data: VaultItemData | null | undefined): Pick<FileFields, "template" | "kept"> {
  const { template, kept } = (data?.fields ?? {}) as Partial<FileFields>;
  return { ...(template ? { template } : {}), ...(kept ? { kept } : {}) };
}
