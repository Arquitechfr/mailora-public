import type { VaultsChangesResponse } from '../index.js';
import {
  isVaultItemType,
  parseItemData,
  type CustomField,
  type ItemFieldsByType,
  type VaultItemData,
  type VaultItemType,
} from '../vault-core/vault-crypto/items.js';
import { VaultError } from './errors.js';
import { newId } from './ids.js';
import { isConflict, type VaultInfo, type VaultSession } from './session.js';

export type ItemRecord = VaultsChangesResponse['items'][number];

/** Decrypted item. `fields` depends on `type`. */
export interface VaultItem<T extends VaultItemType = VaultItemType> {
  id: string;
  type: T;
  name: string;
  notes: string;
  tags: string[];
  custom: CustomField[];
  fields: ItemFieldsByType[T];
  favorite: boolean;
  /** Drive: id of the folder, `null` at the root. */
  parentId: string | null;
  /** Date of the move to the trash, `null` otherwise. */
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemInput<T extends VaultItemType> {
  name?: string;
  notes?: string;
  tags?: string[];
  custom?: CustomField[];
  fields?: Partial<ItemFieldsByType[T]>;
}

/** Types created from a Pass vault. Passkeys come from the browser extension and the apps. */
export type PassItemType = Exclude<VaultItemType, 'file' | 'folder' | 'passkey'>;

export interface Entry {
  record: ItemRecord;
  data: VaultItemData;
}

const ATTEMPTS = 3;

/** One vault: its items are kept decrypted in memory, and only what changed is read again. */
export class Vault {
  protected readonly entries = new Map<string, Entry>();
  /** Items this version cannot read. They are never modified. */
  readonly unreadable = new Set<string>();
  private rev: number | undefined;

  constructor(protected readonly session: VaultSession, readonly id: string) {}

  protected get info(): VaultInfo {
    return this.session.assertOpen(this.id);
  }
  get app(): 'pass' | 'drive' {
    return this.info.app;
  }
  get name(): string {
    return this.info.name;
  }
  get description(): string {
    return this.info.description;
  }

  /** Reads what changed since the last call. Every reading method calls it. */
  async sync(): Promise<void> {
    this.session.assertOpen(this.id);
    let cursor: string | undefined;
    let next: number | undefined;
    const since = this.rev;
    do {
      const page: VaultsChangesResponse = await this.session.api.changes(
        cursor ? { vaultId: this.id, cursor } : { vaultId: this.id, since },
      );
      if (!cursor && page.reset) {
        this.entries.clear();
        this.unreadable.clear();
      }
      next ??= page.rev;
      for (const id of page.removed) {
        this.entries.delete(id);
        this.unreadable.delete(id);
      }
      if (!(await this.open(page.items))) return this.restart();
      cursor = page.hasMore && page.cursor ? page.cursor : undefined;
    } while (cursor);
    this.rev = next;
  }

  /** False when an item uses a newer vault key than ours. */
  private async open(records: ItemRecord[]): Promise<boolean> {
    if (records.some((record) => record.ikEpoch > this.session.keys.vaultKey(this.id).epoch)) return false;
    const sealed = records.map((record) => ({ ...record, type: record.type as VaultItemType }));
    const opened = await this.session.keys.openItems(this.id, sealed);
    opened.forEach((result, index) => {
      const record = records[index]!;
      if ('error' in result || !isVaultItemType(record.type)) {
        this.entries.delete(record.id);
        this.unreadable.add(record.id);
      } else {
        this.unreadable.delete(record.id);
        this.entries.set(record.id, { record, data: result.data });
      }
    });
    return true;
  }

  private async restart(): Promise<void> {
    this.rev = undefined;
    this.entries.clear();
    await this.session.load();
    this.session.assertOpen(this.id);
    if (this.restarts++ >= ATTEMPTS) throw new VaultError('vault_locked', 'The key of this vault is being renewed. Try again in a moment.');
    try {
      await this.sync();
    } finally {
      this.restarts = 0;
    }
  }
  private restarts = 0;

  /** After a conflict: the vault key, then the items, may both have changed. */
  protected async refresh(): Promise<void> {
    await this.session.load();
    await this.sync();
  }

