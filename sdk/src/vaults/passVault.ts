import { emptyItemData, hostOf, type VaultItemData } from '../vault-core/vault-crypto/items.js';
import { totpAt, totpFieldsFromItem, type TotpCode } from '../vault-core/vault-crypto/totp.js';
import { VaultError } from './errors.js';
import { describeItem } from './fields.js';
import { mergeItem, Vault, type ItemInput, type PassItemType, type VaultItem } from './vault.js';

/** A Pass vault: logins, notes, cards, identities, one-time codes, SSH keys, Wi-Fi networks. */
export class PassVault extends Vault {
  /** Items whose name, username, website or tag contains the text. Never searches passwords nor notes. */
  async search(text: string, filter: { trashed?: boolean } = {}): Promise<VaultItem[]> {
    const wanted = text.trim().toLowerCase();
    return (await this.list(filter)).filter((item) => {
      const urls = item.type === 'login' ? (item as VaultItem<'login'>).fields.urls : [];
      return [item.name, describeItem(item), ...urls, ...item.tags].some((value) => value.toLowerCase().includes(wanted));
    });
  }

  /** One item, by id or exact name. */
  async find(idOrName: string): Promise<VaultItem> {
    const items = await this.list();
    const byId = items.find((item) => item.id === idOrName);
    if (byId) return byId;
    const named = items.filter((item) => item.name.toLowerCase() === idOrName.trim().toLowerCase());
    if (named.length > 1) throw new VaultError('ambiguous', `Several items are named “${idOrName}”: use the id.`);
    if (!named[0]) throw new VaultError('not_found', `No item “${idOrName}” in this vault.`);
    return named[0];
  }

  /** Logins saved for a website (`example.com` also finds `login.example.com`). */
  async forSite(site: string): Promise<VaultItem<'login'>[]> {
    const host = hostOf(site);
    if (!host) return [];
    const matches = (url: string) => hostOf(url) === host || hostOf(url).endsWith(`.${host}`);
    return (await this.list({ type: 'login' })).filter((item) => item.fields.urls.some(matches));
  }

  async create<T extends PassItemType>(type: T, input: ItemInput<T> & { name: string }): Promise<VaultItem<T>> {
    if (!input.name.trim()) throw new VaultError('invalid_name', 'An item needs a name.');
    const data = mergeItem(type, emptyItemData(type), input);
    return this.view<T>(await this.insert(type, () => ({ data: data as unknown as VaultItemData })));
  }

  /** Changes the given fields only, and keeps the previous version in the history of the item. */
  async update<T extends PassItemType = PassItemType>(id: string, input: ItemInput<T>): Promise<VaultItem<T>> {
    const updated = await this.patch(id, async ({ record, data }) => ({
      revision: record.revision,
      ciphertext: await this.session.keys.sealItemUpdate(this.id, { ...record, type: record.type as T }, mergeItem(record.type as T, data as unknown as VaultItemData<T>, input) as unknown as VaultItemData),
    }));
    return updated as VaultItem<T>;
  }
}

/** Current one-time code of an item, `null` when it has none. */
export function oneTimeCode(item: VaultItem, at = Date.now()): TotpCode | null {
  const fields = totpFieldsFromItem({ id: item.id, type: item.type, deletedAt: item.deletedAt, data: item });
  return fields && totpAt(fields, at);
}
