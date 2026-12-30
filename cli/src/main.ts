import { MailoraError } from '@mailora/sdk';
import { VaultError } from '@mailora/sdk/vaults';
import { api } from './commands/api.js';
import { login, logout, password, status, vaults } from './commands/account.js';
import { driveCommands } from './commands/drive.js';
import { passCommands } from './commands/pass.js';
import { run } from './commands/run.js';
import { HELP } from './help.js';
import { line, note, printable, UsageError, type Io } from './io.js';
import { VERSION } from './version.js';

type Command = (io: Io, argv: string[]) => Promise<number | void>;

const COMMANDS: Record<string, Command | Record<string, Command>> = {
  login,
  logout,
  status,
  vaults,
  password,
  pass: passCommands,
  drive: driveCommands,
  run,
  api,
  // Loaded on demand: the other commands start faster without it.
  mcp: async (io, argv) => (await import('./mcp/server.js')).mcp(io, argv),
};

function pick(argv: string[]): { command: Command; rest: string[] } {
  const [name, ...rest] = argv as [string, ...string[]];
  const found = Object.hasOwn(COMMANDS, name) ? COMMANDS[name]! : null;
  if (!found) throw new UsageError(`Unknown command “${name}”. “mailora --help” lists them all.`);
  if (typeof found === 'function') return { command: found, rest };
  const [action, ...others] = rest;
  const names = Object.keys(found).join(', ');
  if (!action) throw new UsageError(`mailora ${name} <${names}>`);
  if (!Object.hasOwn(found, action)) throw new UsageError(`Unknown command “${name} ${action}”. Commands: ${names}.`);
  return { command: found[action]!, rest: others };
}

/** What follows `--` belongs to the program that `mailora run` starts. */
const ownArgs = (argv: string[]) => {
  const end = argv.indexOf('--');
  return end < 0 ? argv : argv.slice(0, end);
};
const asksHelp = (argv: string[]) => ownArgs(argv).some((arg) => arg === '--help' || arg === '-h');
const asksJson = (argv: string[]) => ownArgs(argv).includes('--json');

/** Runs one command. 0: done, 1: failed, 2: wrong use. `run` answers with the code of its program. */
export async function main(io: Io, argv: string[]): Promise<number> {
  if (argv.length === 0 || argv[0] === 'help' || asksHelp(argv)) {
    line(io, HELP);
    return 0;
  }
  if (argv[0] === '--version' || argv[0] === '-v') {
    line(io, VERSION);
    return 0;
  }
  try {
    const { command, rest } = pick(argv);
    return (await command(io, rest)) ?? 0;
  } catch (error) {
    const message = printable(explain(io, error));
    if (asksJson(argv)) note(io, JSON.stringify({ error: { message, ...describeCode(error) } }));
    else note(io, message);
    return error instanceof UsageError ? 2 : 1;
  }
}

function describeCode(error: unknown): { code?: string; status?: number } {
  if (!(error instanceof MailoraError)) return {};
  return { ...(error.code ? { code: error.code } : {}), ...(error.status ? { status: error.status } : {}) };
}

/** Node.js ignores the proxy variables unless it is told to read them. */
function behindIgnoredProxy({ env }: Io): boolean {
  return Boolean(env.HTTPS_PROXY || env.https_proxy) && env.NODE_USE_ENV_PROXY !== '1';
}

function explain(io: Io, error: unknown): string {
  if (error instanceof MailoraError) {
    if (error.status === 401) return 'Mailora refused this API key: it was revoked, has expired or is incomplete.';
    if (error.status === 0) {
      const hint = behindIgnoredProxy(io) ? ' This computer uses a proxy: set NODE_USE_ENV_PROXY=1 (Node.js 24 or later).' : '';
      return `Cannot reach Mailora. Check your connection.${hint}`;
    }
    return `${error.message}${error.code ? ` (${error.code})` : ''}`;
  }
  if (error instanceof VaultError || error instanceof UsageError) return error.message;
  return error instanceof Error ? error.message : String(error);
}
