import { createClient } from './generated/client/index.js';
import { MailoraApi } from './generated/sdk.gen.js';
import { toMailoraError } from './errors.js';
import { listenEvents, type ListenOptions } from './listen.js';
import { fetchWithRetry } from './retry.js';
import { splitApiKey } from './vaults/secret.js';
import type { WebhookEvent } from './webhooks.js';

export { MailoraError } from './errors.js';
export { paginate } from './pagination.js';
export type { ListenOptions } from './listen.js';
export * from './webhooks.js';
export type * from './generated/types.gen.js';

const DEFAULT_BASE_URL = 'https://api.mailora.me/v1';

export interface MailoraOptions {
  /**
   * API key (`mlr_live_…`, Settings → Developers) or OAuth access token.
   * A function is called before each request, handy to refresh a token.
   * The part after the dot of a key opening Pass or Drive is never sent.
   */
  apiKey: string | (() => string | Promise<string>);
  /** Default: `https://api.mailora.me/v1`. */
  baseUrl?: string;
  /** Retries on 429, and on 5xx or network failures when safe. Default: 2. */
  maxRetries?: number;
  /** Custom `fetch`, for a proxy or tests. */
  fetch?: typeof fetch;
}

/**
 * Client of the Mailora API. Methods return the response body and throw a
 * `MailoraError` otherwise.
 *
 * @example
 * const mailora = new Mailora({ apiKey: process.env.MAILORA_API_KEY! });
 * const { data: accounts } = await mailora.accounts.list();
 */
export class Mailora extends MailoraApi {
  constructor({ apiKey, baseUrl = DEFAULT_BASE_URL, maxRetries = 2, fetch: fetchImpl }: MailoraOptions) {
    if (!apiKey) throw new TypeError('Mailora: apiKey is required');
    const client = createClient({
      baseUrl,
      auth: async () => splitApiKey(typeof apiKey === 'function' ? await apiKey() : apiKey).token,
      throwOnError: true,
      responseStyle: 'data',
      // `fetch` is read at call time so that a patched global still applies.
      fetch: fetchWithRetry(fetchImpl ?? ((input, init) => globalThis.fetch(input, init)), maxRetries),
    });
    client.interceptors.error.use((error, response) => toMailoraError(error, response));
    super({ client });
  }

  /**
   * Live events, without a public address: new mail, contacts, events, tasks, bookings.
   *
   * @example
   * for await (const event of mailora.listen({ events: ['message.received'] })) {
   *   console.log(event.type, event.data.id);
   * }
   */
  listen(options: ListenOptions = {}): AsyncGenerator<WebhookEvent, void, undefined> {
    return listenEvents(this, options);
  }
}
