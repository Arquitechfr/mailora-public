import { isValidName, nameKey, uniqueName } from '../vault-core/drive-names.js';
import { emptyItemData, type FileFields, type VaultItemData } from '../vault-core/vault-crypto/items.js';
import { driveItemDisplayName } from '../vault-core/vault-crypto/nameIndex.js';
import { resolveFileMime } from '../vault-core/vault-files.js';
import { readFile, sendFile, sha256Of, toBlob, type FileContent, type Progress } from './content.js';
import { VaultError } from './errors.js';
import { newId } from './ids.js';
import { Vault, type Entry, type VaultItem } from './vault.js';

export interface DriveEntry {
  id: string;
  type: 'file' | 'folder';
  name: string;
  /** From the root, for example `/Invoices/2026.pdf`. */
  path: string;
  /** Bytes, 0 for a folder. */
  size: number;
  mimeType: string;
  updatedAt: string;
}

export interface WriteOptions {
  /** Default: the type of the `Blob`, then the extension of the name. */
  mimeType?: string;
  onProgress?: Progress;
}

const isDriveEntry = ({ record }: Entry) => record.type === 'file' || record.type === 'folder';
const nameOf = ({ record, data }: Entry) => driveItemDisplayName(record.type as 'file' | 'folder', data);
const segmentsOf = (path: string) => path.split('/').map((part) => part.trim()).filter(Boolean);

/** A Drive space. Files and folders are named by path (`/Invoices/2026.pdf`) or by id. */
export class DriveVault extends Vault {
  private children(parentId: string | null): Entry[] {
    return [...this.entries.values()].filter((e) => isDriveEntry(e) && !e.record.deletedAt && e.record.parentId === parentId);
  }

  private childNamed(parentId: string | null, name: string): Entry | undefined {
    const found = this.children(parentId).filter((entry) => nameKey(nameOf(entry)) === nameKey(name));
    if (found.length > 1) throw new VaultError('ambiguous', `Several entries are named “${name}” in this folder: use the id.`);
    return found[0];
  }

  private pathOf(entry: Entry): string {
    const names: string[] = [];
    const seen = new Set<string>();
    for (let current: Entry | undefined = entry; current && !seen.has(current.record.id); ) {
      seen.add(current.record.id);
      names.unshift(nameOf(current));
      current = current.record.parentId ? this.entries.get(current.record.parentId) : undefined;
    }
    return `/${names.join('/')}`;
  }

  /** Entry at a path or id; `null` is the root. Call `sync` first. */
  private lookup(pathOrId: string): Entry | null | undefined {
    const byId = this.entries.get(pathOrId);
    if (byId && isDriveEntry(byId)) return byId;
    let current: Entry | null = null;
    for (const name of segmentsOf(pathOrId)) {
      if (current && current.record.type !== 'folder') return undefined;
      const next = this.childNamed(current?.record.id ?? null, name);
      if (!next) return undefined;
      current = next;
    }
    return current;
  }

  private resolve(pathOrId: string): Entry {
    const entry = this.lookup(pathOrId);
    if (!entry) throw new VaultError('not_found', `Nothing at “${pathOrId}” in this Drive space.`);
    return entry;
  }

  private describe(entry: Entry): DriveEntry {
    const { id, type, updatedAt } = entry.record;
    const fields = type === 'file' ? (entry.data.fields as FileFields) : null;
    return { id, type: type as DriveEntry['type'], name: nameOf(entry), path: this.pathOf(entry), size: fields?.size ?? 0, mimeType: fields?.mimeType ?? '', updatedAt };
  }

  /** Content of a folder, folders first. `recursive` walks through every subfolder. */
  async entriesIn(folder = '/', { recursive = false } = {}): Promise<DriveEntry[]> {
    await this.sync();
    const start = this.lookup(folder);
    if (start === undefined) throw new VaultError('not_found', `No folder at “${folder}” in this Drive space.`);
    if (start?.record.type === 'file') return [this.describe(start)];
    const walk = (parentId: string | null): DriveEntry[] =>
      this.children(parentId)
        .map((entry) => this.describe(entry))
        .sort((a, b) => Number(b.type === 'folder') - Number(a.type === 'folder') || a.name.localeCompare(b.name))
        .flatMap((entry) => (recursive && entry.type === 'folder' ? [entry, ...walk(entry.id)] : [entry]));
    return walk(start?.record.id ?? null);
  }

  /** Entry at a path or id, `null` when there is none. */
  async stat(pathOrId: string): Promise<DriveEntry | null> {
    await this.sync();
    const entry = this.lookup(pathOrId);
    return entry ? this.describe(entry) : null;
  }

  /** Content of a file, chunk by chunk. */
  async *stream(pathOrId: string): AsyncGenerator<Uint8Array> {
    await this.sync();
    const { record, data } = this.resolve(pathOrId);
    if (record.type !== 'file') throw new VaultError('not_found', `“${pathOrId}” is a folder.`);
    const fileId = record.liveFileId ?? (data.fields as FileFields).fileId;
    if (!fileId) throw new VaultError('content_unavailable', 'This file has no content yet.');
    yield* readFile(this.session, this.id, record, fileId);
  }

  async read(pathOrId: string): Promise<Uint8Array> {
    const chunks: Uint8Array[] = [];
    for await (const chunk of this.stream(pathOrId)) chunks.push(chunk);
    const out = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  }

  async readText(pathOrId: string): Promise<string> {
    return new TextDecoder().decode(await this.read(pathOrId));
  }

