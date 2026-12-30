import type { WebhooksCreateData } from './generated/types.gen.js';

export type WebhookEventType = NonNullable<WebhooksCreateData['body']>['events'][number];

/** Body of a call made by Mailora to your endpoint. */
export interface WebhookEvent {
  /** Unique event id, also sent as `webhook-id`. Use it to ignore duplicates. */
  id: string;
  /** `webhook.test` is sent by the "Send a test" button. */
  type: WebhookEventType | 'webhook.test';
  /** ISO 8601 */
  timestamp: string;
  /** Ids of what changed. `object` holds the full item when the webhook asks for it. */
  data: Record<string, unknown> & { id?: string | null; object?: unknown };
}

export class WebhookVerificationError extends Error {
  override readonly name = 'WebhookVerificationError';
}

type HeadersLike = Headers | Record<string, string | string[] | undefined>;

export interface VerifyWebhookOptions {
  /** Raw request body, exactly as received. Parsing it first breaks the signature. */
  payload: string | Uint8Array<ArrayBuffer>;
  headers: HeadersLike;
  /** Signing secret of the webhook, starting with `whsec_`. */
  secret: string;
  /** Oldest or newest accepted timestamp, in seconds. Default: 300. */
  toleranceSeconds?: number;
}

function header(headers: HeadersLike, name: string): string {
  const value =
    headers instanceof Headers
      ? headers.get(name)
      : Object.entries(headers).find(([key]) => key.toLowerCase() === name)?.[1];
  const first = Array.isArray(value) ? value[0] : value;
  if (!first) throw new WebhookVerificationError(`Missing header: ${name}`);
  return first;
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * Checks that a call really comes from Mailora and returns its event.
 * Follows the Standard Webhooks scheme. Works in Node.js 20+, Deno, Bun and
 * edge runtimes.
 *
 * @throws {WebhookVerificationError} Answer 400 and ignore the call.
 */
export async function verifyWebhook(options: VerifyWebhookOptions): Promise<WebhookEvent> {
  const { payload, headers, secret, toleranceSeconds = 300 } = options;
  const id = header(headers, 'webhook-id');
  const timestamp = header(headers, 'webhook-timestamp');
  const signatures = header(headers, 'webhook-signature').split(' ');

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!(age <= toleranceSeconds)) throw new WebhookVerificationError('Timestamp outside the accepted window');

  const rawKey = fromBase64(secret.replace(/^whsec_/, ''));
  if (!rawKey?.length) throw new WebhookVerificationError('Invalid signing secret');
  const key = await crypto.subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);

  const body = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
  const signed = new TextEncoder().encode(`${id}.${timestamp}.${body}`);
  // Two signatures are sent while a secret is being replaced: one valid is enough.
  for (const entry of signatures) {
    const [version, value] = entry.split(',');
    const signature = version === 'v1' && value ? fromBase64(value) : null;
    // `verify` compares in constant time.
    if (signature && (await crypto.subtle.verify('HMAC', key, signature, signed))) {
      return JSON.parse(body) as WebhookEvent;
    }
  }
  throw new WebhookVerificationError('No matching signature');
}

/**
 * Headers of a call signed like Mailora signs it, to test your endpoint
 * or to pass events on to it.
 */
export async function signWebhook({ payload, secret, id, timestamp = new Date() }: { payload: string; secret: string; id: string; timestamp?: Date }): Promise<Record<string, string>> {
  const rawKey = fromBase64(secret.replace(/^whsec_/, ''));
  if (!rawKey?.length) throw new WebhookVerificationError('Invalid signing secret');
  const key = await crypto.subtle.importKey('raw', rawKey, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const seconds = String(Math.floor(timestamp.getTime() / 1000));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${seconds}.${payload}`)));
  return {
    'webhook-id': id,
    'webhook-timestamp': seconds,
    'webhook-signature': `v1,${btoa(String.fromCharCode(...signature))}`,
  };
}
