import { createHmac } from 'node:crypto';
import type { IDataObject, IHookFunctions, IWebhookFunctions } from 'n8n-workflow';
import { beforeEach, describe, expect, it } from 'vitest';
import { MailoraTrigger } from '../nodes/MailoraTrigger/MailoraTrigger.node';
import { functionsFor, json } from './harness';

const node = new MailoraTrigger();
const { checkExists, create, delete: remove } = node.webhookMethods.default;
const secret = `whsec_${Buffer.from('k'.repeat(32)).toString('base64')}`;
const url = 'https://n8n.example.com/webhook/1';

let stored: IDataObject;
let known: IDataObject[];
let calls: string[];
beforeEach(() => {
  [stored, known, calls] = [{}, [], []];
});

function hooks(parameters: IDataObject = { events: ['message.received'] }): IHookFunctions {
  const functions = functionsFor(node, parameters, {
    transport: async ({ method, body, url: address }) => {
      calls.push(`${method} ${new URL(address).pathname}`);
      if (method === 'POST') {
        const webhook = { id: 'w1', enabled: true, accountIds: [], ...JSON.parse(body!.toString()) };
        known.push(webhook);
        return json({ webhook, secret }, 201);
      }
      if (method === 'DELETE') {
        const count = known.length;
        known = known.filter(({ id }) => !address.endsWith(`/${String(id)}`));
        return known.length < count ? json({ ok: true }) : json({ error: { message: 'Gone' } }, 404);
      }
      return json({ data: known });
    },
  });
  return { ...functions, getWorkflowStaticData: () => stored, getNodeWebhookUrl: () => url } as unknown as IHookFunctions;
}

describe('registration', () => {
  it('creates one webhook, keeps it, then deletes it', async () => {
    expect(await checkExists.call(hooks())).toBe(false);
    expect(await create.call(hooks())).toBe(true);
    expect(known).toMatchObject([{ name: 'n8n: Test', url, events: ['message.received'], includeObject: true, accountIds: [] }]);
    expect(stored).toEqual({ webhookId: 'w1', secret });
    expect(await checkExists.call(hooks())).toBe(true);
    expect(await remove.call(hooks())).toBe(true);
    expect([known, stored]).toEqual([[], {}]);
  });

  it('replaces a webhook that Mailora stopped or whose events changed', async () => {
    await create.call(hooks());
    expect(await checkExists.call(hooks({ events: ['task.created'] }))).toBe(false);
    expect(known).toEqual([]);
    await create.call(hooks());
    known[0]!.enabled = false;
    expect(await checkExists.call(hooks())).toBe(false);
    expect(known).toEqual([]);
  });

  it('accepts a webhook already deleted in Mailora', async () => {
    await create.call(hooks());
    known = [];
    expect(await remove.call(hooks())).toBe(true);
    expect(stored).toEqual({});
  });
});

describe('reception', () => {
  async function receive(event: object, signingKey = 'k'.repeat(32)) {
    const [id, timestamp, rawBody] = ['msg_1', String(Math.floor(Date.now() / 1000)), JSON.stringify(event)];
    const signature = createHmac('sha256', signingKey).update(`${id}.${timestamp}.${rawBody}`).digest('base64');
    let status = 200;
    const response = { status: (code: number) => ({ json: () => void (status = code) }) };
    const result = await node.webhook.call({
      ...functionsFor(node, {}, { transport: async () => json({}) }),
      getWorkflowStaticData: () => ({ secret }),
      getRequestObject: () => ({ rawBody: Buffer.from(rawBody) }),
      getHeaderData: () => ({ 'webhook-id': id, 'webhook-timestamp': timestamp, 'webhook-signature': `v1,${signature}` }),
      getResponseObject: () => response,
    } as unknown as IWebhookFunctions);
    return { status, result };
  }
  const event = { id: 'evt_1', type: 'message.received', timestamp: '2026-12-26T00:00:00Z', data: { id: 'm1' } };

  it('starts the workflow with a signed event only', async () => {
    expect((await receive(event)).result.workflowData).toEqual([[{ json: event }]]);
    expect(await receive(event, 'other'.repeat(8))).toEqual({ status: 401, result: { noWebhookResponse: true } });
  });

  it('answers the test of Mailora without starting anything', async () => {
    const { result } = await receive({ ...event, type: 'webhook.test' });
    expect(result.workflowData).toBeUndefined();
  });
});
