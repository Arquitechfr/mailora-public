// Generated from the Mailora apps, which use this same code. Do not edit.
import {
  canonicalDriveName,
  decryptItemData,
  encryptItemData,
  driveItemDisplayName,
  driveNameHash as computeDriveNameHash,
  encryptVaultMeta,
  decryptVaultMeta,
  itemGrantContext,
  newVaultKey,
  newNameIndexKey,
  openSealed,
  rewrapItemKey,
  sealToRecipient,
  signGrant,
  unwrapFileKey,
  vaultGrantContext,
  verifyGrant,
  verifyPublicIdentity,
  wipe,
  wrapFileKey,
  wrapNameIndexKey,
  wrapVaultKey,
  type IdentitySecrets,
  type PublicIdentity,
  type VaultCryptoPlatform,
  type VaultItemData,
  type VaultMeta,
} from '../vault-crypto/index.js';
import type { SealedItem, VaultKeyStore } from './keys.js';

export interface Recipient {
  shareId: string;
  recipientId: string;
  identity: PublicIdentity;
}

export interface GrantPayload {
  shareId: string;
  wrappedKey: string;
  epoch: number;
  signature: string;
  recipientFingerprint: string;
}

export interface ReceivedGrant {
  shareId: string;
  wrappedKey: string;
  epoch: number;
  signature: string;
  recipientFingerprint: string;
  grantedBy: string;
  granterIdentity: PublicIdentity | null;
}

export class VaultSharingError extends Error {
  constructor(public readonly code: 'recipientInvalid' | 'grantInvalid') {
    super(`vault-sharing: ${code}`);
  }
}

async function seal(
  platform: VaultCryptoPlatform,
  identity: IdentitySecrets,
  key: Uint8Array,
  context: string,
  recipient: Recipient,
  epoch: number,
): Promise<GrantPayload> {
  if (!verifyPublicIdentity(recipient.identity)) throw new VaultSharingError('recipientInvalid');
  const wrappedKey = await sealToRecipient(platform, recipient.identity.x25519PublicKey, key, context);
  return {
    shareId: recipient.shareId,
    wrappedKey,
    epoch,
    signature: signGrant(identity, context, wrappedKey, recipient.identity.fingerprint),
    recipientFingerprint: recipient.identity.fingerprint,
  };
}

export function sealVaultGrant(platform: VaultCryptoPlatform, store: VaultKeyStore, identity: IdentitySecrets, vaultId: string, recipient: Recipient) {
  const { key, epoch } = store.vaultKey(vaultId);
  return seal(platform, identity, key, vaultGrantContext(vaultId, epoch, recipient.recipientId), recipient, epoch);
}

export async function sealItemGrant(
  platform: VaultCryptoPlatform,
  store: VaultKeyStore,
  identity: IdentitySecrets,
  vaultId: string,
  item: Omit<SealedItem, 'ciphertext'>,
  recipient: Recipient,
) {
  const ik = await store.itemKey(vaultId, item);
  return seal(platform, identity, ik, itemGrantContext(item.id, recipient.recipientId), recipient, store.vaultKey(vaultId).epoch);
}

async function openGrant(platform: VaultCryptoPlatform, identity: IdentitySecrets, own: PublicIdentity, grant: ReceivedGrant, context: string) {
  const granter = grant.granterIdentity;
  const valid =
    granter !== null &&
    verifyPublicIdentity(granter) &&
    grant.recipientFingerprint === own.fingerprint &&
    verifyGrant(granter, context, grant.wrappedKey, own.fingerprint, grant.signature);
  if (!valid) throw new VaultSharingError('grantInvalid');
  return { key: await openSealed(platform, identity, grant.wrappedKey, context), granterFingerprint: granter.fingerprint };
}

export async function openSharedVault(
  platform: VaultCryptoPlatform,
  store: VaultKeyStore,
  identity: IdentitySecrets,
  own: PublicIdentity,
  userId: string,
  vault: { id: string; epoch: number; encryptedMeta: string; encryptedNameIndexKey?: string | null; grant: ReceivedGrant },
): Promise<{ meta: VaultMeta; granterFingerprint: string }> {
  const { key, granterFingerprint } = await openGrant(platform, identity, own, vault.grant, vaultGrantContext(vault.id, vault.epoch, userId));
  store.vaultKeys.set(vault.id, { key, epoch: vault.epoch });
  await store.syncNameIndex(vault.id, vault.encryptedNameIndexKey);
  return { meta: await decryptVaultMeta(platform, key, vault.id, vault.encryptedMeta), granterFingerprint };
}

export async function openSharedItem(
  platform: VaultCryptoPlatform,
  store: VaultKeyStore,
  identity: IdentitySecrets,
  own: PublicIdentity,
  userId: string,
  item: SealedItem & { vaultId: string; grant: ReceivedGrant },
) {
  const { key, granterFingerprint } = await openGrant(platform, identity, own, item.grant, itemGrantContext(item.id, userId));
  store.itemKeys.set(`${item.vaultId}:${item.id}:${item.grant.wrappedKey}`, key);
  return { data: await decryptItemData(platform, key, item.id, item.type, item.ciphertext), granterFingerprint };
}

