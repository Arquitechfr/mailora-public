import { spawn } from 'node:child_process';

type Tool = [program: string, ...args: string[]];

function run([program, ...args]: Tool, input?: Buffer): Promise<string | null> {
  return new Promise((resolve) => {
    // Some of these programs stay in the background to serve the clipboard: their output is not awaited then.
    const child = spawn(program, args, { stdio: ['pipe', input ? 'ignore' : 'pipe', 'ignore'], windowsHide: true });
    let out = '';
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
    child.once('error', () => resolve(null));
    child.once(input ? 'exit' : 'close', (code) => resolve(code === 0 ? out : null));
    child.stdin?.on('error', () => undefined);
    child.stdin?.end(input);
  });
}

function tools(env: NodeJS.ProcessEnv): { write: Tool; read: Tool; encoding: BufferEncoding }[] {
  if (process.platform === 'darwin') return [{ write: ['pbcopy'], read: ['pbpaste'], encoding: 'utf8' }];
  if (process.platform === 'win32') return [{ write: ['clip'], read: ['powershell', '-NoProfile', '-Command', 'Get-Clipboard -Raw'], encoding: 'utf16le' }];
  return [
    ...(env.WAYLAND_DISPLAY ? [{ write: ['wl-copy'] as Tool, read: ['wl-paste', '--no-newline'] as Tool, encoding: 'utf8' as const }] : []),
    ...(env.DISPLAY
      ? [{ write: ['xclip', '-selection', 'clipboard'] as Tool, read: ['xclip', '-selection', 'clipboard', '-o'] as Tool, encoding: 'utf8' as const }, { write: ['xsel', '-ib'] as Tool, read: ['xsel', '-ob'] as Tool, encoding: 'utf8' as const }]
      : []),
  ];
}

const CLEAR_AFTER_MS = 45_000;

/**
 * Copies a text. Without a clipboard program (a server over SSH), the terminal
 * is asked to do it. A secret is erased after 45 seconds if it is still there.
 */
export async function copy(env: NodeJS.ProcessEnv, text: string, secret: boolean, toTerminal: (sequence: string) => void): Promise<{ clears: boolean }> {
  for (const { write, read, encoding } of tools(env)) {
    if ((await run(write, Buffer.from(text, encoding))) === null) continue;
    if (secret) {
      setTimeout(async () => {
        if ((await run(read))?.replace(/\r?\n$/, '') === text) await run(write, Buffer.from(' '));
      }, CLEAR_AFTER_MS).unref();
    }
    return { clears: secret };
  }
  toTerminal(`\u001b]52;c;${Buffer.from(text).toString('base64')}\u0007`);
  return { clears: false };
}

/** Opens a web page in the browser of this computer. Only web addresses: never a program or a file. */
export function openPage(address: string): void {
  if (!URL.canParse(address) || !/^https?:$/.test(new URL(address).protocol)) return;
  const url = new URL(address).href;
  const tool: Tool = process.platform === 'darwin' ? ['open', url] : process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : ['xdg-open', url];
  const child = spawn(tool[0], tool.slice(1), { stdio: 'ignore', detached: true, windowsHide: true });
  child.on('error', () => undefined);
  child.unref();
}
