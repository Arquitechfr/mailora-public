import type { Mailora, WebhookEventType, WebhooksListResponse } from '@mailora/sdk';
import { pickAccount } from '../accounts.js';
import { expectArgs, readArgs, readCount } from '../args.js';
import { connect } from '../credentials.js';
import { localText } from '../dates.js';
import { confirm, line, note, printJson, table, UsageError, type Io } from '../io.js';

type Webhook = WebhooksListResponse['data'][number];

export const EVENTS: readonly WebhookEventType[] = [
  'message.received', 'message.sent', 'contact.created', 'contact.updated', 'contact.deleted', 'event.created', 'event.updated', 'event.deleted',
  'task.created', 'task.updated', 'task.completed', 'task.deleted', 'booking.created', 'booking.rescheduled', 'booking.cancelled',
];

/** `message.received,task.*`. */
export function readEvents(lists: string[] = []): WebhookEventType[] {
  const wanted = lists.flatMap((list) => list.split(',')).map((name) => name.trim()).filter(Boolean);
  return [...new Set(wanted.flatMap((name) => {
    const found = EVENTS.filter((event) => event === name || name === '*' || (name.endsWith('.*') && event.startsWith(name.slice(0, -1))));
    if (found.length === 0) throw new UsageError(`Unknown event “${name}”. Events: ${EVENTS.join(', ')}.`);
    return found;
  }))];
}

/** Webhook by its name or id. */
async function find(api: Mailora, wanted: string): Promise<Webhook> {
  const { data } = await api.webhooks.list();
  const byId = data.filter((webhook) => webhook.id === wanted);
  const found = byId.length > 0 ? byId : data.filter((webhook) => webhook.name.toLowerCase() === wanted.trim().toLowerCase());
  if (found.length !== 1) throw new UsageError(found.length > 1 ? `Several webhooks are named “${wanted}”: use the id.` : `No webhook “${wanted}”.`);
  return found[0]!;
}

async function list(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const { data } = await (await connect(io)).webhooks.list();
  if (values.json) return printJson(io, data);
  if (data.length === 0) return note(io, 'No webhook. “mailora listen” follows events without one.');
  table(io, data.map((webhook) => [webhook.enabled ? 'on' : `off (${webhook.disabledReason ?? 'user'})`, webhook.name, webhook.url, webhook.lastStatus ?? 'no call yet', webhook.id]));
}

async function create(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {
    name: { type: 'string' }, events: { type: 'string', short: 'e', multiple: true }, account: { type: 'string', short: 'a', multiple: true }, object: { type: 'boolean' },
  });
  const [url] = expectArgs(positionals, 'url') as [string];
  const events = readEvents(values.events);
  if (events.length === 0) throw new UsageError('Missing --events message.received,task.*');
  if (!URL.canParse(url)) throw new UsageError(`“${url}” is not an address.`);
  const api = await connect(io);
  const accountIds: string[] = [];
  for (const account of values.account ?? []) accountIds.push((await pickAccount(api, account)).id);
  const created = await api.webhooks.create({ url, name: values.name ?? new URL(url).hostname, events, ...(accountIds.length > 0 ? { accountIds } : {}), ...(values.object ? { includeObject: true } : {}) });
  printSecret(io, values.json, created, 'Created');
}

function printSecret(io: Io, json: boolean | undefined, created: { webhook: Webhook; secret: string }, verb: string): void {
  if (json) return printJson(io, created);
  line(io, created.secret);
  note(io, `${verb} “${created.webhook.name}” (${created.webhook.id}). This signing secret is shown once: keep it in Pass.`);
}

async function secret(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { yes: { type: 'boolean', short: 'y' } });
  const [wanted] = expectArgs(positionals, 'webhook') as [string];
  const api = await connect(io);
  const { id: webhookId, name } = await find(api, wanted);
  await confirm(io, `Replace the signing secret of “${name}”?`, values.yes);
  printSecret(io, values.json, await api.webhooks.rotateSecret({ webhookId }), 'New secret for');
}

async function test(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [wanted] = expectArgs(positionals, 'webhook') as [string];
  const api = await connect(io);
  const delivery = await api.webhooks.test({ webhookId: (await find(api, wanted)).id });
  if (values.json) return printJson(io, delivery);
  if (delivery.status === 'failed') throw new Error(`Failed: ${delivery.error ?? `answer ${delivery.responseStatus}`}`);
  note(io, delivery.status === 'pending' ? 'Sent, waiting for the answer. See “mailora webhooks deliveries”.' : `Received, answer ${delivery.responseStatus} in ${delivery.durationMs} ms.`);
}

async function deliveries(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { limit: { type: 'string', short: 'n' }, retry: { type: 'string' } });
  const [wanted] = expectArgs(positionals, 'webhook') as [string];
  const api = await connect(io);
  const { id: webhookId } = await find(api, wanted);
  if (values.retry) {
    const again = await api.webhooks.retryDelivery({ webhookId, deliveryId: values.retry });
    return values.json ? printJson(io, again) : note(io, 'Will be sent again.');
  }
  const { items } = await api.webhooks.deliveries({ webhookId, limit: readCount(values.limit, '--limit', 20, 100) });
  if (values.json) return printJson(io, items);
  if (items.length === 0) return note(io, 'No call yet.');
  table(io, items.map((item) => [localText(item.createdAt), item.type, item.status, String(item.responseStatus ?? item.error ?? ''), item.id]));
}

const turn = (enabled: boolean) => async (io: Io, argv: string[]): Promise<void> => {
  const { values, positionals } = readArgs(argv, {});
  const [wanted] = expectArgs(positionals, 'webhook') as [string];
  const api = await connect(io);
  const webhook = await api.webhooks.update({ webhookId: (await find(api, wanted)).id, enabled });
  if (values.json) return printJson(io, webhook);
  note(io, `“${webhook.name}” is ${enabled ? 'on' : 'off'}.`);
};

async function remove(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { yes: { type: 'boolean', short: 'y' } });
  const [wanted] = expectArgs(positionals, 'webhook') as [string];
  const api = await connect(io);
  const { id: webhookId, name } = await find(api, wanted);
  await confirm(io, `Delete the webhook “${name}”?`, values.yes);
  await api.webhooks.delete({ webhookId });
  note(io, 'Deleted.');
}

export const webhookCommands = { list, create, test, deliveries, enable: turn(true), disable: turn(false), secret, delete: remove };
