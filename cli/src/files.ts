import { createWriteStream } from 'node:fs';
import { lstat, mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { finished } from 'node:stream/promises';
import { once } from 'node:events';
import { openAsBlob } from 'node:fs';
import type { DriveEntry, DriveVault, Progress } from '@mailora/sdk/vaults';
import { UsageError } from './io.js';

/**
 * Local name of a Drive entry. A name comes from another device, sometimes
 * from another person: it must never climb out of the chosen folder.
 */
export function localName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f/\\]/g, '_').replace(process.platform === 'win32' ? /[<>:"|?*]|[. ]+$/g : /$^/, '_');
  return /^\.{0,2}$/.test(clean) ? `_${clean}` : clean;
}

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
export const localStat = (path: string) => stat(path).catch((error) => (missing(error) ? null : Promise.reject(error)));

/** Writes next to the destination, then renames: an interrupted download never looks complete. */
async function saveFile(drive: DriveVault, entry: DriveEntry, destination: string, force: boolean): Promise<void> {
  const existing = await localStat(destination);
  if (existing?.isDirectory()) throw new UsageError(`${destination} is a folder.`);
  if (existing && !force) throw new UsageError(`${destination} exists. Use --force to replace it.`);
  await mkdir(dirname(destination), { recursive: true });
  const partial = `${destination}.${process.pid}.part`;
  try {
    const out = createWriteStream(partial, { flags: 'wx' });
    try {
      for await (const chunk of drive.stream(entry.id)) if (!out.write(chunk)) await once(out, 'drain');
    } catch (error) {
      out.destroy();
      throw error;
    }
    out.end();
    await finished(out);
    // Without --force, a file created meanwhile is not replaced either.
    if (!force && (await localStat(destination))) throw new UsageError(`${destination} exists. Use --force to replace it.`);
    await rename(partial, destination);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
}

export interface Saved {
  path: string;
  file: string;
  size: number;
}

/** Downloads a file or a whole folder. `destination` is a folder, or the name to give. */
export async function download(drive: DriveVault, entry: DriveEntry, destination: string, force: boolean, onFile?: (saved: Saved) => void): Promise<Saved[]> {
  const target = (await localStat(destination))?.isDirectory() || /[/\\]$/.test(destination) ? join(destination, localName(entry.name)) : resolve(destination);
  const saved: Saved[] = [];
  const save = async (file: DriveEntry, path: string) => {
    await saveFile(drive, file, path, force);
    const result = { path: file.path, file: path, size: file.size };
    saved.push(result);
    onFile?.(result);
  };
  if (entry.type === 'file') {
    await save(entry, target);
    return saved;
  }
  const walk = async (folder: DriveEntry, into: string): Promise<void> => {
    await mkdir(into, { recursive: true });
    const used = new Set<string>();
    for (const child of await drive.entriesIn(folder.id)) {
      const name = localName(child.name);
      // Two names can become the same one on this system.
      const path = join(into, used.has(name.toLowerCase()) ? `${child.id} ${name}` : name);
      used.add(name.toLowerCase());
      if (child.type === 'folder') await walk(child, path);
      else await save(child, path);
    }
  };
  await walk(entry, target);
  return saved;
}

export interface Local {
  file: string;
  /** Path in Drive, below the destination. */
  target: string;
  folder: boolean;
}

/** Files and folders under a local path. Links are left out: they could lead anywhere on the computer. */
export async function localTree(path: string, target: string): Promise<{ entries: Local[]; skipped: string[] }> {
  const entries: Local[] = [];
  const skipped: string[] = [];
  const walk = async (file: string, to: string) => {
    const info = await lstat(file);
    if (info.isDirectory()) {
      entries.push({ file, target: to, folder: true });
      for (const name of (await readdir(file)).sort()) await walk(join(file, name), `${to}/${name}`);
    } else if (info.isFile()) entries.push({ file, target: to, folder: false });
    else skipped.push(file);
  };
  const info = await stat(path);
  // The path the user typed may itself be a link: they chose it.
  if (info.isDirectory()) {
    entries.push({ file: path, target, folder: true });
    for (const name of (await readdir(path)).sort()) await walk(join(path, name), `${target}/${name}`);
  } else entries.push({ file: path, target, folder: false });
  return { entries, skipped };
}

/** Sends one local file, read piece by piece. */
export async function upload(drive: DriveVault, file: string, path: string, onProgress?: Progress): Promise<DriveEntry> {
  // Opening first gives a clear error on a file this user cannot read.
  await (await open(file, 'r')).close();
  return drive.write(path, await openAsBlob(file), onProgress ? { onProgress } : {});
}

export const baseName = (path: string): string => basename(resolve(path));