  /** Creates a folder and the missing ones above it. Does nothing when it exists. */
  async mkdir(path: string): Promise<DriveEntry | null> {
    await this.sync();
    let parent = null as Entry | null;
    for (const name of segmentsOf(path)) {
      const parentId = parent?.record.id ?? null;
      const existing = this.childNamed(parentId, name);
      if (existing && existing.record.type !== 'folder') throw new VaultError('invalid_name', `“${this.pathOf(existing)}” is a file.`);
      parent = existing ?? (await this.insert('folder', () => ({ data: emptyItemData('folder', checkedName(name)), parentId })));
    }
    return parent && this.describe(parent);
  }

  /**
   * Encrypts and saves a file, creating the missing folders. Writing on an
   * existing file adds a version: the apps can go back to the previous one.
   */
  async write(path: string, content: FileContent, options: WriteOptions = {}): Promise<DriveEntry> {
    const parts = segmentsOf(path);
    const name = checkedName(parts.pop() ?? '');
    const folder = await this.mkdir(parts.join('/'));
    const parentId = folder?.id ?? null;
    const blob = toBlob(content);
    const fileId = newId();
    const fields: FileFields = {
      fileName: name,
      mimeType: resolveFileMime(options.mimeType ?? blob.type, name),
      size: blob.size,
      fileId,
      sha256: await sha256Of(blob),
    };
    const existing = this.childNamed(parentId, name);
    if (existing?.record.type === 'folder') throw new VaultError('invalid_name', `“${this.pathOf(existing)}” is a folder.`);
    if (existing) return this.addVersion(existing, blob, fields, options);

    const created = await this.insert('file', () => {
      if (this.childNamed(parentId, name)) throw new VaultError('invalid_name', `“${name}” was just created in this folder by another device.`);
      return { data: { ...emptyItemData('file', name), fields }, parentId };
    });
    try {
      await sendFile(this.session, this.id, created.record, fileId, blob, options.onProgress);
    } catch (error) {
      // An entry without content would look like a lost file.
      await this.session.api.items.trash({ vaultId: this.id, itemId: created.record.id }).catch(() => undefined);
      throw error;
    }
    await this.sync();
    return this.describe(this.entry(created.record.id));
  }

  private async addVersion(existing: Entry, blob: Blob, fields: FileFields, { onProgress }: WriteOptions): Promise<DriveEntry> {
    const { id } = existing.record;
    await sendFile(this.session, this.id, existing.record, fields.fileId, blob, onProgress);
    await this.patch(id, async (entry) => {
      const fileName = nameOf(entry);
      return { ...(await this.sealed(entry, { ...entry.data, fields: { ...fields, fileName } }, entry.record.parentId)), liveFileId: fields.fileId };
    });
    return this.describe(this.entry(id));
  }

  private async sealed({ record }: Entry, data: VaultItemData, parentId: string | null) {
    const sealed = await this.session.keys.sealDriveItemUpdate(this.id, { ...record, type: record.type as 'file' | 'folder' }, data, parentId);
    return { revision: record.revision, ...sealed };
  }

  /** Moves or renames. A destination that is a folder receives the entry under its current name. */
  async move(from: string, to: string): Promise<DriveEntry> {
    await this.sync();
    const source = this.resolve(from);
    const target = this.lookup(to);
    let parentId: string | null;
    let name = nameOf(source);
    if (target === null || (target?.record.type === 'folder' && target !== source)) parentId = target?.record.id ?? null;
    else {
      const parts = segmentsOf(to);
      name = checkedName(parts.pop() ?? '');
      parentId = (await this.mkdir(parts.join('/')))?.id ?? null;
    }
    const taken = this.childNamed(parentId, name);
    if (taken && taken.record.id !== source.record.id) throw new VaultError('invalid_name', `“${this.pathOf(taken)}” already exists.`);
    await this.patch(source.record.id, async (entry) => {
      const renamed = { ...entry.data, name };
      if (entry.record.type === 'file') renamed.fields = { ...(entry.data.fields as FileFields), fileName: name };
      return { ...(await this.sealed(entry, renamed, parentId)), parentId };
    });
    return this.describe(this.entry(source.record.id));
  }

  /** Moves a file, or a folder and its content, to the trash. */
  override async trash(pathOrId: string): Promise<VaultItem> {
    await this.sync();
    return super.trash(this.resolve(pathOrId).record.id);
  }

  /** Takes an entry out of the trash, under a free name when its own was taken meanwhile. */
  override async restore(id: string): Promise<VaultItem> {
    await this.sync();
    const entry = this.entry(id);
    const { record, data } = entry;
    if (!record.deletedAt) return this.get(id);
    const folder = record.parentId ? this.entries.get(record.parentId) : undefined;
    const parentId = folder && !folder.record.deletedAt ? record.parentId : null;
    const isFolder = record.type === 'folder';
    const name = uniqueName(nameOf(entry), this.children(parentId).map(nameOf), isFolder);
    const renamed = isFolder ? { ...data, name } : { ...data, name, fields: { ...(data.fields as FileFields), fileName: name } };
    await this.session.api.items.restore({ vaultId: this.id, itemId: id, parentId, ...(await this.sealed(entry, renamed, parentId)) });
    return this.get(id);
  }
}

function checkedName(name: string): string {
  if (!isValidName(name)) throw new VaultError('invalid_name', `“${name}” is not a valid name.`);
  return name;
}
