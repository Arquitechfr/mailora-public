import { createPassword, splitApiKey } from '@mailora/sdk/vaults';
import { expectArgs, readArgs } from '../args.js';
import { apiFor, credentialsPath, needCredentials, opensVaults, readSaved, vaultsFor, type Saved } from '../credentials.js';
import { askSecret, line, note, printJson, table, UsageError, type Io } from '../io.js';
import { forget, saveKey } from '../signIn.js';

interface VaultState {
  vaults: { id: string; app: string; name: string }[];
  lockedIds: string[];
}

/** Opens the vaults of the key, when it has some. */
async function inspect(io: Io, credentials: Saved): Promise<VaultState> {
  if (!opensVaults(credentials)) return { vaults: [], lockedIds: [] };
  const vaults = await vaultsFor(io, credentials);
  const state = { vaults: vaults.list().map(({ id, app, name }) => ({ id, app, name })), lockedIds: vaults.lockedIds };
  vaults.close();
  return state;
}

function describe(io: Io, { vaults, lockedIds }: VaultState): void {
  if (vaults.length > 0) table(io, vaults.map(({ id, app, name }) => [app === 'pass' ? 'Pass' : 'Drive', name, id]));
  else if (lockedIds.length === 0) line(io, 'No Pass or Drive vault: they need an API key that opens them.');
  if (lockedIds.length > 0) note(io, `${lockedIds.length} vault(s) waiting for their new key: open Pass once on one of your devices.`);
}

/** In a terminal, the interactive space asks how to sign in. A key can still be piped, or typed with `--key`. */
export async function login(io: Io, argv: string[]): Promise<number | void> {
  const { values, positionals } = readArgs(argv, { key: { type: 'boolean' } });
  if (positionals.length > 0) throw new UsageError('Do not write the key on the command line, your shell would keep it. Run “mailora login” and paste it.');
  if (!values.key && io.stdin.isTTY && io.stdout.isTTY) {
    const { openSpace, spaceRuns } = await import('../space/open.js');
    if (spaceRuns(io)) return openSpace(io, { signIn: true });
  }
  const { path, besideAccount } = await saveKey(io, await askSecret(io, 'API key (Mailora, Settings → Developers): '));
  note(io, `Key saved in ${path}, readable by you only.${besideAccount ? ' Your account stays connected: this key only opens Pass and Drive.' : ''}`);
  if (io.env.MAILORA_API_KEY) note(io, 'MAILORA_API_KEY is set and comes first.');
  describe(io, await inspect(io, (await readSaved(io)) ?? {}));
}

export async function logout(io: Io, argv: string[]): Promise<void> {
  expectArgs(readArgs(argv, {}).positionals);
  const { accountEnded, hadKey } = await forget(io);
  if (accountEnded === null && !hadKey) return note(io, 'Nothing was saved on this computer.');
  if (accountEnded === true) note(io, 'Signed out: this computer no longer has access to your account.');
  if (accountEnded === false) note(io, 'Removed from this computer, but Mailora could not be reached: end this access in Settings → Developers.');
  if (hadKey) note(io, 'Key removed from this computer. To end its access, revoke it in Settings → Developers.');
}

export async function status(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const credentials = await needCredentials(io);
  const { kind, name, scopes } = await apiFor(io, credentials).credentials.get();
  const state = await inspect(io, credentials);
  const key = credentials.apiKey ? `${splitApiKey(credentials.apiKey).token.slice(0, 13)}…` : null;
  if (values.json) return printJson(io, { kind, key, name, scopes, source: credentials.source, ...state });
  const from = credentials.source === 'environment' ? 'MAILORA_API_KEY' : credentialsPath(io);
  if (credentials.oauth) line(io, `Signed in to your account, from ${from}`);
  if (key) line(io, `${credentials.oauth ? 'Pass and Drive: key' : 'Key'} ${key}, from ${from}`);
  line(io, `Permissions: ${scopes.join(', ')}`);
  describe(io, state);
}

export async function vaults(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const credentials = await needCredentials(io);
  if (!opensVaults(credentials)) await apiFor(io, credentials).credentials.get();
  const state = await inspect(io, credentials);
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