export async function rotateVaultKey(
  platform: VaultCryptoPlatform,
  store: VaultKeyStore,
  identity: IdentitySecrets,
  userKey: Uint8Array,
  vaultId: string,
  meta: VaultMeta,
  items: (Omit<SealedItem, 'ciphertext'> & { data?: VaultItemData | null; parentId?: string | null; createdAt?: string; deletedAt?: string | null })[],
  recipients: Recipient[],
  options: { driveNameIndex?: boolean } = {},
) {
  const current = store.vaultKey(vaultId);
  const next = { key: newVaultKey(platform), epoch: current.epoch + 1 };
  const nextNameIndexKey = options.driveNameIndex ? newNameIndexKey(platform) : null;

  const winners = new Set<string>();
  if (nextNameIndexKey) {
    const seen = new Set<string>();
    const ordered = [...items].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id));
    for (const item of ordered) {
      if ((item.type !== 'file' && item.type !== 'folder') || item.deletedAt || !item.data || !Object.hasOwn(item, 'parentId')) continue;
      const name = canonicalDriveName(driveItemDisplayName(item.type, item.data));
      const key = `${item.parentId ?? ''}\0${name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      winners.add(item.id);
    }
  }

  const rewrapped: { id: string; wrappedItemKey: string; nameHash?: string | null }[] = [];
  for (const item of items) {
    const ik = await store.itemKey(vaultId, item);
    const row: { id: string; wrappedItemKey: string; nameHash?: string | null } = {
      id: item.id,
      wrappedItemKey: await rewrapItemKey(platform, ik, next.key, vaultId, next.epoch, item.id),
    };
    if (nextNameIndexKey) {
      row.nameHash =
        item.data && winners.has(item.id)
          ? computeDriveNameHash(nextNameIndexKey, item.parentId ?? null, driveItemDisplayName(item.type, item.data))
          : null;
    }
    rewrapped.push(row);
  }
  const grants: GrantPayload[] = [];
  for (const recipient of recipients) {
    grants.push(await seal(platform, identity, next.key, vaultGrantContext(vaultId, next.epoch, recipient.recipientId), recipient, next.epoch));
  }
  const payload = {
    epoch: current.epoch,
    wrappedVaultKey: await wrapVaultKey(platform, userKey, vaultId, next.epoch, next.key),
    encryptedMeta: await encryptVaultMeta(platform, next.key, vaultId, meta),
    ...(nextNameIndexKey
      ? { encryptedNameIndexKey: await wrapNameIndexKey(platform, next.key, vaultId, nextNameIndexKey) }
      : {}),
    items: rewrapped,
    grants,
  };
  return {
    payload,
    commit: () => {
      wipe(current.key);
      store.vaultKeys.set(vaultId, next);
      if (nextNameIndexKey) store.replaceNameIndexKey(vaultId, nextNameIndexKey);
    },
  };
}

export async function rekeyItemKey(
  platform: VaultCryptoPlatform,
  store: VaultKeyStore,
  identity: IdentitySecrets,
  vaultId: string,
  item: SealedItem & { revision: number },
  versions: { id: string; ciphertext: string }[],
  files: { id: string; wrappedFileKey: string }[],
  recipients: Recipient[],
) {
  const { key: vk, epoch } = store.vaultKey(vaultId);
  const oldKey = await store.itemKey(vaultId, item);
  const newKey = platform.randomBytes(32);
  try {
    const reencrypt = async (ciphertext: string) =>
      encryptItemData(platform, newKey, item.id, item.type, await decryptItemData(platform, oldKey, item.id, item.type, ciphertext));
    const payload = {
      revision: item.revision,
      wrappedItemKey: await rewrapItemKey(platform, newKey, vk, vaultId, epoch, item.id),
      ciphertext: await reencrypt(item.ciphertext),
      versions: await Promise.all(versions.map(async (v) => ({ id: v.id, ciphertext: await reencrypt(v.ciphertext) }))),
      files: await Promise.all(
        files.map(async (f) => {
          const fk = await unwrapFileKey(platform, oldKey, item.id, f.id, f.wrappedFileKey);
          try {
            return { id: f.id, wrappedFileKey: await wrapFileKey(platform, newKey, item.id, f.id, fk) };
          } finally {
            wipe(fk);
          }
        }),
      ),
      grants: [] as GrantPayload[],
    };
    for (const recipient of recipients) {
      payload.grants.push(await seal(platform, identity, newKey, itemGrantContext(item.id, recipient.recipientId), recipient, epoch));
    }
    return payload;
  } finally {
    wipe(newKey);
  }
}
