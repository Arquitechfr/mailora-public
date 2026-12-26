// Generated from the Mailora apps, which use this same code. Do not edit.
import {
  decryptComment,
  encryptComment,
  decryptItemData,
  decryptVaultMeta,
  encryptItemData,
  encryptNewItem,
  encryptVaultMeta,
  newVaultKey,
  newNameIndexKey,
  rewrapItemKey,
  createFileHeader,
  driveItemDisplayName,
  driveNameHash as computeDriveNameHash,
  decryptFileChunk,
  encodeFileHeader,
  encryptFileChunk,
  newFileKey,
  parseFileHeader,
  equalBytes,
  unwrapFileKey,
  wrapFileKey,
  type FileHeader,
  unwrapItemKey,
  unwrapNameIndexKey,
  unwrapVaultKey,
  wipe,
  wrapNameIndexKey,
  wrapVaultKey,
  type EncryptedItem,
  type VaultCryptoPlatform,
  type VaultItemData,
  type VaultItemType,
  type VaultMeta,
} from '../vault-crypto/index.js';

export interface SealedVault {
  id: string;
  epoch: number;
  wrappedVaultKey: string;
  encryptedMeta: string;

  encryptedNameIndexKey?: string | null;
}

export interface SealedItem {
  id: string;
  type: VaultItemType;
  wrappedItemKey: string;
  ikEpoch: number;
  ciphertext: string;
}

export type OpenedItem = { id: string; data: VaultItemData } | { id: string; error: true };

export class VaultKeyStore {
  readonly vaultKeys = new Map<string, { key: Uint8Array; epoch: number }>();
  readonly itemKeys = new Map<string, Uint8Array>();

  readonly nameIndexKeys = new Map<string, Uint8Array>();
  private pendingNameIndexKeys = new Map<string, { key: Uint8Array; encrypted: string }>();

  private fileKeys = new Map<string, { key: Uint8Array; header: FileHeader; refs: number }>();

  constructor(private readonly platform: VaultCryptoPlatform) {}

  vaultKey(vaultId: string): { key: Uint8Array; epoch: number } {
    const entry = this.vaultKeys.get(vaultId);
    if (!entry) throw new Error('vault-engine: unknown vault');
    return entry;
  }

  private adoptNameIndexKey(vaultId: string, key: Uint8Array): void {
    const previous = this.nameIndexKeys.get(vaultId);
    if (previous && previous !== key) wipe(previous);
    this.nameIndexKeys.set(vaultId, key);
  }

  private dropNameIndexKey(vaultId: string): void {
    const current = this.nameIndexKeys.get(vaultId);
    if (current) wipe(current);
    this.nameIndexKeys.delete(vaultId);
  }

  private dropPendingNameIndexKey(vaultId: string): void {
    const pending = this.pendingNameIndexKeys.get(vaultId);
    if (pending) wipe(pending.key);
    this.pendingNameIndexKeys.delete(vaultId);
  }

  hasNameIndex(vaultId: string): boolean {
    return this.nameIndexKeys.has(vaultId);
  }

  async openNameIndex(vaultId: string, encryptedNameIndexKey: string): Promise<void> {
    const { key } = this.vaultKey(vaultId);
    this.dropPendingNameIndexKey(vaultId);
    try {
      const opened = await unwrapNameIndexKey(this.platform, key, vaultId, encryptedNameIndexKey);
      this.adoptNameIndexKey(vaultId, opened);
    } catch (error) {
      this.dropNameIndexKey(vaultId);
      throw error;
    }
  }

  async syncNameIndex(vaultId: string, encryptedNameIndexKey?: string | null): Promise<void> {
    if (!encryptedNameIndexKey) {
      this.dropNameIndexKey(vaultId);
      this.dropPendingNameIndexKey(vaultId);
      return;
    }
    await this.openNameIndex(vaultId, encryptedNameIndexKey).catch(() => undefined);
  }

  async prepareNameIndex(vaultId: string): Promise<{ encryptedNameIndexKey: string | null }> {
    if (this.nameIndexKeys.has(vaultId)) return { encryptedNameIndexKey: null };
    const { key } = this.vaultKey(vaultId);
    let pending = this.pendingNameIndexKeys.get(vaultId);
    if (!pending) {
      const nameIndexKey = newNameIndexKey(this.platform);
      pending = {
        key: nameIndexKey,
        encrypted: await wrapNameIndexKey(this.platform, key, vaultId, nameIndexKey),
      };
      this.pendingNameIndexKeys.set(vaultId, pending);
    }
    return { encryptedNameIndexKey: pending.encrypted };
  }

  commitNameIndex(vaultId: string): void {
    const pending = this.pendingNameIndexKeys.get(vaultId);
    if (!pending) return;
    this.pendingNameIndexKeys.delete(vaultId);
    this.adoptNameIndexKey(vaultId, pending.key);
  }

  discardNameIndex(vaultId: string): void {
    this.dropPendingNameIndexKey(vaultId);
  }

  replaceNameIndexKey(vaultId: string, key: Uint8Array): void {
    this.dropPendingNameIndexKey(vaultId);
    this.adoptNameIndexKey(vaultId, key);
  }

