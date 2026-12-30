import { randomBytes } from 'node:crypto';
import { signWebhook, type WebhookEvent } from '@mailora/sdk';
import { pickAccount } from '../accounts.js';
import { expectArgs, readArgs } from '../args.js';
import { connect } from '../credentials.js';
import { timeOf } from '../dates.js';
import { line, note, printable, UsageError, type Io } from '../io.js';
import { readEvents } from './webhooks.js';

/** A stuck program must not hold the next events back. */
const FORWARD_TIMEOUT_MS = 15_000;

/** Passes an event on, signed like a real webhook, and answers with the result to show. */
async function forward(io: Io, url: string, secret: string, event: WebhookEvent): Promise<{ status: number | null; error?: string }> {
  const payload = JSON.stringify(event);
  try {
    const response = await (io.fetch ?? fetch)(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await signWebhook({ payload, secret, id: event.id })) },
      body: payload,
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
    await response.body?.cancel();
    return { status: response.status };
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause?.code;
    return { status: null, error: (error as Error).name === 'TimeoutError' ? 'no answer in time' : (cause ?? 'cannot be reached') };
  }
}

/** Live events in the terminal, or passed on to a program under development. */
export async function listen(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {
    events: { type: 'string', short: 'e', multiple: true }, account: { type: 'string', short: 'a', multiple: true }, object: { type: 'boolean' },
    'forward-to': { type: 'string', short: 'f' }, secret: { type: 'string' }, count: { type: 'string', short: 'n' },
  });
  expectArgs(positionals);
  const url = values['forward-to'];
  if (url !== undefined && !(URL.canParse(url) && /^https?:$/.test(new URL(url).protocol))) throw new UsageError('--forward-to expects an address such as http://localhost:3000/hook.');
  if (values.secret !== undefined && !/^whsec_[A-Za-z0-9+/]+=*$/.test(values.secret)) throw new UsageError('A signing secret starts with whsec_.');
  const count = values.count === undefined ? Infinity : Number(values.count);
  if (!(count >= 1)) throw new UsageError('--count is a number.');
  const secret = values.secret ?? `whsec_${randomBytes(24).toString('base64')}`;
  const events = readEvents(values.events);
  const api = await connect(io);
  const accountIds: string[] = [];
  for (const account of values.account ?? []) accountIds.push((await pickAccount(api, account)).id);

  const stop = new AbortController();
  const end = () => stop.abort();
  io.signal?.addEventListener('abort', end, { once: true });
  process.on('SIGINT', end);
  process.on('SIGTERM', end);
  try {
    let seen = 0;
    const live = api.listen({
      ...(events.length > 0 ? { events } : {}), ...(accountIds.length > 0 ? { accountIds } : {}), ...(values.object ? { includeObject: true } : {}),
      signal: stop.signal,
      onReady: (followed) => {
        note(io, `Listening: ${followed.join(', ')}. Ctrl+C to stop.`);
        if (url && !values.secret) note(io, `Signing secret of this run: ${secret}`);
      },
      onReconnect: (_error, seconds) => note(io, `Connection lost, new attempt in ${seconds} s.`),
    });
    for await (const event of live) {
      const result = url ? await forward(io, url, secret, event) : null;
      if (values.json) line(io, JSON.stringify(result ? { ...event, forwarded: result } : event));
      else line(io, printable(`${timeOf(new Date(event.timestamp))}  ${event.type.padEnd(20)}  ${event.data.id ?? ''}${result ? `  → ${result.status ?? result.error}` : ''}`));
      seen += 1;
      if (seen >= count) break;
    }
  } finally {
    process.off('SIGINT', end);
    process.off('SIGTERM', end);
  }
}
