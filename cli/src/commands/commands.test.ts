import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyWebhook } from '@mailora/sdk';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CATALOG } from '../catalog.js';
import { COMMANDS, main } from '../main.js';
import { fakeIo, type Answer } from '../test/fakeApi.js';
import { suggest } from './completion.js';
import { EVENTS, readEvents } from './webhooks.js';

async function mailora(argv: string[], options: { env?: NodeJS.ProcessEnv; input?: string; answers?: Record<string, Answer> } = {}) {
  const { io, calls, out, err } = fakeIo(options);
  const code = await main(io, argv);
  return { code, out: out(), err: err(), calls, last: calls.at(-1) };
}

let folder: string;
beforeEach(async () => { folder = await mkdtemp(join(tmpdir(), 'mailora-')); });
afterEach(() => rm(folder, { recursive: true, force: true }));

describe('catalogue', () => {
  it('describes every command and action, and nothing else', () => {
    const described = Object.fromEntries(CATALOG.map(({ name, actions }) => [name, actions?.map(([action]) => action).sort() ?? null]));
    const real = Object.fromEntries(Object.entries(COMMANDS).map(([name, command]) => [name, typeof command === 'function' ? null : Object.keys(command).sort()]));
    expect(described).toEqual(real);
  });
  it('gives the help of one command', async () => {
    expect((await mailora(['calendar', '--help'])).out).toContain('mailora calendar free --minutes 30 --days 3');
    expect((await mailora([])).out).toContain('The interactive space');
  });
  it('completes commands, actions and options', () => {
    expect(suggest(['ma'])).toEqual(['mail']);
    expect(suggest(['tasks', ''])).toEqual(expect.arrayContaining(['add', 'done']));
    expect(suggest(['mail', 'send', '--s'])).toEqual(['--subject']);
    expect(suggest(['auto-reply', 'o'])).toEqual(['on', 'off']);
    expect(suggest(['completion', ''])).toEqual(['bash', 'zsh', 'fish', 'powershell']);
    expect([suggest(['run', '--', 'x']), suggest(['nope', ''])]).toEqual([[], []]);
  });
});

describe('mail', () => {
  it('lists the main mailbox, or the one named', async () => {
    const { out, last } = await mailora(['mail', 'list', '--unread']);
    expect([last!.path, last!.query.get('unread')]).toEqual(['/accounts/a1/messages', 'true']);
    expect(out).toMatch(/●.*Grace Hopper.*Report for Thursday.*m1/);
    expect(await mailora(['mail', 'list', '--account', 'nobody@x.y'])).toMatchObject({ code: 2, err: expect.stringContaining('ada@mailora.me, team@example.com') });
  });
  it('sends the body read from the standard input, with a file', async () => {
    const file = join(folder, 'note.txt');
    await writeFile(file, 'hello');
    const { code, last } = await mailora(['mail', 'send', '--to', 'a@b.c, d@e.f', '--subject', 'Hi', '--text', '-', '--attach', file], { input: 'Body\n' });
    expect([code, last!.body]).toEqual([0, { to: ['a@b.c', 'd@e.f'], subject: 'Hi', text: 'Body', attachments: [{ filename: 'note.txt', content: 'aGVsbG8=' }] }]);
    expect(await mailora(['mail', 'send', '--subject', 'Hi', '--text', 'x'])).toMatchObject({ code: 2, calls: [] });
  });
  it('says when a key only makes drafts', async () => {
    const { err } = await mailora(['mail', 'send', '--to', 'a@b.c', '--subject', 'Hi', '--text', 'x'], { answers: { 'POST /accounts/a1/send': () => ({ status: 'draft', messageId: null, accepted: [], rejected: [], draftUid: 3 }) } });
    expect(err).toContain('Saved as a draft');
  });
  it('never replaces a file when saving attachments', async () => {
    const answers = { 'GET /messages/m1/attachments/2': () => new Response('PDF', { headers: { 'content-type': 'application/pdf' } }) };
    await writeFile(join(folder, 'report.pdf'), 'mine');
    expect((await mailora(['mail', 'save', 'm1', '--to', folder], { answers })).err).toContain('report (2).pdf');
    expect(await Promise.all(['report.pdf', 'report (2).pdf'].map((name) => readFile(join(folder, name), 'utf8')))).toEqual(['mine', 'PDF']);
  });
});

