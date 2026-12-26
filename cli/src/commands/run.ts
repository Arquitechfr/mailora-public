import { readFile } from 'node:fs/promises';
import { constants } from 'node:os';
import { parseEnv } from 'node:util';
import spawn from 'cross-spawn';
import { readArgs, splitPair } from '../args.js';
import { withVaults } from '../credentials.js';
import { UsageError, type Io } from '../io.js';
import { isReference, resolveReference } from '../items.js';

/** Environment of the program: ours, then the files, then `--env`, with every `mailora://` reference replaced. */
export async function programEnv(io: Io, files: string[], pairs: string[]): Promise<NodeJS.ProcessEnv> {
  const env: NodeJS.ProcessEnv = { ...io.env };
  for (const file of files) {
    const text = await readFile(file, 'utf8').catch((error: NodeJS.ErrnoException) => {
      throw new UsageError(`Cannot read ${file} (${error.code}).`);
    });
    Object.assign(env, parseEnv(text));
  }
  for (const pair of pairs) {
    const [name, value] = splitPair(pair, '--env');
    env[name] = value;
  }
  // The program gets the secrets it was given, never the key that opens the vaults.
  delete env.MAILORA_API_KEY;
  const references = Object.entries(env).filter((entry): entry is [string, string] => isReference(entry[1]));
  if (references.length > 0) {
    await withVaults(io, async (vaults) => {
      for (const [name, reference] of references) env[name] = await resolveReference(vaults, reference);
    });
  }
  return env;
}

/** Runs a program with secrets from Pass in its environment, and answers with its exit code. */
export async function run(io: Io, argv: string[]): Promise<number> {
  const at = argv.indexOf('--');
  const command = at < 0 ? [] : argv.slice(at + 1);
  const { values, positionals } = readArgs(at < 0 ? argv : argv.slice(0, at), {
    env: { type: 'string', short: 'e', multiple: true },
    'env-file': { type: 'string', multiple: true },
  });
  if (positionals.length > 0 || command.length === 0) throw new UsageError('Write the program after “--”: mailora run --env NAME=mailora://Vault/Item/field -- node app.js');
  const env = await programEnv(io, values['env-file'] ?? [], values.env ?? []);
  return start(command, env);
}

function start([program, ...args]: string[], env: NodeJS.ProcessEnv): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(program!, args, { env, stdio: 'inherit' });
    // Ctrl+C reaches the program by itself: we only wait for its end.
    const forward = (signal: NodeJS.Signals) => void child.kill(signal);
    const ignore = () => undefined;
    process.on('SIGTERM', forward);
    process.on('SIGHUP', forward);
    process.on('SIGINT', ignore);
    const stop = () => {
      process.off('SIGTERM', forward);
      process.off('SIGHUP', forward);
      process.off('SIGINT', ignore);
    };
    child.once('error', (error: NodeJS.ErrnoException) => {
      stop();
      reject(new UsageError(error.code === 'ENOENT' ? `Program not found: ${program}` : `Cannot start ${program} (${error.code}).`));
    });
    child.once('close', (code, signal) => {
      stop();
      resolve(code ?? 128 + (signal ? constants.signals[signal] : 1));
    });
  });
}
