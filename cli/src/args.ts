import { parseArgs, type ParseArgsConfig } from 'node:util';
import { UsageError } from './io.js';

type Options = NonNullable<ParseArgsConfig['options']>;

const COMMON = { json: { type: 'boolean' }, vault: { type: 'string' }, help: { type: 'boolean', short: 'h' } } as const satisfies Options;

/** Options of a command, `--json`, `--vault` and `--help` included. */
export function readArgs<const T extends Options>(argv: string[], options: T) {
  try {
    return parseArgs({ args: argv, options: { ...COMMON, ...options } as typeof COMMON & T, allowPositionals: true, strict: true });
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
}

/** Exactly the expected positional arguments. */
export function expectArgs(values: string[], ...names: string[]): string[] {
  if (values.length < names.length) throw new UsageError(`Missing ${names.slice(values.length).map((name) => `<${name}>`).join(' ')}.`);
  if (values.length > names.length) throw new UsageError(`Unexpected argument “${values[names.length]}”. Quote a name with spaces.`);
  return values;
}

/** `name=value`, split at the first equals sign. */
export function splitPair(pair: string, option: string): [string, string] {
  const at = pair.indexOf('=');
  if (at < 1) throw new UsageError(`${option} expects name=value, not “${pair}”.`);
  return [pair.slice(0, at), pair.slice(at + 1)];
}

/** A whole number from 1 to `max`. */
export function readCount(text: string | undefined, option: string, fallback: number, max: number): number {
  if (text === undefined) return fallback;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1 || value > max) throw new UsageError(`${option} goes from 1 to ${max}.`);
  return value;
}
