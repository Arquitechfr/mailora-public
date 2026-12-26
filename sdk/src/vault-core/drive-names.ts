// Generated from the Mailora apps, which use this same code. Do not edit.
export function canonicalDriveName(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}

export function splitName(name: string, isFolder = false): { base: string; ext: string } {
  if (isFolder) return { base: name, ext: '' };
  const dot = name.lastIndexOf('.');

  if (dot <= 0 || dot === name.length - 1) return { base: name, ext: '' };
  return { base: name.slice(0, dot), ext: name.slice(dot) };
}

const SUFFIX = /^(.*) \((\d+)\)$/;

export function nameKey(name: string): string {
  return canonicalDriveName(name);
}

export function uniqueName(name: string, taken: Iterable<string>, isFolder = false): string {
  const used = new Set<string>();
  for (const t of taken) used.add(nameKey(t));
  if (!used.has(nameKey(name))) return name;
  const { base, ext } = splitName(name, isFolder);
  const match = SUFFIX.exec(base);
  const stem = match ? match[1]! : base;
  let n = match ? Number(match[2]) + 1 : 2;
  for (;;) {
    const candidate = `${stem} (${n})${ext}`;
    if (!used.has(nameKey(candidate))) return candidate;
    n++;
  }
}

const FORBIDDEN = /[/\\\u0000-\u001f\u007f]/;
export const MAX_NAME_LENGTH = 255;

export function withConflictLabel(name: string, label: string, isFolder = false): string {
  const { base, ext } = splitName(name, isFolder);
  return `${base} (${label})${ext}`;
}

export function isValidName(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_NAME_LENGTH && trimmed !== '.' && trimmed !== '..' && !FORBIDDEN.test(trimmed);
}
