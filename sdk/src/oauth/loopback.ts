import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MailoraError } from '../errors.js';
import type { OAuthOptions, OAuthTokens } from './protocol.js';
import { finishSignIn, registerClient, startSignIn } from './signIn.js';

export interface SignInOptions extends OAuthOptions {
  /** Name shown to the person, the first time. Not read when `clientId` is given. */
  name?: string;
  /** From an earlier sign-in (`tokens.clientId`) or `registerClient`. */
  clientId?: string;
  /** Default: all, and the person unticks what they do not want. */
  scopes?: string[];
  /** Name of this computer, read for the client of Mailora only. */
  deviceName?: string;
  /** Receives the page to open: show it, or start a browser. */
  onUrl: (url: string) => void | Promise<void>;
  /** Last words in the browser. Default: in English. */
  page?: { done: string; refused: string };
  /** Default: 15 minutes, the life of the page. */
  timeoutMs?: number;
}

const WAIT_MS = 15 * 60_000;
const CALLBACK = '/callback';
const escaped = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
const pageOf = (text: string) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><title>Mailora</title><body style="font:16px/1.5 system-ui;display:grid;place-content:center;min-height:90vh;margin:0 24px;text-align:center"><h1 style="font-size:24px">Mailora</h1><p>${escaped(text)}</p>`;

function send(response: ServerResponse, status: number, text: string): Promise<void> {
  response.writeHead(status, {
    'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', connection: 'close',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  });
  return new Promise((resolve) => response.end(pageOf(text), () => resolve()));
}

/**
 * Whole sign-in from a program of the person's computer (Node.js): opens a
 * door on 127.0.0.1, waits for the browser to come back, then closes it.
 *
 * @example
 * const tokens = await signIn({ name: 'My tool', onUrl: (url) => console.log(`Open ${url}`) });
 */
export async function signIn({ name = 'Mailora SDK', clientId, scopes, deviceName, onUrl, page, timeoutMs = WAIT_MS, ...options }: SignInOptions): Promise<OAuthTokens> {
  const { createServer } = await import('node:http');
  const texts = page ?? { done: 'You are signed in. You can close this page and go back to your program.', refused: 'Access refused. You can close this page.' };
  const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
  const flow = { ...options, signal };

  let answered: (callback: string, response: ServerResponse) => void = () => undefined;
  let state = '';
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    // Any page or program of this computer can knock here: only the answer to this sign-in counts.
    if (request.method !== 'GET' || url.pathname !== CALLBACK || !state || url.searchParams.get('state') !== state) return void send(response, 404, 'Not found');
    answered(url.href, response);
  });
  await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}${CALLBACK}`;

  try {
    const id = clientId ?? (await registerClient({ ...flow, name, redirectUris: [`http://127.0.0.1${CALLBACK}`] }));
    const pending = await startSignIn({ ...flow, clientId: id, redirectUri, ...(scopes ? { scopes } : {}), ...(deviceName ? { deviceName } : {}) });
    const back = new Promise<{ callback: string; response: ServerResponse }>((resolve, reject) => {
      answered = (callback, response) => resolve({ callback, response });
      const stop = () => reject(options.signal?.aborted ? options.signal.reason : new MailoraError('Nobody signed in before the page expired.', { status: 0, code: 'sign_in_timeout' }));
      if (signal.aborted) stop();
      else signal.addEventListener('abort', stop, { once: true });
    });
    back.catch(() => undefined);
    state = pending.state;
    await onUrl(pending.url);
    const { callback, response } = await back;
    try {
      const tokens = await finishSignIn(pending, callback, flow);
      await send(response, 200, texts.done);
      return tokens;
    } catch (error) {
      await send(response, 400, error instanceof MailoraError && error.code === 'access_denied' ? texts.refused : (error as Error).message);
      throw error;
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
