import { MailoraError, retryAfterOf } from './errors.js';

/** The rate limit counts per minute: its wait never exceeds one. */
const MAX_WAIT_SECONDS = 60;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'PUT']);

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  });
}

/** A path parameter left out stays as `{name}` in the address: the API would answer with a confusing 404. */
function assertCompletePath(url: string): void {
  const missing = /(?:%7B|\{)(\w+)(?:%7D|\})/i.exec(new URL(url).pathname)?.[1];
  if (missing) throw new MailoraError(`Missing parameter “${missing}”.`, { status: 0, code: 'missing_parameter' });
}

/**
 * Retries what is safe to retry: 429 for every request (it was not executed),
 * 5xx and network failures for reads, `PUT`, or requests with an `Idempotency-Key`.
 * A wait longer than a minute (daily quota) is left to the caller.
 */
export function fetchWithRetry(fetchImpl: typeof fetch, maxRetries: number): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    assertCompletePath(request.url);
    const repeatable = SAFE_METHODS.has(request.method) || request.headers.has('idempotency-key');
    for (let attempt = 0; ; attempt += 1) {
      const last = attempt >= maxRetries;
      let response: Response | undefined;
      try {
        response = await fetchImpl(last ? request : request.clone());
      } catch (error) {
        if (last || !repeatable || request.signal.aborted) throw error;
      }
      const retryable = !response || response.status === 429 || (response.status >= 500 && repeatable);
      if (response && (last || !retryable)) return response;
      const wait = retryAfterOf(response) ?? 0.5 * 2 ** attempt;
      if (response && wait > MAX_WAIT_SECONDS) return response;
      await response?.body?.cancel();
      await sleep(wait * 1000, request.signal);
    }
  };
}
