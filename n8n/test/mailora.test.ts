import type { IDataObject } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';
import { MailoraApi } from '../credentials/MailoraApi.credentials';
import { Mailora } from '../nodes/Mailora/Mailora.node';
import { resources } from '../nodes/Mailora/resources';
import { toDay, toInstant } from '../nodes/Mailora/shared/dates';
import { loadOptions } from '../nodes/Mailora/shared/pickers';
import { functionsFor, json, run, type Options, type Transport } from './harness';

const node = new Mailora();

async function call(parameters: IDataObject, answer: Awaited<ReturnType<Transport>> | Transport = json({ data: [] }), options: Partial<Options> = {}) {
  const requests: { url: URL; method: string; body: IDataObject; key?: string }[] = [];
  const transport: Transport = async (request) => {
    requests.push({ url: new URL(request.url), method: request.method, body: request.body ? JSON.parse(request.body.toString()) : {}, key: request.headers['idempotency-key'] });
    return typeof answer === 'function' ? answer(request) : answer;
  };
  const output = await run(node, parameters, { transport, ...options });
  return { output, requests };
}

describe('dates', () => {
  it('reads a local time in the time zone of the workflow, clock changes included', () => {
    expect(toInstant('2026-12-26T09:00:00', 'Europe/Paris')).toBe('2026-12-26T08:00:00.000Z');
    expect(toInstant('2026-07-01 09:00', 'America/New_York')).toBe('2026-07-01T13:00:00.000Z');
    expect(toInstant('2026-03-29T03:30:00', 'Europe/Paris')).toBe('2026-03-29T01:30:00.000Z');
    expect(toInstant('2026-12-26T09:00:00+01:00', 'Asia/Tokyo')).toBe('2026-12-26T08:00:00.000Z');
    expect(() => toInstant('soon', 'Europe/Paris')).toThrow('not a date');
  });

  it('keeps the day of the workflow, not the one of UTC', () => {
    expect(toDay('2026-12-26T00:30:00', 'Europe/Paris')).toBe('2026-12-26');
    expect(toDay('2026-12-25T23:30:00Z', 'Europe/Paris')).toBe('2026-12-26');
  });
});

