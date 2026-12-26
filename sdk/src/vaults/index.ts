import { DriveVault } from './driveVault.js';
import { VaultError } from './errors.js';
import { PassVault } from './passVault.js';
import { VaultSession, type VaultInfo, type VaultsOptions } from './session.js';

export { DriveVault, type DriveEntry, type WriteOptions } from './driveVault.js';
export { VaultError, type VaultErrorCode } from './errors.js';
export { describeItem, emptyFields, isSecretField, MASK, maskItem, PASS_ITEM_TYPES } from './fields.js';
export { oneTimeCode, PassVault } from './passVault.js';
export { splitApiKey } from './secret.js';
export { Vault, type ItemInput, type PassItemType, type VaultItem } from './vault.js';
export type { FileContent, Progress } from './content.js';
export type { VaultInfo, VaultsOptions } from './session.js';
export type * from '../vault-core/vault-crypto/items.js';
export { createPassword, type PasswordOptions } from './password.js';

/**
 * Pass and Drive, decrypted on your machine. Mailora only ever receives
 * encrypted content and the first part of the API key.
 *
 * @example
 * const vaults = await openVaults({ apiKey: process.env.MAILORA_API_KEY! });
 * const login = await vaults.pass('Work').find('Staging server');
 * await vaults.drive().write('/Reports/today.csv', csv);
 */
export async function openVaults(options: VaultsOptions): Promise<Vaults> {
  const session = new VaultSession(options);
  await session.load();
  return new Vaults(session);
}

/** Vaults opened by one API key. */
export class Vaults {
  private readonly passVaults = new Map<string, PassVault>();
  private readonly driveVaults = new Map<string, DriveVault>();

  constructor(private readonly session: VaultSession) {}

  list(): VaultInfo[] {
    return this.session.opened;
  }

  /** Vaults waiting for their owner to open Pass once, after a key renewal. */
  get lockedIds(): string[] {
    return this.session.lockedIds;
  }

  /** A Pass vault by name or id. Without argument, the only one. */
  pass(nameOrId?: string): PassVault {
    const { id } = this.pick('pass', nameOrId);
    return cached(this.passVaults, id, () => new PassVault(this.session, id));
  }

  /** A Drive space by name or id. Without argument, the only one. */
  drive(nameOrId?: string): DriveVault {
    const { id } = this.pick('drive', nameOrId);
    return cached(this.driveVaults, id, () => new DriveVault(this.session, id));
  }

  private pick(app: 'pass' | 'drive', nameOrId?: string): VaultInfo {
    const all = this.session.opened.filter((vault) => vault.app === app);
    const wanted = nameOrId?.trim().toLowerCase();
    const found = wanted === undefined ? all : all.filter((vault) => vault.id === wanted || vault.name.toLowerCase() === wanted);
    if (found.length === 1) return found[0]!;
    if (found.length > 1) throw new VaultError('ambiguous', `Several ${app} vaults match: ${found.map((v) => `“${v.name}” (${v.id})`).join(', ')}.`);
    if (all.length === 0 && this.session.lockedIds.length > 0) {
      throw new VaultError('vault_locked', 'The key of this vault was renewed. Open Pass once, then try again.');
    }
    throw new VaultError('not_found', wanted === undefined ? `This API key opens no ${app} vault.` : `This API key opens no ${app} vault “${nameOrId}”.`);
  }

  /** Erases the keys from memory. */
  close(): void {
    this.passVaults.clear();
    this.driveVaults.clear();
    this.session.close();
  }
}

function cached<T>(map: Map<string, T>, id: string, create: () => T): T {
  const known = map.get(id);
  if (known) return known;
  const value = create();
  map.set(id, value);
  return value;
}
