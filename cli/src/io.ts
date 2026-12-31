import { createInterface } from 'node:readline/promises';

/** Everything a command touches outside its own code, so that tests can replace it. */
export interface Io {
  env: NodeJS.ProcessEnv;
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WritableStream & { isTTY?: boolean };
  stderr: NodeJS.WritableStream & { isTTY?: boolean };
  fetch?: typeof fetch;
  /** Opens a web page. Default: the browser of this computer. */
  openPage?: (url: string) => void;
  /** Keys that may sign an update. Default: those of Mailora. No variable changes them. */
  signingKeys?: readonly string[];
  /** Ends a command that runs until it is stopped. */
  signal?: AbortSignal;
}

/** Wrong use of a command: the message, then a hint, exit code 2. */
export class UsageError extends Error {
  override readonly name = 'UsageError';
}

export const line = (io: Io, text = ''): void => void io.stdout.write(`${text}\n`);
export const note = (io: Io, text: string): void => void io.stderr.write(`${text}\n`);
export const printJson = (io: Io, value: unknown): void => line(io, JSON.stringify(value, null, 2));

/** Control characters of a name could move the cursor or recolour a terminal. */
// eslint-disable-next-line no-control-regex
export const printable = (text: string): string => text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');

/** Text of an e-mail or a note: line breaks stay, nothing else can act on the terminal. */
// eslint-disable-next-line no-control-regex
export const printableText = (text: string): string => text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, ' ');

/** Aligned columns. The last one is never padded. */
export function table(io: Io, rows: string[][]): void {
  const clean = rows.map((row) => row.map(printable));
  const widths = (clean[0] ?? []).map((_, column) => Math.max(...clean.map((row) => (row[column] ?? '').length)));
  for (const row of clean) line(io, row.map((cell, column) => (column === row.length - 1 ? cell : cell.padEnd(widths[column]!))).join('  ').trimEnd());
}

export function sizeText(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${unit === 0 ? value : value.toFixed(1)} ${units[unit]}`;
}

/** Text given as `-` comes from the standard input: long, or kept out of the shell history. */
export const textOrStdin = async (io: Io, value: string): Promise<string> => (value === '-' ? readStdin(io) : value);

/** Something that cannot be brought back: asked for on a terminal, `--yes` in a script. */
export async function confirm(io: Io, question: string, yes: boolean | undefined): Promise<void> {
  if (yes) return;
  if (!io.stdin.isTTY || !io.stderr.isTTY) throw new UsageError(`${question} Add --yes to confirm.`);
  const reader = createInterface({ input: io.stdin, output: io.stderr });
  try {
    const answer = await reader.question(`${question} [y/N] `);
    if (!/^(y|yes|o|oui)$/i.test(answer.trim())) throw new UsageError('Cancelled.');
  } finally {
    reader.close();
  }
}

/** The whole standard input, without its final line break. */
export async function readStdin(io: Io): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of io.stdin) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

/** Asks for a secret without showing it. Piped input is read as is. */
export async function askSecret(io: Io, question: string): Promise<string> {
  const { stdin } = io;
  if (!stdin.isTTY) return readStdin(io);
  io.stderr.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  try {
    return await new Promise<string>((resolve, reject) => {
      let typed = '';
      const onData = (chunk: string) => {
        for (const char of chunk) {
          if (char === '\r' || char === '\n' || char === '\u0004') return finish(() => resolve(typed));
          if (char === '\u0003') return finish(() => reject(new UsageError('Cancelled.')));
          if (char === '\u007f' || char === '\b') typed = typed.slice(0, -1);
          else if (char >= ' ') typed += char;
        }
      };
      const finish = (end: () => void) => {
        stdin.off('data', onData);
        end();
      };
      stdin.on('data', onData);
    });
  } finally {
    stdin.setRawMode(false);
    stdin.pause();
    io.stderr.write('\n');
  }
}
