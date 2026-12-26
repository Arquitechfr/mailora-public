import {
  emptyFields,
  oneTimeCode,
  VaultError,
  type ItemInput,
  type PassItemType,
  type PassVault,
  type VaultItem,
  type Vaults,
} from '@mailora/sdk/vaults';
import { UsageError } from './io.js';

export interface Located {
  vault: PassVault;
  item: VaultItem;
}

/** The named Pass vault, or every Pass vault of the key. */
export function passVaults(vaults: Vaults, name?: string): PassVault[] {
  if (name !== undefined) return [vaults.pass(name)];
  const all = vaults.list().filter((vault) => vault.app === 'pass').map((vault) => vaults.pass(vault.id));
  return all.length > 0 ? all : [vaults.pass()];
}

/** One item by id or exact name, in the named vault or in all of them. */
export async function findItem(vaults: Vaults, idOrName: string, vaultName?: string): Promise<Located> {
  const found: Located[] = [];
  const searched = passVaults(vaults, vaultName);
  for (const vault of searched) {
    try {
      found.push({ vault, item: await vault.find(idOrName) });
    } catch (error) {
      if (!(error instanceof VaultError && error.code === 'not_found')) throw error;
    }
  }
  if (found.length === 0) throw new VaultError('not_found', `No item “${idOrName}” in ${searched.length > 1 ? 'your Pass vaults' : `“${searched[0]!.name}”`}.`);
  if (found.length > 1) throw new VaultError('ambiguous', `“${idOrName}” exists in ${found.map(({ vault }) => `“${vault.name}”`).join(', ')}: name the vault.`);
  return found[0]!;
}

/** Value of a field by its name: a field of the type, `otp`, `name`, `notes`, or the label of a custom field. */
export function fieldValue(item: VaultItem, name: string): string {
  if (name === 'otp') {
    const code = oneTimeCode(item);
    if (!code) throw new VaultError('not_found', `“${item.name}” has no one-time code.`);
    return code.code;
  }
  if (name === 'name' || name === 'notes') return item[name];
  const fields = item.fields as unknown as Record<string, unknown>;
  if (Object.hasOwn(fields, name)) {
    const value = fields[name];
    return Array.isArray(value) ? value.join('\n') : String(value ?? '');
  }
  const custom = item.custom.filter((field) => field.label.toLowerCase() === name.toLowerCase());
  if (custom.length > 1) throw new VaultError('ambiguous', `“${item.name}” has several fields named “${name}”.`);
  if (custom[0]) return custom[0].value;
  const known = [...Object.keys(fields), ...item.custom.map((field) => field.label), 'name', 'notes'];
  throw new VaultError('not_found', `“${item.name}” has no field “${name}”. Fields: ${known.join(', ')}.`);
}

/** Turns `name=value` pairs into the fields of a type, and refuses an unknown name. */
export function typedFields(type: PassItemType, pairs: [string, string][]): ItemInput<PassItemType>['fields'] {
  const empty = emptyFields(type);
  const fields: Record<string, unknown> = {};
  for (const [name, value] of pairs) {
    if (!Object.hasOwn(empty, name) || name === 'passwordUpdatedAt') {
      const known = Object.keys(empty).filter((key) => key !== 'passwordUpdatedAt');
      throw new UsageError(`A ${type} has no field “${name}”. ${known.length > 0 ? `Fields: ${known.join(', ')}.` : 'Use a custom field.'}`);
    }
    if (Array.isArray(empty[name])) fields[name] = [...((fields[name] as string[] | undefined) ?? []), value];
    else if (typeof empty[name] === 'number') {
      const number = Number(value);
      if (!Number.isInteger(number)) throw new UsageError(`“${name}” is a whole number.`);
      fields[name] = number;
    } else fields[name] = value;
  }
  return fields as ItemInput<PassItemType>['fields'];
}

const PREFIX = 'mailora://';
export const isReference = (value: string | undefined): value is string => Boolean(value?.startsWith(PREFIX));

/** `mailora://Vault/Item/field`. A slash inside a name is written `%2F`. */
export async function resolveReference(vaults: Vaults, reference: string): Promise<string> {
  const parts = reference.slice(PREFIX.length).split('/');
  if (parts.length !== 3 || parts.some((part) => !part)) {
    throw new UsageError(`“${reference}” should read ${PREFIX}Vault/Item/field, with %2F for a slash inside a name.`);
  }
  let names: string[];
  try {
    names = parts.map((part) => decodeURIComponent(part));
  } catch {
    throw new UsageError(`“${reference}” has a wrong % sequence. Write %25 for a percent sign.`);
  }
  const [vault, item, field] = names as [string, string, string];
  return fieldValue((await findItem(vaults, item, vault)).item, field);
}
