import { MailoraError } from '../errors.js';
import { Mailora, type MailoraOptions, type VaultsListResponse } from '../index.js';
import { isApiAccessOwner, openApiAccessSecret, publicIdentityOf } from '../vault-core/vault-crypto/index.js';
import { webPlatform } from '../vault-core/vault-crypto/web-platform.js';
import { VaultKeyStore } from '../vault-core/vault-engine/keys.js';
import { openSharedVault } from '../vault-core/vault-engine/sharing.js';
import { VaultError } from './errors.js';
import { splitApiKey } from './secret.js';

export type VaultRecord = VaultsListResponse['data'][number];

export interface VaultInfo {
  id: string;
  app: 'pass' | 'drive';
  name: string;
  description: string;
}

export interface VaultsOptions extends Omit<MailoraOptions, 'apiKey'> {
  /** Full API key, secret part included (`mlr_live_….<secret>`). */
  apiKey: string;
}

/** Keys and API client shared by the vaults of one API key. Nothing here is ever written or sent. */
export class VaultSession {
  readonly api: Mailora['vaults'];
  readonly files: Mailora['vaultFiles'];
  readonly keys = new VaultKeyStore(webPlatform);
  private readonly secrets: ReturnType<typeof openApiAccessSecret>;
  private readonly records = new Map<string, VaultRecord>();
  private readonly infos = new Map<string, VaultInfo>();

  constructor({ apiKey, ...options }: VaultsOptions) {
    const { token, secret } = splitApiKey(apiKey ?? '');
    if (!secret) throw new VaultError('secret_missing', 'This API key does not open Pass or Drive. Create one with vaults in Settings → Developers, and keep the part after the dot.');
    try {
      this.secrets = openApiAccessSecret(secret);
    } catch {
      throw new VaultError('secret_invalid', 'The part of the API key after the dot is incomplete.');
    }
    const mailora = new Mailora({ maxRetries: 4, ...options, apiKey: token });
    this.api = mailora.vaults;
    this.files = mailora.vaultFiles;
  }

  /** Reads the vaults again and opens those whose key changed. */
  async load(): Promise<VaultInfo[]> {
    const { accessId, ownerIdentity, data } = await this.api.list();
    if (!accessId || !ownerIdentity) return [];
    if (!isApiAccessOwner(this.secrets, ownerIdentity)) {
      throw new VaultError('owner_mismatch', 'These vaults do not belong to the owner of this API key. Nothing was opened.');
    }
    const own = publicIdentityOf(this.secrets.identity);
    for (const id of this.records.keys()) if (!data.some((vault) => vault.id === id)) this.forget(id);
    for (const vault of data) {
      const known = this.records.get(vault.id);
      this.records.set(vault.id, vault);
      const unchanged = known?.epoch === vault.epoch && known.encryptedMeta === vault.encryptedMeta && known.encryptedNameIndexKey === vault.encryptedNameIndexKey;
      if (this.infos.has(vault.id) && unchanged) continue;
      this.infos.delete(vault.id);
      if (!vault.grant) continue;
      const grant = { ...vault.grant, shareId: accessId, grantedBy: accessId, granterIdentity: ownerIdentity };
      // A key that the owner did not sign is never used: the vault stays closed.
      const opened = await openSharedVault(webPlatform, this.keys, this.secrets.identity, own, accessId, { ...vault, grant }).catch(() => null);
      if (!opened) continue;
      const { meta } = opened;
      this.infos.set(vault.id, { id: vault.id, app: vault.app, name: meta.name, description: meta.description ?? '' });
    }
    return [...this.infos.values()];
  }

  get opened(): VaultInfo[] {
    return [...this.infos.values()];
  }

  /** Vaults waiting for the owner to open Pass once, after a key renewal. */
  get lockedIds(): string[] {
    return [...this.records.keys()].filter((id) => !this.infos.has(id));
  }

  assertOpen(vaultId: string): VaultInfo {
    const info = this.infos.get(vaultId);
    if (info) return info;
    if (this.records.has(vaultId)) {
      throw new VaultError('vault_locked', 'The key of this vault was renewed. Open Pass once, then try again.');
    }
    throw new VaultError('not_found', 'This API key does not open this vault.');
  }

  private forget(id: string): void {
    this.records.delete(id);
    this.infos.delete(id);
    this.keys.forgetVault(id);
  }

  close(): void {
    this.records.clear();
    this.infos.clear();
    this.keys.clear();
  }
}

export const isConflict = (error: unknown): boolean => error instanceof MailoraError && error.status === 409;
