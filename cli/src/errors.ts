import { MailoraError } from '@mailora/sdk';
import { VaultError } from '@mailora/sdk/vaults';
import { UsageError, type Io } from './io.js';

/** Node.js ignores the proxy variables unless it is told to read them. */
export function behindIgnoredProxy({ env }: Io): boolean {
  return Boolean(env.HTTPS_PROXY || env.https_proxy) && env.NODE_USE_ENV_PROXY !== '1';
}

function duration(seconds: number): string {
  if (seconds <= 90) return `${seconds} s`;
  const minutes = Math.ceil(seconds / 60);
  return minutes <= 90 ? `${minutes} min` : `${Math.ceil(minutes / 60)} h`;
}

/** What went wrong, for a person. */
export function explain(io: Io, error: unknown): string {
  if (error instanceof MailoraError) {
    if (error.code === 'sign_in_expired') return 'Your sign-in on this computer has ended. Run “mailora login”.';
    if (error.status === 401) return 'Mailora refused this access: it was revoked, has expired or the key is incomplete. Run “mailora login”.';
    if (error.status === 0 && !error.code) {
      const hint = behindIgnoredProxy(io) ? ' This computer uses a proxy: set NODE_USE_ENV_PROXY=1 (Node.js 24 or later).' : '';
      return `Cannot reach Mailora. Check your connection.${hint}`;
    }
    if (error.status === 429 && error.retryAfter) return `${error.message} Try again in ${duration(error.retryAfter)}.`;
    return `${error.message}${error.code && error.status > 0 ? ` (${error.code})` : ''}`;
  }
  if (error instanceof VaultError || error instanceof UsageError) return error.message;
  return error instanceof Error ? error.message : String(error);
}