describe('Mailora node', () => {
  it('shows each field to operations that exist, and never two fields of the same name at once', () => {
    for (const { value: resource, operations, fields } of resources) {
      const names = operations.map(({ value }) => value);
      expect(new Set(names).size, resource).toBe(names.length);
      for (const field of fields) for (const operation of field.for) expect(names, `${resource}.${field.name}`).toContain(operation);
      for (const operation of names) {
        const shown = fields.filter((field) => field.for.includes(operation)).map((field) => JSON.stringify([field.name, field.when]));
        expect(new Set(shown).size, `${resource}.${operation}`).toBe(shown.length);
      }
    }
  });

  it('uses only lists that exist', () => {
    const used = [...JSON.stringify(node.description.properties).matchAll(/"loadOptionsMethod":"(\w+)"/g)].map((match) => match[1]);
    expect([...new Set(used)].sort()).toEqual(Object.keys(loadOptions).sort());
  });

  it('sends an email once when n8n tries again, and again for another run', async () => {
    const parameters = { resource: 'message', operation: 'send', accountId: 'a1', to: 'ada@example.com, grace@example.com', subject: 'Hi', text: 'Hello', sendFields: { cc: 'c@example.com', attachments: 'data' } };
    const items = [{ json: {}, binary: { data: { data: 'SGk=', fileName: 'hi.txt', mimeType: 'text/plain' } } }];
    const answer = json({ status: 'sent', messageId: '<1>', accepted: [], rejected: [] }, 202);
    const first = await call(parameters, answer, { items });
    expect(first.requests[0]).toMatchObject({
      method: 'POST',
      body: { to: ['ada@example.com', 'grace@example.com'], cc: ['c@example.com'], subject: 'Hi', text: 'Hello', attachments: [{ filename: 'hi.txt', content: 'SGk=', contentType: 'text/plain' }] },
    });
    expect(first.requests[0]!.url.pathname).toBe('/v1/accounts/a1/send');
    expect(first.output).toEqual([{ json: expect.objectContaining({ status: 'sent' }), pairedItem: { item: 0 } }]);
    const key = first.requests[0]!.key!;
    expect(key).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
    expect((await call(parameters, answer, { items })).requests[0]!.key).toBe(key);
    expect((await call(parameters, answer, { items, runIndex: 1 })).requests[0]!.key).not.toBe(key);
    expect((await call(parameters, answer, { items, executionId: '8' })).requests[0]!.key).not.toBe(key);
  });

  it('reads every page, or stops at the limit', async () => {
    const page: Transport = async ({ url }) => {
      const query = new URL(url).searchParams;
      const start = (Number(query.get('page')) - 1) * Number(query.get('limit'));
      const data = Array.from({ length: Math.min(Number(query.get('limit')), 230 - start) }, (_, index) => ({ id: `c${start + index}` }));
      return json({ data, page: 1, limit: 1, hasMore: start + data.length < 230 });
    };
    const all = await call({ resource: 'contact', operation: 'getAll', returnAll: true }, page);
    expect([all.output.length, all.requests.length]).toEqual([230, 3]);
    const some = await call({ resource: 'contact', operation: 'getAll', limit: 150 }, page);
    expect([some.output.length, some.output.at(-1)!.json.id, some.requests.length]).toEqual([150, 'c149', 2]);
  });

  it('sends days, times and removals in the form of the API', async () => {
    const task = await call({ resource: 'task', operation: 'update', taskId: 't1', taskUpdateFields: { due: '2026-12-31T00:00:00', remindAt: '', repeat: 'WEEKLY', interval: 2 } }, json({ id: 't1' }));
    expect(task.requests[0]!.body).toEqual({ due: '2026-12-31', remindAt: null, recurrence: { freq: 'WEEKLY', interval: 2 } });
    const event = await call({ resource: 'event', operation: 'create', calendarId: '3', title: 'Fair', start: '2026-12-26T00:00:00', end: '2026-12-27T00:00:00', allDay: true, eventFields: { location: '' } }, json({ id: 'e1' }, 201));
    expect(event.requests[0]!.body).toEqual({ title: 'Fair', start: '2026-12-26', end: '2026-12-27', allDay: true, location: null });
    const page = await call(
      { resource: 'bookingPage', operation: 'create', title: 'Call', durationMinutes: 30, calendarId: '3', availability: { hours: [{ days: [1, 2], start: '09:00', end: '12:00' }] }, pageFields: { dailyMax: 0 } },
      json({ id: 'p1' }, 201),
    );
    expect(page.requests[0]!.body).toMatchObject({ timeZone: 'Europe/Paris', dailyMax: null, availability: [{ day: 1, start: '09:00', end: '12:00' }, { day: 2, start: '09:00', end: '12:00' }] });
  });

  it('downloads an attachment as a file', async () => {
    const { output } = await call({ resource: 'message', operation: 'downloadAttachment', messageId: 'm1', part: '2' }, async ({ url }) =>
      url.includes('/attachments/')
        ? { body: Buffer.from([0, 255, 1]), headers: { 'content-type': 'application/pdf', 'content-length': '999', 'content-encoding': 'gzip' }, statusCode: 200 }
        : json({ id: 'm1', attachments: [{ part: '2', filename: 'a.pdf', contentType: 'application/pdf', size: 3, inline: false }] }),
    );
    expect(output[0]!.binary!.data).toMatchObject({ data: Buffer.from([0, 255, 1]).toString('base64'), fileName: 'a.pdf', mimeType: 'application/pdf' });
  });

  it('shows the error of the API, or passes it to the next step when asked', async () => {
    const refused = json({ error: { message: 'This key cannot read contacts.', code: 'errors.api.insufficientScope' } }, 403);
    await expect(call({ resource: 'contact', operation: 'getAll' }, refused)).rejects.toMatchObject({ message: 'This key cannot read contacts.', httpCode: '403', description: 'errors.api.insufficientScope' });
    const { output } = await call({ resource: 'contact', operation: 'getAll' }, refused, { continueOnFail: true, items: [{ json: {} }, { json: {} }] });
    expect(output.map(({ json: value, pairedItem }) => [value.error, pairedItem])).toEqual([['This key cannot read contacts.', { item: 0 }], ['This key cannot read contacts.', { item: 1 }]]);
    await expect(call({ resource: 'passItem', operation: 'getAll' })).rejects.toThrow('does not open Pass or Drive');
  });

  it('fills the lists from the account', async () => {
    const functions = (given: IDataObject, answer: unknown) => functionsFor(node, given, { transport: async () => json(answer) }) as never;
    const data = [{ id: '1', name: 'Mine', readOnly: false, shared: false }, { id: 'domain:2', name: 'Team', readOnly: true, shared: true }];
    expect(await loadOptions.getOwnCalendars!.call(functions({}, { data }))).toEqual([{ name: 'Mine', value: '1' }]);
    expect(await loadOptions.getCalendars!.call(functions({}, { data }))).toEqual([{ name: 'Every Calendar', value: '' }, { name: 'Mine', value: '1' }, { name: 'Team', value: 'domain:2' }]);
    expect(await loadOptions.getFolders!.call(functions({ resource: 'message', operation: 'getAll' }, {}))).toEqual([{ name: 'INBOX', value: 'INBOX' }]);
  });
});

it('sends only the first part of the key', () => {
  const { authenticate } = new MailoraApi();
  const expression = authenticate.properties.headers!.Authorization as string;
  const code = /\{\{(.+)\}\}/.exec(expression)![1]!;
  const evaluate = new Function('$credentials', `return ${code}`) as (credentials: object) => string;
  expect(evaluate({ apiKey: ' mlr_live_abc.secret ' })).toBe('mlr_live_abc');
});
