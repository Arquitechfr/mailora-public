import { mkdir, open, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { MailoraError } from '@mailora/sdk';
import { needsRefresh, refreshTokens } from '@mailora/sdk/oauth';
import { credentialsPath, readSaved, writeSaved, type Saved } from './credentials.js';
import type { Io } from './io.js';

const REFRESH_TIMEOUT_MS = 20_000;
/** A process that died while renewing leaves its lock behind. */
const STALE_LOCK_MS = 30_000;
const RETRY_MS = 60;

/** One process at a time changes the saved file: a refresh token used twice ends the whole sign-in. */
export async function alone<T>(io: Io, work: () => Promise<T>): Promise<T> {
  const path = credentialsPath(io);
  const lock = `${path}.lock`;
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  for (;;) {
    try {
      await (await open(lock, 'wx', 0o600)).close();
      break;
    } catch (error) {
      // Windows answers EPERM while another process is deleting the file.
      if (!['EEXIST', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      const info = await stat(lock).catch(() => null);
      if (info && Date.now() - info.mtimeMs > STALE_LOCK_MS) await rm(lock, { force: true });
      else await wait(RETRY_MS);
    }
  }
  try {
    return await work();
  } finally {
    await rm(lock, { force: true });
  }
}

const renewing = new WeakMap<Saved, Promise<void>>();

async function renew(io: Io, credentials: Saved): Promise<void> {
  await alone(io, async () => {
    const saved = await readSaved(io);
    if (!saved?.oauth) throw new MailoraError('This sign-in has ended. Sign in again.', { status: 401, code: 'sign_in_expired' });
    // Another command may have renewed it while this one waited.
    credentials.oauth = saved.oauth;
    if (!needsRefresh(saved.oauth)) return;
    credentials.oauth = await refreshTokens(saved.oauth, { ...(credentials.baseUrl ? { baseUrl: credentials.baseUrl } : {}), ...(io.fetch ? { fetch: io.fetch } : {}), signal: AbortSignal.timeout(REFRESH_TIMEOUT_MS) });
    await writeSaved(io, { ...saved, oauth: credentials.oauth });
  });
}

/** A valid access token, renewed and saved when it is about to end. */
export async function accessToken(io: Io, credentials: Saved): Promise<string> {
  if (credentials.oauth && needsRefresh(credentials.oauth)) {
    let running = renewing.get(credentials);
    if (!running) {
      running = renew(io, credentials).finally(() => renewing.delete(credentials));
      renewing.set(credentials, running);
    }
    await running;
  }
  return credentials.oauth!.accessToken;
}
