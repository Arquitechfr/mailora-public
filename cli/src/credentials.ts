import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { Mailora } from '@mailora/sdk';
import type { OAuthTokens } from '@mailora/sdk/oauth';
import { openVaults, splitApiKey, type Vaults } from '@mailora/sdk/vaults';
import { note, UsageError, type Io } from './io.js';
import { accessToken } from './session.js';

/** What `mailora login` keeps. With both, the account serves the API and the key opens Pass and Drive. */
export interface Saved {
  apiKey?: string;
  oauth?: OAuthTokens;
  baseUrl?: string;
}
export interface Credentials extends Saved {
  source: 'environment' | 'file';
}

export function credentialsPath({ env }: Pick<Io, 'env'>): string {
  if (env.MAILORA_CONFIG_DIR) return join(env.MAILORA_CONFIG_DIR, 'credentials.json');
  if (process.platform === 'win32' && env.APPDATA) return join(env.APPDATA, 'Mailora', 'credentials.json');
  return join(env.XDG_CONFIG_HOME || join(env.HOME || homedir(), '.config'), 'mailora', 'credentials.json');
}

const isTokens = (value: unknown): value is OAuthTokens => {
  const { clientId, accessToken: access, refreshToken, expiresAt, scopes } = (value ?? {}) as Partial<Record<keyof OAuthTokens, unknown>>;
  return [clientId, access, refreshToken].every((text) => typeof text === 'string') && typeof expiresAt === 'number' && Array.isArray(scopes);
};

/** The saved file, null when there is none. */
export async function readSaved(io: Pick<Io, 'env'>): Promise<Saved | null> {
  const raw = await readFile(credentialsPath(io), 'utf8').catch(() => null);
  if (raw === null) return null;
  try {
    const { apiKey, oauth, baseUrl } = JSON.parse(raw) as Record<string, unknown>;
    const saved: Saved = {
      ...(typeof apiKey === 'string' ? { apiKey } : {}),
      ...(isTokens(oauth) ? { oauth } : {}),
      ...(typeof baseUrl === 'string' ? { baseUrl } : {}),
    };
    if (!saved.apiKey && !saved.oauth) throw new Error('nothing to sign in with');
    return saved;
  } catch {
    throw new UsageError(`${credentialsPath(io)} is damaged. Run “mailora login” again.`);
  }
}

/** Readable by this user only: it opens the account and the chosen vaults. */
export async function writeSaved(io: Pick<Io, 'env'>, { apiKey, oauth, baseUrl }: Saved): Promise<string> {
  const path = credentialsPath(io);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${process.pid}`;
  await writeFile(temporary, `${JSON.stringify({ apiKey, oauth, baseUrl }, null, 2)}\n`, { mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, path);
  return path;
}

export async function deleteSaved(io: Pick<Io, 'env'>): Promise<void> {
  await rm(credentialsPath(io), { force: true });
}

/** `MAILORA_API_KEY` first, then what `mailora login` saved. */
export async function findCredentials(io: Io): Promise<Credentials | null> {
  const baseUrl = io.env.MAILORA_API_URL || undefined;
  const fromEnv = io.env.MAILORA_API_KEY?.trim();
  if (fromEnv) return { apiKey: fromEnv, baseUrl, source: 'environment' };
  const saved = await readSaved(io);
  return saved && { ...saved, baseUrl: baseUrl ?? saved.baseUrl, source: 'file' };
}

export async function needCredentials(io: Io): Promise<Credentials> {
  const found = await findCredentials(io);
  if (!found) throw new UsageError('Not connected. Run “mailora login”, or set MAILORA_API_KEY.');
  return found;
}

/** True when these credentials hold the key of Pass or Drive vaults. */
export const opensVaults = ({ apiKey }: Saved): boolean => Boolean(apiKey && splitApiKey(apiKey).secret);

/** The SDK waits by itself when the rate limit is reached: without a word, the terminal would look frozen. */
function announcingWaits(io: Io): typeof fetch {
  return async (input, init) => {
    const response = await (io.fetch ?? fetch)(input, init);
    const seconds = Number(response.headers.get('retry-after'));
    if (response.status === 429 && seconds > 2 && seconds <= 60) note(io, `Too many requests this minute. Waiting ${seconds} s…`);
    return response;
  };
}

const clientOptions = (io: Io, { baseUrl }: Saved) => ({ ...(baseUrl ? { baseUrl } : {}), fetch: announcingWaits(io) });

export const apiFor = (io: Io, credentials: Saved): Mailora =>
  new Mailora({ ...clientOptions(io, credentials), apiKey: credentials.oauth ? () => accessToken(io, credentials) : (credentials.apiKey ?? '') });

/** Pass and Drive are decrypted here, with a key that Mailora never receives: signing in to the account cannot give it. */
export async function vaultsFor(io: Io, credentials: Saved): Promise<Vaults> {
  if (credentials.oauth && !opensVaults(credentials)) throw new UsageError('Pass and Drive are decrypted on this computer, with an API key that opens them. Create one in Settings → Developers, then run “mailora login --key”.');
  return openVaults({ ...clientOptions(io, credentials), apiKey: credentials.apiKey ?? '' });
}

/** Client of the account or key in use. */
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
