import { once } from 'node:events';
import { VaultError, type DriveEntry, type DriveVault, type VaultItem } from '@mailora/sdk/vaults';
import { expectArgs, readArgs } from '../args.js';
import { withVaults } from '../credentials.js';
import { baseName, download, localStat, localTree, upload } from '../files.js';
import { line, note, printable, printJson, sizeText, table, UsageError, type Io } from '../io.js';

const withDrive = (io: Io, vault: string | undefined, use: (drive: DriveVault) => Promise<void>) => withVaults(io, (vaults) => use(vaults.drive(vault)));

export async function existing(drive: DriveVault, path: string): Promise<DriveEntry> {
  const entry = await drive.stat(path);
  if (!entry) throw new VaultError('not_found', `Nothing at “${path}” in “${drive.name}”.`);
  return entry;
}

/** Drive entries of the trash, newest first. Content of a trashed folder is listed too. */
export async function driveTrash(drive: DriveVault): Promise<{ id: string; type: string; name: string; deletedAt: string }[]> {
  const items = (await drive.list({ trashed: true })).filter((item) => item.type === 'file' || item.type === 'folder');
  const nameOf = (item: VaultItem) => (item.type === 'file' ? (item as VaultItem<'file'>).fields.fileName || item.name : item.name);
  return items
    .map((item) => ({ id: item.id, type: item.type, name: nameOf(item), deletedAt: item.deletedAt! }))
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

async function ls(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { recursive: { type: 'boolean', short: 'r' }, trash: { type: 'boolean' } });
  if (positionals.length > 1) expectArgs(positionals, 'path');
  if (values.trash && positionals.length > 0) throw new UsageError('--trash lists the whole trash, without a path.');
  await withDrive(io, values.vault, async (drive) => {
    if (values.trash) {
      const rows = await driveTrash(drive);
      if (values.json) return printJson(io, rows);
      if (rows.length === 0) return note(io, 'The trash is empty.');
      return table(io, rows.map((row) => [row.id, row.deletedAt.slice(0, 10), row.type === 'folder' ? `${row.name}/` : row.name]));
    }
    const entries = await drive.entriesIn(positionals[0] ?? '/', { recursive: values.recursive ?? false });
    if (values.json) return printJson(io, entries);
    if (entries.length === 0) return note(io, 'This folder is empty.');
    table(io, entries.map((entry) => {
      const name = values.recursive ? entry.path : entry.name;
      return [entry.updatedAt.slice(0, 10), entry.type === 'folder' ? '-' : sizeText(entry.size), entry.type === 'folder' ? `${name}/` : name];
    }));
  });
}

async function cat(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [path] = expectArgs(positionals, 'path');
  await withDrive(io, values.vault, async (drive) => {
    for await (const chunk of drive.stream(path!)) if (!io.stdout.write(chunk)) await once(io.stdout, 'drain');
  });
}

async function get(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { force: { type: 'boolean', short: 'f' } });
  const [path, destination = '.'] = positionals.length === 2 ? positionals : expectArgs(positionals, 'path');
  await withDrive(io, values.vault, async (drive) => {
    const entry = await existing(drive, path!);
    const saved = await download(drive, entry, destination, values.force ?? false, ({ file, size }) => values.json || note(io, `${printable(file)}  ${sizeText(size)}`));
    if (values.json) printJson(io, saved);
  });
}

/** Shows how far a large file is, on a terminal only. */
function progress(io: Io, name: string) {
  if (!io.stderr.isTTY) return undefined;
  return (done: number, total: number) => {
    io.stderr.write(`\r\u001b[K${printable(name)}  ${total === 0 ? 100 : Math.floor((done / total) * 100)}%`);
    if (done >= total) io.stderr.write('\r\u001b[K');
  };
}

async function put(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  if (positionals.length === 0) throw new UsageError('Missing <file>.');
  const sources = positionals.length === 1 ? positionals : positionals.slice(0, -1);
  const destination = positionals.length === 1 ? '/' : positionals.at(-1)!;
  for (const source of sources) if (!(await localStat(source))) throw new UsageError(`${source} does not exist on this computer.`);
  await withDrive(io, values.vault, async (drive) => {
    const target = await drive.stat(destination);
    const intoFolder = sources.length > 1 || destination.endsWith('/') || target?.type === 'folder';
    const base = destination.replace(/\/+$/, '');
    const sent: DriveEntry[] = [];
    for (const source of sources) {
      const { entries, skipped } = await localTree(source, intoFolder ? `${base}/${baseName(source)}` : base);
      for (const file of skipped) note(io, `Skipped, not a regular file: ${file}`);
      for (const entry of entries) {
        if (entry.folder) await drive.mkdir(entry.target);
        else {
          const saved = await upload(drive, entry.file, entry.target, progress(io, entry.file));
          sent.push(saved);
          if (!values.json) note(io, `${printable(saved.path)}  ${sizeText(saved.size)}`);
        }
      }
    }
    if (values.json) printJson(io, sent);
  });
}

async function mkdir(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [path] = expectArgs(positionals, 'path');
  await withDrive(io, values.vault, async (drive) => {
    const folder = await drive.mkdir(path!);
    if (values.json) return printJson(io, folder);
    line(io, folder?.path ?? '/');
  });
}

async function mv(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [from, to] = expectArgs(positionals, 'from', 'to');
  await withDrive(io, values.vault, async (drive) => {
    const moved = await drive.move(from!, to!);
    if (values.json) return printJson(io, moved);
    line(io, moved.path);
  });
}

async function trash(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [path] = expectArgs(positionals, 'path');
  await withDrive(io, values.vault, async (drive) => {
    const entry = await existing(drive, path!);
    await drive.trash(entry.id);
    if (values.json) return printJson(io, entry);
    line(io, entry.id);
    note(io, `Moved to the trash: ${entry.path}. “mailora drive restore ${entry.id}” brings it back.`);
  });
}

async function restore(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [id] = expectArgs(positionals, 'id');
  await withDrive(io, values.vault, async (drive) => {
    await drive.restore(id!);
    const entry = await existing(drive, id!);
    if (values.json) return printJson(io, entry);
    line(io, entry.path);
  });
}

export const driveCommands = { ls, cat, get, put, mkdir, mv, trash, restore };
