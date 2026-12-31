import { Readable, Writable } from 'node:stream';
import { CATALOG } from '../catalog.js';
import type { Io } from '../io.js';

/** Words of a command line: quotes keep spaces, a backslash keeps the next character. */
export function splitWords(text: string): string[] {
  const words: string[] = [];
  let word = '';
  let open = false;
  let quote = '';
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at]!;
    if (quote) {
      if (char === quote) quote = '';
      else if (char === '\\' && quote === '"' && /["\\]/.test(text[at + 1] ?? '')) word += text[(at += 1)];
      else word += char;
    } else if (char === '"' || char === "'") [quote, open] = [char, true];
    else if (/\s/.test(char)) {
      if (open) words.push(word);
      [word, open] = ['', false];
    } else {
      // A Windows path keeps its backslashes.
      word += char === '\\' && /[\s"'\\]/.test(text[at + 1] ?? '') ? text[(at += 1)] : char;
      open = true;
    }
  }
  if (open) words.push(word);
  return words;
}

/** The words of a terminal command, or null when the text is a search. */
export function asCommand(text: string): string[] | null {
  const typed = splitWords(text);
  const words = typed[0] === 'mailora' ? typed.slice(1) : typed;
  const entry = CATALOG.find(({ name }) => name === words[0]);
  if (!entry) return null;
  const [, next] = words;
  if (typed !== words || next === undefined || next.startsWith('-')) return words;
  if (entry.actions) return entry.actions.some(([action]) => action === next) ? words : null;
  return entry.args ? words : null;
}

/** Commands that own the terminal or this computer's shell. */
export const NOT_HERE = ['mcp', 'run', 'completion', 'login'];

/** Commands that work without a connection. */
export const LOCAL = ['update', 'doctor', 'password', 'logout'];

/** Runs a terminal command and gives its text piece by piece. */
export async function runCommand(io: Io, words: string[], signal: AbortSignal, onText: (text: string) => void): Promise<number> {
  const { main } = await import('../main.js');
  const output = () => new Writable({ write: (chunk: Buffer, _encoding, next) => { onText(chunk.toString('utf8')); next(); } });
  return main({ ...io, stdin: Object.assign(Readable.from([]), { isTTY: false }) as unknown as NodeJS.ReadStream, stdout: output(), stderr: output(), signal }, words);
}