describe('other services', () => {
  it('creates an event and a task', async () => {
    expect((await mailora(['calendar', 'create', 'Lunch', '--start', '2026-12-31 12:30', '--minutes', '90'])).last).toMatchObject({ path: '/calendars/1/events', body: { title: 'Lunch', start: new Date(2026, 11, 31, 12, 30).toISOString(), end: new Date(2026, 11, 31, 14).toISOString(), allDay: false } });
    expect((await mailora(['tasks', 'add', 'Call', 'Ada', '--due', '2026-12-31'])).last).toMatchObject({ body: { title: 'Call Ada', due: '2026-12-31' } });
  });
  it('asks before deleting for good', async () => {
    expect(await mailora(['tasks', 'delete', 't1'])).toMatchObject({ code: 2, err: expect.stringContaining('--yes'), calls: [] });
    expect((await mailora(['tasks', 'delete', 't1', '--yes'], { answers: { 'DELETE /tasks/t1': () => ({ ok: true }) } })).code).toBe(0);
  });
  it('turns the automatic reply on without the dates of an earlier absence', async () => {
    const answers = { 'PUT /accounts/a1/auto-reply': ({ body }: { body: unknown }) => ({ subject: '', content: '', from: null, until: null, ...(body as object) }) };
    const { last, out } = await mailora(['auto-reply', 'on', '--text', 'Away', '--until', '2027-01-04'], { answers });
    expect(last!.body).toEqual({ enabled: true, content: 'Away', from: null, until: new Date(2027, 0, 4, 23, 59).toISOString() });
    expect(out).toContain('automatic reply on');
  });
  it('reads names of events', () => {
    expect(readEvents(['task.*,message.sent', 'message.sent'])).toEqual(['task.created', 'task.updated', 'task.completed', 'task.deleted', 'message.sent']);
    expect(readEvents(['*'])).toEqual(EVENTS);
    expect(() => readEvents(['mail'])).toThrow(/Unknown event/);
  });
});

describe('listen', () => {
  const event = { id: 'evt_1', type: 'task.created', timestamp: '2026-12-30T10:00:00.000Z', data: { id: 't1' } };
  const answers = (received: { body: string; headers: Record<string, string> }[]): Record<string, Answer> => ({
    'POST /listeners': () => ({ id: 'l1', events: ['task.created'], accountIds: [], includeObject: false, expiresAt: '' }),
    'GET /listeners/l1/events': () => ({ data: [event], cursor: 'c1' }),
    'DELETE /listeners/l1': () => ({ ok: true }),
    'POST /hook': ({ body }) => { received.push({ body: JSON.stringify(body), headers: {} }); return new Response(null, { status: 204 }); },
  });

  it('passes events on, signed like Mailora signs them', async () => {
    const secret = `whsec_${Buffer.from('0123456789abcdef').toString('base64')}`;
    const { io, calls, out } = fakeIo({ answers: answers([]) });
    const requests: Request[] = [];
    const inner = io.fetch!;
    io.fetch = async (input, init) => {
      if (String(input).includes('localhost')) requests.push(new Request(input, init));
      return inner(input, init);
    };
    expect(await main(io, ['listen', '--events', 'task.*', '--forward-to', 'http://localhost:3000/hook', '--secret', secret, '--count', '1'])).toBe(0);
    expect(out()).toMatch(/task\.created\s+t1 {2}→ 204/);
    expect(await verifyWebhook({ payload: await requests[0]!.text(), headers: requests[0]!.headers, secret })).toEqual(event);
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', path: '/listeners/l1' });
  });
  it('writes one JSON object per line for a script', async () => {
    const { out } = await mailora(['listen', '--json', '--count', '1'], { answers: answers([]) });
    expect(out.trim().split('\n').map((line) => JSON.parse(line))).toEqual([event]);
  });
});

it('finds what is wrong', async () => {
  const update = { 'GET /api/desktop/public-repo': () => ({ cli: null }) };
  const good = await mailora(['doctor', '--json'], { answers: update });
  expect([good.code, JSON.parse(good.out).find(({ name }: { name: string }) => name === 'Access')]).toEqual([0, { name: 'Access', status: 'pass', detail: 'key “My laptop”, from MAILORA_API_KEY' }]);
  const refused = await mailora(['doctor'], { answers: { ...update, 'GET /credentials': () => Response.json({}, { status: 401 }) } });
  expect([refused.code, refused.out]).toEqual([1, expect.stringContaining('✗ Access')]);
  expect((await mailora(['doctor'], { env: { MAILORA_API_KEY: '' }, answers: update })).out).toContain('mailora login');
});
