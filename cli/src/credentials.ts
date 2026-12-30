import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { Mailora } from '@mailora/sdk';
import { openVaults, type Vaults } from '@mailora/sdk/vaults';
import { note, UsageError, type Io } from './io.js';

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

/** The SDK waits by itself when the rate limit is reached: without a word, the terminal would look frozen. */
function announcingWaits(io: Io): typeof fetch {
  return async (input, init) => {
    const response = await (io.fetch ?? fetch)(input, init);
    const seconds = Number(response.headers.get('retry-after'));
    if (response.status === 429 && seconds > 2 && seconds <= 60) note(io, `Too many requests this minute. Waiting ${seconds} s…`);
    return response;
  };
}

const clientOptions = (io: Io, { apiKey, baseUrl }: Pick<Credentials, 'apiKey' | 'baseUrl'>) => ({
  apiKey,
  ...(baseUrl ? { baseUrl } : {}),
  fetch: announcingWaits(io),
});

export const apiFor = (io: Io, credentials: Pick<Credentials, 'apiKey' | 'baseUrl'>): Mailora => new Mailora(clientOptions(io, credentials));
export const vaultsFor = (io: Io, credentials: Pick<Credentials, 'apiKey' | 'baseUrl'>): Promise<Vaults> => openVaults(clientOptions(io, credentials));

/** Client of the key in use. */
export const connect = async (io: Io): Promise<Mailora> => apiFor(io, await needCredentials(io));

/** Opens the vaults for one command, and erases the keys from memory at the end. */
export async function withVaults<T>(io: Io, use: (vaults: Vaults) => Promise<T>): Promise<T> {
  const vaults = await vaultsFor(io, await needCredentials(io));
  try {
    return await use(vaults);
  } finally {
    vaults.close();
  }
}