  protected view<T extends VaultItemType = VaultItemType>({ record, data }: Entry): VaultItem<T> {
    const { id, favorite, parentId, deletedAt, createdAt, updatedAt } = record;
    const { v: _v, ...content } = structuredClone(data);
    return { id, type: record.type as T, ...(content as Omit<VaultItemData<T>, 'v'>), favorite, parentId, deletedAt, createdAt, updatedAt };
  }

  protected entry(id: string): Entry {
    const entry = this.entries.get(id);
    if (!entry) throw new VaultError('not_found', `No item ${id} in this vault.`);
    return entry;
  }

  /** Reads the vault only when the item is not in memory: each reading counts in the rate limit. */
  private async know(id: string): Promise<void> {
    if (!this.entries.has(id)) await this.sync();
    this.entry(id);
  }

  /** Decrypted items, without the trash unless asked. */
  async list<T extends VaultItemType = VaultItemType>(filter: { type?: T; trashed?: boolean } = {}): Promise<VaultItem<T>[]> {
    await this.sync();
    return [...this.entries.values()]
      .filter(({ record }) => (!filter.type || record.type === filter.type) && Boolean(record.deletedAt) === Boolean(filter.trashed))
      .map((entry) => this.view<T>(entry));
  }

  async get(id: string): Promise<VaultItem> {
    await this.sync();
    return this.view(this.entry(id));
  }

  /** Moves an item to the trash. Only the apps can empty it. */
  async trash(id: string): Promise<VaultItem> {
    await this.know(id);
    await this.session.api.items.trash({ vaultId: this.id, itemId: id });
    return this.get(id);
  }

  async restore(id: string): Promise<VaultItem> {
    await this.know(id);
    if (this.entry(id).record.deletedAt) await this.session.api.items.restore({ vaultId: this.id, itemId: id });
    return this.get(id);
  }

  async setFavorite(id: string, favorite: boolean): Promise<VaultItem> {
    return this.patch(id, async ({ record }) => ({ revision: record.revision, favorite }));
  }

  /** Writes on the latest state. Another writer never gets erased: the change is computed again on top of theirs. */
  protected async patch(id: string, change: (entry: Entry) => Promise<Omit<UpdateBody, 'vaultId' | 'itemId'>>): Promise<VaultItem> {
    await this.know(id);
    for (let attempt = 1; ; attempt += 1) {
      const body = await change(this.entry(id));
      try {
        await this.session.api.items.update({ vaultId: this.id, itemId: id, ...body });
        return await this.get(id);
      } catch (error) {
        if (!isConflict(error) || attempt === ATTEMPTS) throw error;
        await this.refresh();
      }
    }
  }

  protected async insert(type: VaultItemType, prepare: () => { data: VaultItemData; parentId?: string | null }): Promise<Entry> {
    await this.sync();
    const id = newId();
    for (let attempt = 1; ; attempt += 1) {
      const { data, parentId } = prepare();
      const sealed = await this.session.keys.sealNewItem(this.id, id, type, data, parentId === undefined ? {} : { parentId });
      try {
        const body = { vaultId: this.id, id, type, ...sealed, ...(parentId === undefined ? {} : { parentId }) };
        await this.session.api.items.create(body);
        await this.sync();
        return this.entry(id);
      } catch (error) {
        if (!isConflict(error) || attempt === ATTEMPTS) throw error;
        await this.refresh();
        // The first attempt was saved, only its answer got lost.
        if (this.entries.has(id)) return this.entry(id);
      }
    }
  }
}

type UpdateBody = Parameters<VaultSession['api']['items']['update']>[0];

/** Merges an input into item data. Changing a password dates it, as in the apps. */
export function mergeItem<T extends VaultItemType>(type: T, current: VaultItemData<T>, input: ItemInput<T>): VaultItemData<T> {
  const fields = { ...current.fields, ...input.fields };
  const merged = parseItemData(type, { ...current, ...definedOnly(input), fields });
  if (type === 'login') {
    const [before, after] = [current.fields, merged.fields] as ItemFieldsByType['login'][];
    if (after!.password !== before!.password) after!.passwordUpdatedAt = new Date().toISOString();
  }
  return merged;
}

const definedOnly = <T extends object>(value: T) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined));