  driveNameHash(vaultId: string, parentId: string | null, name: string, options: { pending?: boolean } = {}): string | undefined {
    const key = (options.pending ? this.pendingNameIndexKeys.get(vaultId)?.key : undefined) ?? this.nameIndexKeys.get(vaultId);
    return key ? computeDriveNameHash(key, parentId, name) : undefined;
  }

  driveNameHashes(vaultId: string, inputs: { parentId: string | null; name: string }[], options: { pending?: boolean } = {}): (string | undefined)[] {
    return inputs.map((input) => this.driveNameHash(vaultId, input.parentId, input.name, options));
  }

  async itemKey(vaultId: string, item: Pick<SealedItem, 'id' | 'wrappedItemKey' | 'ikEpoch'>) {
    const cacheKey = `${vaultId}:${item.id}:${item.wrappedItemKey}`;
    const cached = this.itemKeys.get(cacheKey);
    if (cached) return cached;
    const { key } = this.vaultKey(vaultId);
    const ik = await unwrapItemKey(this.platform, key, vaultId, item.ikEpoch, item.id, item.wrappedItemKey);
    this.itemKeys.set(cacheKey, ik);
    return ik;
  }

  async openVaults(userKey: Uint8Array, vaults: SealedVault[]) {
    const opened: ({ id: string; meta: VaultMeta } | { id: string; error: true })[] = [];
    for (const vault of vaults) {
      try {
        const key = await unwrapVaultKey(this.platform, userKey, vault.id, vault.epoch, vault.wrappedVaultKey);
        this.vaultKeys.set(vault.id, { key, epoch: vault.epoch });
        await this.syncNameIndex(vault.id, vault.encryptedNameIndexKey);
        opened.push({ id: vault.id, meta: await decryptVaultMeta(this.platform, key, vault.id, vault.encryptedMeta) });
      } catch {
        opened.push({ id: vault.id, error: true });
      }
    }
    return opened;
  }

  async createVault(userKey: Uint8Array, vaultId: string, meta: VaultMeta, options: { driveNameIndex?: boolean } = {}) {
    const key = newVaultKey(this.platform);
    this.vaultKeys.set(vaultId, { key, epoch: 1 });
    let encryptedNameIndexKey: string | undefined;
    if (options.driveNameIndex) {
      const nameIndexKey = newNameIndexKey(this.platform);
      encryptedNameIndexKey = await wrapNameIndexKey(this.platform, key, vaultId, nameIndexKey);
      this.adoptNameIndexKey(vaultId, nameIndexKey);
    }
    return {
      wrappedVaultKey: await wrapVaultKey(this.platform, userKey, vaultId, 1, key),
      encryptedMeta: await encryptVaultMeta(this.platform, key, vaultId, meta),
      ...(encryptedNameIndexKey ? { encryptedNameIndexKey } : {}),
    };
  }

  async encryptMeta(vaultId: string, meta: VaultMeta): Promise<string> {
    return encryptVaultMeta(this.platform, this.vaultKey(vaultId).key, vaultId, meta);
  }

  async openItems(vaultId: string, items: SealedItem[]): Promise<OpenedItem[]> {
    const out: OpenedItem[] = [];
    for (const item of items) {
      try {
        const ik = await this.itemKey(vaultId, item);
        out.push({ id: item.id, data: await decryptItemData(this.platform, ik, item.id, item.type, item.ciphertext) });
      } catch {
        out.push({ id: item.id, error: true });
      }
    }
    return out;
  }

  async sealNewItem(
    vaultId: string,
    itemId: string,
    type: VaultItemType,
    data: VaultItemData,
    options: { parentId?: string | null } = {},
  ): Promise<EncryptedItem> {
    const { key, epoch } = this.vaultKey(vaultId);
    const sealed = await encryptNewItem(this.platform, key, vaultId, epoch, itemId, type, data);
    if ((type === 'file' || type === 'folder') && Object.hasOwn(options, 'parentId')) {
      const nameHash = this.driveNameHash(vaultId, options.parentId ?? null, driveItemDisplayName(type, data));
      if (nameHash) return { ...sealed, nameHash };
    }
    return sealed;
  }

  async sealDriveItemUpdate(
    vaultId: string,
    item: Omit<SealedItem, 'ciphertext'>,
    data: VaultItemData,
    parentId: string | null,
  ): Promise<{ ciphertext: string; nameHash?: string }> {
    const ciphertext = await this.sealItemUpdate(vaultId, item, data);
    const nameHash = this.driveNameHash(vaultId, parentId, driveItemDisplayName(item.type, data));
    return nameHash ? { ciphertext, nameHash } : { ciphertext };
  }

  async sealComment(vaultId: string, item: Pick<SealedItem, 'id' | 'wrappedItemKey' | 'ikEpoch'>, commentId: string, text: string) {
    return encryptComment(this.platform, await this.itemKey(vaultId, item), item.id, commentId, text);
  }

