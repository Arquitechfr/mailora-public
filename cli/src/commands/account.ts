import { createPassword, splitApiKey } from '@mailora/sdk/vaults';
import { expectArgs, readArgs } from '../args.js';
import { apiFor, credentialsPath, deleteCredentials, needCredentials, saveCredentials, vaultsFor, type Credentials } from '../credentials.js';
import { askSecret, line, note, printJson, table, UsageError, type Io } from '../io.js';

interface KeyState {
  vaults: { id: string; app: string; name: string }[];
  lockedIds: string[];
}

/** Asks the API if the key works, and opens its vaults when it has some. */
async function inspect(io: Io, credentials: Pick<Credentials, 'apiKey' | 'baseUrl'>): Promise<KeyState> {
  if (splitApiKey(credentials.apiKey).secret) {
    const vaults = await vaultsFor(io, credentials);
    const state = { vaults: vaults.list().map(({ id, app, name }) => ({ id, app, name })), lockedIds: vaults.lockedIds };
    vaults.close();
    return state;
  }
  await apiFor(io, credentials).credentials.get();
  return { vaults: [], lockedIds: [] };
}

function describe(io: Io, { vaults, lockedIds }: KeyState): void {
  if (vaults.length > 0) table(io, vaults.map(({ id, app, name }) => [app === 'pass' ? 'Pass' : 'Drive', name, id]));
  else if (lockedIds.length === 0) line(io, 'This key opens no Pass or Drive vault.');
  if (lockedIds.length > 0) note(io, `${lockedIds.length} vault(s) waiting for their new key: open Pass once on one of your devices.`);
}

export async function login(io: Io, argv: string[]): Promise<void> {
  const { positionals } = readArgs(argv, {});
  if (positionals.length > 0) throw new UsageError('Do not write the key on the command line, your shell would keep it. Run “mailora login” and paste it.');
  const apiKey = (await askSecret(io, 'API key (Mailora, Settings → Developers): ')).trim();
  if (!apiKey.startsWith('mlr_')) throw new UsageError('An API key starts with mlr_.');
  const baseUrl = io.env.MAILORA_API_URL || undefined;
  const state = await inspect(io, { apiKey, baseUrl });
  note(io, `Key saved in ${await saveCredentials(io, { apiKey, baseUrl })}, readable by you only.`);
  if (io.env.MAILORA_API_KEY) note(io, 'MAILORA_API_KEY is set and comes first.');
  describe(io, state);
}

export async function logout(io: Io, argv: string[]): Promise<void> {
  expectArgs(readArgs(argv, {}).positionals);
  await deleteCredentials(io);
  note(io, 'Key removed from this computer. To end its access, revoke it in Settings → Developers.');
}

export async function status(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const credentials = await needCredentials(io);
  const { name, scopes } = await apiFor(io, credentials).credentials.get();
  const state = await inspect(io, credentials);
  const { token } = splitApiKey(credentials.apiKey);
  const key = `${token.slice(0, 13)}…`;
  if (values.json) return printJson(io, { key, name, scopes, source: credentials.source, ...state });
  line(io, `Key ${key}, from ${credentials.source === 'environment' ? 'MAILORA_API_KEY' : credentialsPath(io)}`);
  line(io, `Permissions: ${scopes.join(', ')}`);
  describe(io, state);
}

export async function vaults(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const state = await inspect(io, await needCredentials(io));
  if (values.json) return printJson(io, state);
  describe(io, state);
}

export async function password(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { length: { type: 'string', short: 'l' }, 'no-symbols': { type: 'boolean' } });
  expectArgs(positionals);
  line(io, newPassword(values.length, values['no-symbols']));
}

export function newPassword(length = '24', noSymbols = false): string {
  const size = Number(length);
  if (!Number.isInteger(size) || size < 8 || size > 128) throw new UsageError('--length goes from 8 to 128.');
  return createPassword({ length: size, ...(noSymbols ? { symbols: false } : {}) });
}

