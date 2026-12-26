import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import type { Mailora } from '@mailora/sdk';
import { readArgs } from '../args.js';
import { apiFor, needCredentials } from '../credentials.js';
import { line, note, printJson, readStdin, sizeText, UsageError, type Io } from '../io.js';

type Operation = (params?: Record<string, unknown>) => Promise<unknown>;

/** Encrypted for the server: `mailora pass` and `mailora drive` decrypt them. */
const ENCRYPTED = ['vaults', 'vaultFiles'];

/** Every operation of the SDK, by its name in the API reference (`messages.send`). */
export function operationsOf(api: Mailora): Map<string, Operation> {
  const found = new Map<string, Operation>();
  const visit = (target: object, prefix: string) => {
    for (let proto = Object.getPrototypeOf(target) as object | null; proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto) as object | null) {
      for (const [name, property] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
        if (name === 'constructor' || (prefix === '' && ENCRYPTED.includes(name))) continue;
        if (property.get) {
          const group = property.get.call(target) as unknown;
          if (group && typeof group === 'object') visit(group, `${prefix}${name}.`);
        } else if (typeof property.value === 'function' && prefix) {
          found.set(`${prefix}${name}`, (params) => (property.value as Operation).call(target, params));
        }
      }
    }
  };
  visit(api, '');
  return new Map([...found].sort(([a], [b]) => a.localeCompare(b)));
}

/** `name=text` and `name:=json`, as in HTTPie, on top of `--data`. */
export function parseParams(pairs: string[], data?: string): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  if (data !== undefined) {
    const parsed = parseJson(data, '--data');
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new UsageError('--data is a JSON object.');
    Object.assign(params, parsed);
  }
  for (const pair of pairs) {
    const match = /^([^=:]+)(:?=)([\s\S]*)$/.exec(pair);
    if (!match) throw new UsageError(`“${pair}” should read name=text or name:=json.`);
    const [, name, sign, value] = match as unknown as [string, string, string, string];
    params[name] = sign === ':=' ? parseJson(value, name) : value;
  }
  return params;
}

function parseJson(text: string, from: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new UsageError(`${from} is not valid JSON.`);
  }
}

export async function api(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { data: { type: 'string', short: 'd' }, output: { type: 'string', short: 'o' } });
  const [name, ...pairs] = positionals;
  if (!name) {
    const names = [...operationsOf(apiFor(io, { apiKey: 'none' })).keys()];
    if (values.json) return printJson(io, names);
    for (const operation of names) line(io, operation);
    return note(io, 'Parameters of each operation: https://mailora.me/developers/api');
  }
  const params = parseParams(pairs, values.data === '-' ? await readStdin(io) : values.data);
  const operation = operationsOf(apiFor(io, await needCredentials(io))).get(name);
  if (!operation) throw new UsageError(`Unknown operation “${name}”. “mailora api” lists them all.`);
  const result = await operation(params);
  if (result instanceof Blob) {
    const bytes = new Uint8Array(await result.arrayBuffer());
    if (values.output) {
      await writeFile(values.output, bytes, { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
        throw error.code === 'EEXIST' ? new UsageError(`${values.output} exists.`) : error;
      });
      return note(io, `${values.output}  ${sizeText(bytes.length)}`);
    }
    if (io.stdout.isTTY) throw new UsageError('This answer is a file: use --output <file>.');
    if (!io.stdout.write(bytes)) await once(io.stdout, 'drain');
    return;
  }
  if (values.output) throw new UsageError('--output is for operations that return a file.');
  if (result === undefined || result === '' || (typeof result === 'object' && result !== null && Object.keys(result).length === 0)) return note(io, 'Done.');
  printJson(io, result);
}
