import { emptyItemData, hostOf, itemSubtitle, type VaultItemType } from '../vault-core/vault-crypto/items.js';
import type { PassItemType, VaultItem } from './vault.js';

/** Types of items a Pass vault can receive. */
export const PASS_ITEM_TYPES = ['login', 'note', 'card', 'identity', 'totp', 'ssh', 'wifi', 'custom'] as const satisfies readonly PassItemType[];

/** Fields to keep away from a screen, a log or an assistant. */
const SECRET_FIELDS: Partial<Record<VaultItemType, readonly string[]>> = {
  login: ['password', 'totp'],
  card: ['number', 'cvv', 'pin'],
  identity: ['documentNumber'],
  totp: ['secret'],
  passkey: ['privateKey', 'userHandle'],
  ssh: ['privateKey'],
  wifi: ['password'],
};

/** Fields of a type with their empty value, to know what `create` and `update` accept. */
export const emptyFields = (type: VaultItemType): Record<string, unknown> => ({ ...emptyItemData(type).fields });

export const isSecretField = (type: VaultItemType, field: string): boolean => SECRET_FIELDS[type]?.includes(field) ?? false;

/** Value shown in place of a secret that exists. An empty field stays empty. */
export const MASK = '[hidden]';
const mask = (value: string): string => (value ? MASK : '');

/** Copy of an item without its secrets: secret fields, hidden custom fields and notes, which often hold recovery codes. */
export function maskItem(item: VaultItem): VaultItem {
  const fields = Object.fromEntries(
    Object.entries(item.fields).map(([name, value]) => [name, isSecretField(item.type, name) && typeof value === 'string' ? mask(value) : value]),
  );
  return {
    ...item,
    notes: mask(item.notes),
    custom: item.custom.map((field) => (field.hidden ? { ...field, value: mask(field.value) } : field)),
    fields: fields as unknown as VaultItem['fields'],
  };
}

/** One line to recognise an item (username, site, last digits of a card). Never taken from its notes. */
export function describeItem(item: VaultItem): string {
  if (item.type === 'login') {
    const { username, urls } = (item as VaultItem<'login'>).fields;
    return [username, hostOf(urls[0] ?? '')].filter(Boolean).join(' · ');
  }
  return itemSubtitle(item.type, { v: 1, ...item, notes: '' });
}