  async openComments(vaultId: string, item: Pick<SealedItem, 'id' | 'wrappedItemKey' | 'ikEpoch'>, comments: { id: string; ciphertext: string }[]) {
    const ik = await this.itemKey(vaultId, item);
    const out: { id: string; text: string | null }[] = [];
    for (const comment of comments) {
      try {
        out.push({ id: comment.id, text: await decryptComment(this.platform, ik, item.id, comment.id, comment.ciphertext) });
      } catch {
        out.push({ id: comment.id, text: null });
      }
    }
    return out;
  }

  async sealItemUpdate(vaultId: string, item: Omit<SealedItem, 'ciphertext'>, data: VaultItemData): Promise<string> {
    return encryptItemData(this.platform, await this.itemKey(vaultId, item), item.id, item.type, data);
  }

  async openVersions(vaultId: string, item: Omit<SealedItem, 'ciphertext'>, ciphertexts: { id: string; ciphertext: string }[]) {
    return this.openItems(
      vaultId,
      ciphertexts.map((v) => ({ ...item, id: item.id, ciphertext: v.ciphertext })),
    ).then((opened) => opened.map((o, i) => ({ ...o, id: ciphertexts[i]!.id })));
  }

  async rewrapForMove(
    sourceVaultId: string,
    targetVaultId: string,
    items: (Omit<SealedItem, 'ciphertext'> & { data?: VaultItemData | null; targetParentId?: string | null })[],
  ) {
    const target = this.vaultKey(targetVaultId);
    const out: { id: string; wrappedItemKey: string; nameHash?: string }[] = [];
    for (const item of items) {
      const ik = await this.itemKey(sourceVaultId, item);
      const wrappedItemKey = await rewrapItemKey(this.platform, ik, target.key, targetVaultId, target.epoch, item.id);
      const nameHash =
        item.data && Object.hasOwn(item, 'targetParentId')
          ? this.driveNameHash(targetVaultId, item.targetParentId ?? null, driveItemDisplayName(item.type, item.data))
          : undefined;
      out.push({ id: item.id, wrappedItemKey, ...(nameHash ? { nameHash } : {}) });
    }
    return out;
  }

  async prepareFile(vaultId: string, item: Omit<SealedItem, 'ciphertext'>, fileId: string, chunkSize?: number) {
    const ik = await this.itemKey(vaultId, item);
    const key = newFileKey(this.platform);
    const header = createFileHeader(this.platform, fileId, chunkSize);
    this.fileKeys.set(fileId, { key, header, refs: 1 });
    return { header: encodeFileHeader(header), wrappedFileKey: await wrapFileKey(this.platform, ik, item.id, fileId, key) };
  }

  async openFile(vaultId: string, item: Omit<SealedItem, 'ciphertext'>, fileId: string, header: string, wrappedFileKey: string) {
    const ik = await this.itemKey(vaultId, item);
    const key = await unwrapFileKey(this.platform, ik, item.id, fileId, wrappedFileKey);
    let parsed: FileHeader;
    try {
      parsed = parseFileHeader(header, fileId);
    } catch (error) {
      wipe(key);
      throw error;
    }
    const existing = this.fileKeys.get(fileId);
    if (existing) {
      const sameFile = equalBytes(existing.key, key) && equalBytes(existing.header.bytes, parsed.bytes);
      wipe(key);
      if (!sameFile) throw new Error('vault-engine: conflicting file');
      existing.refs += 1;
      return;
    }
    this.fileKeys.set(fileId, { key, header: parsed, refs: 1 });
  }

  private fileKey(fileId: string) {
    const entry = this.fileKeys.get(fileId);
    if (!entry) throw new Error('vault-engine: unknown file');
    return entry;
  }

  encryptChunk(fileId: string, index: number, last: boolean, plaintext: Uint8Array) {
    const { key, header } = this.fileKey(fileId);
    return encryptFileChunk(this.platform, key, header, index, last, plaintext);
  }

  decryptChunk(fileId: string, index: number, last: boolean, ciphertext: Uint8Array) {
    const { key, header } = this.fileKey(fileId);
    return decryptFileChunk(this.platform, key, header, index, last, ciphertext);
  }

  releaseFile(fileId: string): void {
    const entry = this.fileKeys.get(fileId);
    if (!entry) return;
    entry.refs -= 1;
    if (entry.refs > 0) return;
    wipe(entry.key);
    this.fileKeys.delete(fileId);
  }

  forgetVault(vaultId: string): void {
    const entry = this.vaultKeys.get(vaultId);
    if (entry) wipe(entry.key);
    this.vaultKeys.delete(vaultId);
    this.dropNameIndexKey(vaultId);
    this.dropPendingNameIndexKey(vaultId);
  }

  clear(): void {
    for (const { key } of this.vaultKeys.values()) wipe(key);
    for (const key of this.itemKeys.values()) wipe(key);
    for (const key of this.nameIndexKeys.values()) wipe(key);
    for (const { key } of this.pendingNameIndexKeys.values()) wipe(key);
    for (const { key } of this.fileKeys.values()) wipe(key);
    this.vaultKeys.clear();
    this.itemKeys.clear();
    this.nameIndexKeys.clear();
    this.pendingNameIndexKeys.clear();
    this.fileKeys.clear();
  }
}
