import { MailoraError } from '@mailora/sdk';
import { CATALOG } from './catalog.js';
import { api } from './commands/api.js';
import { login, logout, password, status, vaults } from './commands/account.js';
import { calendarCommands } from './commands/calendar.js';
import { completion } from './commands/completion.js';
import { contactCommands } from './commands/contacts.js';
import { doctor } from './commands/doctor.js';
import { driveCommands } from './commands/drive.js';
import { listen } from './commands/listen.js';
import { mailCommands } from './commands/mail.js';
import { passCommands } from './commands/pass.js';
import { run } from './commands/run.js';
import { aliasCommands, autoReply, bookingCommands } from './commands/services.js';
import { taskCommands } from './commands/tasks.js';
import { update } from './commands/update.js';
import { webhookCommands } from './commands/webhooks.js';
import { explain } from './errors.js';
import { HELP, helpOf } from './help.js';
import { line, note, printable, UsageError, type Io } from './io.js';
import { updateInBackground } from './update/auto.js';
import { VERSION } from './version.js';

type Command = (io: Io, argv: string[]) => Promise<number | void>;

export const COMMANDS: Record<string, Command | Record<string, Command>> = {
  mail: mailCommands,
  calendar: calendarCommands,
  tasks: taskCommands,
  contacts: contactCommands,
  booking: bookingCommands,
  alias: aliasCommands,
  'auto-reply': autoReply,
  webhooks: webhookCommands,
  listen,
  doctor,
  update,
  completion,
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

/** Commands that check by themselves, or whose output another program reads. */
const NO_BACKGROUND_UPDATE = ['update', 'doctor', 'completion', 'mcp'];

/** Runs one command. 0: done, 1: failed, 2: wrong use. `run` answers with the code of its program. */
export async function main(io: Io, argv: string[]): Promise<number> {
  const [name] = argv;
  if (name === undefined && io.stdin.isTTY && io.stdout.isTTY) return (await import('./space/open.js')).openSpace(io);
  if (name === undefined || name === 'help' || asksHelp(argv)) {
    const entry = CATALOG.find((known) => known.name === (name === 'help' ? argv[1] : name));
    line(io, entry ? helpOf(entry) : HELP);
    return 0;
  }
  if (name === '--version' || name === '-v') {
    line(io, VERSION);
    return 0;
  }
  if (!NO_BACKGROUND_UPDATE.includes(name)) updateInBackground(io);
  try {
    const { command, rest } = pick(argv);
    return (await command(io, rest)) ?? 0;
  } catch (error) {
    const message = printable(explain(io, error));
    if (asksJson(argv)) note(io, JSON.stringify({ error: { message, ...describeCode(error) } }));
    else note(io, message);
    return error instanceof UsageError || (error instanceof MailoraError && error.code === 'missing_parameter') ? 2 : 1;
  }
}

function describeCode(error: unknown): { code?: string; status?: number } {
  if (!(error instanceof MailoraError)) return {};
  return { ...(error.code ? { code: error.code } : {}), ...(error.status ? { status: error.status } : {}) };
}
