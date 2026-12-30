import type { Mailora } from './index.js';
import { MailoraError } from './errors.js';
import { sleep } from './retry.js';
import type { WebhookEvent, WebhookEventType } from './webhooks.js';

export interface ListenOptions {
  /** Default: every event the credentials can read. */
  events?: WebhookEventType[];
  /** Only these mailboxes, for `message.*` events. */
  accountIds?: string[];
  /** Adds the full item as `data.object`. Default: ids only. */
  includeObject?: boolean;
  /** Ends the loop. */
  signal?: AbortSignal;
  /** Called when the connection is lost, before the next attempt. */
  onReconnect?: (error: unknown, waitSeconds: number) => void;
  /** Called once Mailora records the events, with those you follow. */
  onReady?: (events: WebhookEventType[]) => void;
}

const MAX_WAIT_SECONDS = 30;
/** Refusals that a new attempt cannot change: key, permission, wrong parameter, limit. */
const isFinal = (error: unknown) => error instanceof MailoraError && error.status >= 400 && error.status < 500 && error.status !== 429 && error.status !== 408;

/**
 * Live events of the account. An event is confirmed when you ask for the
 * next one: after a cut, one you were handling can come again, with the same `id`.
 */
export async function* listenEvents(mailora: Mailora, options: ListenOptions): AsyncGenerator<WebhookEvent, void, undefined> {
  const { events, accountIds, includeObject, onReady, onReconnect } = options;
  const signal = options.signal ?? new AbortController().signal;
  let listenerId: string | null = null;
  let cursor: string | null = null;
  let failures = 0;
  try {
    while (!signal.aborted) {
      let batch: WebhookEvent[];
      try {
        if (!listenerId) {
          const listener = await mailora.listeners.create({ events, accountIds, includeObject }, { signal });
          listenerId = listener.id;
          onReady?.(listener.events);
        }
        const next: { data: unknown[]; cursor: string | null } = await mailora.listeners.next({ listenerId, ...(cursor ? { cursor } : {}) }, { signal });
        cursor = next.cursor;
        batch = next.data as WebhookEvent[];
        failures = 0;
      } catch (error) {
        if (signal.aborted) return;
        if (listenerId && error instanceof MailoraError && error.status === 404) {
          // Ended after a long cut: a new one takes over.
          listenerId = cursor = null;
          continue;
        }
        if (isFinal(error)) throw error;
        const wait = Math.min(2 ** failures, MAX_WAIT_SECONDS);
        failures += 1;
        onReconnect?.(error, wait);
        await sleep(wait * 1000, signal).catch(() => undefined);
        continue;
      }
      yield* batch;
    }
  } finally {
    if (listenerId) await mailora.listeners.delete({ listenerId }).catch(() => undefined);
  }
}
