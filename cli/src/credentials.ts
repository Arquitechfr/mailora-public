import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { Mailora } from '@mailora/sdk';
import { openVaults, type Vaults } from '@mailora/sdk/vaults';
import { UsageError, type Io } from './io.js';

export interface Credentials {
  apiKey: string;
  baseUrl?: string;
  source: 'environment' | 'file';
}

export function credentialsPath({ env }: Io): string {
  if (env.MAILORA_CONFIG_DIR) return join(env.MAILORA_CONFIG_DIR, 'credentials.json');
  if (process.platform === 'win32' && env.APPDATA) return join(env.APPDATA, 'Mailora', 'credentials.json');
  return join(env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config'), 'mailora', 'credentials.json');
}

/** `MAILORA_API_KEY` first, then the key saved by `mailora login`. */
export async function findCredentials(io: Io): Promise<Credentials | null> {
  const baseUrl = io.env.MAILORA_API_URL || undefined;
  const fromEnv = io.env.MAILORA_API_KEY?.trim();
  if (fromEnv) return { apiKey: fromEnv, baseUrl, source: 'environment' };
  const raw = await readFile(credentialsPath(io), 'utf8').catch(() => null);
  if (raw === null) return null;
  try {
    const saved = JSON.parse(raw) as { apiKey?: unknown; baseUrl?: unknown };
    if (typeof saved.apiKey !== 'string') throw new Error('no key');
    return { apiKey: saved.apiKey, baseUrl: baseUrl ?? (typeof saved.baseUrl === 'string' ? saved.baseUrl : undefined), source: 'file' };
  } catch {
    throw new UsageError(`${credentialsPath(io)} is damaged. Run “mailora login” again.`);
  }
}

export async function needCredentials(io: Io): Promise<Credentials> {
  const found = await findCredentials(io);
  if (!found) throw new UsageError('No API key. Run “mailora login”, or set MAILORA_API_KEY.');
  return found;
}

/** Readable by this user only: the key opens the vaults chosen when it was created. */
export async function saveCredentials(io: Io, { apiKey, baseUrl }: Pick<Credentials, 'apiKey' | 'baseUrl'>): Promise<string> {
  const path = credentialsPath(io);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${process.pid}`;
  await writeFile(temporary, `${JSON.stringify({ apiKey, ...(baseUrl ? { baseUrl } : {}) }, null, 2)}\n`, { mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, path);
  return path;
}

export async function deleteCredentials(io: Io): Promise<void> {
  await rm(credentialsPath(io), { force: true });
}

const clientOptions = (io: Io, { apiKey, baseUrl }: Pick<Credentials, 'apiKey' | 'baseUrl'>) => ({
  apiKey,
  ...(baseUrl ? { baseUrl } : {}),
  ...(io.fetch ? { fetch: io.fetch } : {}),
});

export const apiFor = (io: Io, credentials: Pick<Credentials, 'apiKey' | 'baseUrl'>): Mailora => new Mailora(clientOptions(io, credentials));
export const vaultsFor = (io: Io, credentials: Pick<Credentials, 'apiKey' | 'baseUrl'>): Promise<Vaults> => openVaults(clientOptions(io, credentials));

/** Opens the vaults for one command, and erases the keys from memory at the end. */
export async function withVaults<T>(io: Io, use: (vaults: Vaults) => Promise<T>): Promise<T> {
  const vaults = await vaultsFor(io, await needCredentials(io));
  try {
    return await use(vaults);
  } finally {
    vaults.close();
  }
}
