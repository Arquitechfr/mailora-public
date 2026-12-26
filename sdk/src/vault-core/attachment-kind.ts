// Generated from the Mailora apps, which use this same code. Do not edit.
export type AttachmentCategory =
  | 'image'
  | 'pdf'
  | 'text'
  | 'audio'
  | 'video'
  | 'archive'
  | 'spreadsheet'
  | 'document'
  | 'presentation'
  | 'other';

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'weba']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'ogv', 'mov', 'mkv']);
const TEXT_EXTS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'csv',
  'tsv',
  'html',
  'htm',
  'xml',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'py',
  'sh',
  'bash',
  'yaml',
  'yml',
  'log',
  'sql',
  'env',
  'ini',
]);
const ARCHIVE_EXTS = new Set(['zip', 'tar', 'gz', 'tgz', 'bz2', '7z', 'rar']);
const SPREADSHEET_EXTS = new Set(['xls', 'xlsx', 'ods']);
const DOCUMENT_EXTS = new Set(['doc', 'docx', 'odt', 'rtf']);
const PRESENTATION_EXTS = new Set(['ppt', 'pptx', 'odp']);

export function getFileExtension(filename: string): string {
  const parts = filename.split('.');
  if (parts.length < 2) return '';
  return (parts[parts.length - 1] ?? '').toLowerCase().trim();
}

export function getAttachmentCategory(contentType: string, filename: string): AttachmentCategory {
  const mime = (contentType.toLowerCase().split(';')[0] ?? '').trim();
  const ext = getFileExtension(filename);

  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }

  if (mime.startsWith('image/') || IMAGE_EXTS.has(ext)) {
    return 'image';
  }

  if (mime.startsWith('audio/') || AUDIO_EXTS.has(ext)) {
    return 'audio';
  }

  if (mime.startsWith('video/') || VIDEO_EXTS.has(ext)) {
    return 'video';
  }

  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/typescript' ||
    TEXT_EXTS.has(ext)
  ) {
    return 'text';
  }

  if (
    mime.includes('spreadsheet') ||
    mime === 'application/vnd.ms-excel' ||
    SPREADSHEET_EXTS.has(ext)
  ) {
    return 'spreadsheet';
  }

  if (mime.includes('wordprocessingml') || mime === 'application/msword' || DOCUMENT_EXTS.has(ext)) {
    return 'document';
  }

  if (
    mime.includes('presentationml') ||
    mime === 'application/vnd.ms-powerpoint' ||
    PRESENTATION_EXTS.has(ext)
  ) {
    return 'presentation';
  }

  if (
    mime.includes('zip') ||
    mime.includes('tar') ||
    mime.includes('compressed') ||
    ARCHIVE_EXTS.has(ext)
  ) {
    return 'archive';
  }

  return 'other';
}

export function isAttachmentPreviewable(contentType: string, filename: string): boolean {
  const category = getAttachmentCategory(contentType, filename);
  return (
    category === 'image' ||
    category === 'pdf' ||
    category === 'text' ||
    category === 'audio' ||
    category === 'video'
  );
}

export function getLanguageFromFilename(filename: string): string {
  const ext = getFileExtension(filename);
  switch (ext) {
    case 'js':
    case 'jsx':
      return 'javascript';
    case 'ts':
    case 'tsx':
      return 'typescript';
    case 'json':
      return 'json';
    case 'html':
    case 'htm':
      return 'html';
    case 'css':
      return 'css';
    case 'py':
      return 'python';
    case 'md':
    case 'markdown':
      return 'markdown';
    case 'sh':
    case 'bash':
      return 'bash';
    case 'yaml':
    case 'yml':
      return 'yaml';
    case 'xml':
      return 'xml';
    case 'sql':
      return 'sql';
    default:
      return 'plaintext';
  }
}
