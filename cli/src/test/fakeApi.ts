import { PassThrough, Readable } from 'node:stream';
import type { Io } from '../io.js';

const at = (days: number, hours: number, minutes = 0): string => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
};
const message = (id: string, name: string, subject: string, date: string, more: object = {}) => ({
  id, accountId: 'a1', folder: 'INBOX', subject, from: { name, address: `${name.split(' ')[0]!.toLowerCase()}@example.com` }, to: [{ address: 'ada@mailora.me' }],
  date, snippet: null, seen: true, flagged: false, answered: false, hasAttachments: false, tags: [], webUrl: 'https://mailora.me/mail/m', ...more,
});
const event = (id: string, title: string, start: string, end: string, more: object = {}) => ({
  id, calendarId: '1', title, start, end, allDay: false, description: null, attendees: [], readOnly: false, busy: false, location: null, videoUrl: null, recurring: false, occurrence: null, ...more,
});
const task = (id: string, title: string, due: string | null, more: object = {}) => ({
  id, listId: 'l1', title, notes: null, due, priority: 0, recurrence: null, repeats: false, remindAt: null, completedAt: null, createdAt: at(-1, 9), ...more,
});

/** A small account, always about today. */
export const sample = {
  messages: [
    message('m1', 'Grace Hopper', 'Report for Thursday', at(0, 8, 42), { seen: false, hasAttachments: true }),
    message('m2', 'Linus Pauling', 'Lunch next week?', at(0, 7, 15), { seen: false }),
    message('m3', 'Mary Shelley', 'Chapter 4, second draft', at(-1, 18, 5), { flagged: true }),
    message('m4', 'Alan Turing', 'Invoice 2026-118', at(-1, 11, 30)),
    message('m5', 'Rosalind Franklin', 'Photos of the lab', at(-2, 16, 20), { hasAttachments: true }),
  ],
  events: [event('e1', 'Team meeting', at(0, 14), at(0, 15), { videoUrl: 'https://meet.example.com/team' }), event('e2', 'Dentist', at(1, 9, 30), at(1, 10), { location: '12 rue des Lilas' }), event('e3', 'Train to Lyon', at(3, 8, 4), at(3, 10, 2))],
  tasks: [task('t1', 'Send the invoice', at(0, 18), { priority: 1 }), task('t2', 'Call the plumber', null)],
  contacts: [{ id: 'c1', name: 'Grace Hopper', email: 'grace@example.com', emails: [], phone: '+33 1 23 45 67 89', phones: [], company: 'Navy', jobTitle: null, birthday: null, notes: null, favorite: true, lastContactedAt: null, createdAt: at(-9, 9), updatedAt: at(-9, 9) }],
};

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  language: string | null;
}

export type Answer = (call: Call) => unknown;

const page = (data: unknown[]) => ({ data, page: 1, limit: 50, hasMore: false });

const DEFAULTS: Record<string, Answer> = {
  'GET /credentials': () => ({ kind: 'apiKey', name: 'My laptop', scopes: ['mail:read', 'mail:send', 'calendar:read', 'tasks:write'], accountIds: null, vaults: false }),
  'GET /accounts': () => ({ data: [{ id: 'a1', email: 'ada@mailora.me', displayName: 'Ada', primary: true, shared: false, role: 'owner' }, { id: 'a2', email: 'team@example.com', displayName: null, primary: false, shared: true, role: 'full' }] }),
  'GET /accounts/a1/folders': () => ({ data: [{ path: 'INBOX', name: 'Inbox', specialUse: '\\Inbox', total: 5, unread: 2 }, { path: 'Archive', name: 'Archive', specialUse: '\\Archive', total: 80, unread: 0 }] }),
  'GET /accounts/a1/messages': () => page(sample.messages),
  'GET /messages/search': ({ query }) => page(sample.messages.filter(({ subject }) => subject.toLowerCase().includes(query.get('q')!.toLowerCase()))),
  'GET /messages/m1': () => ({
    ...sample.messages[0], cc: [], replyTo: [], messageId: '<1@example.com>', html: null, truncated: false,
    text: 'Hello Ada,\n\nHere is the report for Thursday. Could you read page 3 before the meeting?\n\nThank you,\nGrace', attachments: [{ part: '2', filename: 'report.pdf', contentType: 'application/pdf', size: 48_213, inline: false }],
  }),
  'POST /messages/batch': ({ body }) => ({ affected: (body as { ids: string[] }).ids.length, failed: [] }),
  'POST /accounts/a1/send': ({ body }) => ({ status: 'sent', messageId: '<2@mailora.me>', accepted: (body as { to: string[] }).to, rejected: [], draftUid: null }),
  'GET /calendars': () => ({ data: [{ id: '1', name: 'Personal', color: '#F05A35', readOnly: false, shared: false }] }),
  'GET /calendars/events': ({ query }) => ({ data: sample.events.filter(({ start }) => start >= query.get('start')! && start < query.get('end')!) }),
  'POST /calendars/1/events': ({ body }) => event('e9', '', '', '', body as object),
  'GET /tasks': () => page(sample.tasks),
  'POST /tasks': ({ body }) => task('t9', '', null, body as object),
  'POST /tasks/t1/complete': () => task('t1', 'Send the invoice', null, { completedAt: at(0, 9) }),
  'GET /contacts': () => page(sample.contacts),
};

/** Answers like the API, and keeps every call. */
export function fakeApi(answers: Record<string, Answer> = {}) {
  const calls: Call[] = [];
  const known = { ...DEFAULTS, ...answers };
  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/v1/, '');
    const text = await request.text();
    const call: Call = { method: request.method, path, query: url.searchParams, body: text ? JSON.parse(text) : null, language: request.headers.get('accept-language') };
    calls.push(call);
    const answer = known[`${call.method} ${path}`];
    if (!answer) return Response.json({ error: { message: `No sample for ${call.method} ${path}`, code: 'errors.notFound' } }, { status: 404 });
    const value = await answer(call);
    return value instanceof Response ? value : Response.json(value);
  }) as typeof fetch;
  return { fetch: fetchMock, calls };
}

export function fakeIo({ env = {}, input = '', tty = false, answers }: { env?: NodeJS.ProcessEnv; input?: string; tty?: boolean; answers?: Record<string, Answer> } = {}) {
  const [stdout, stderr] = [new PassThrough(), new PassThrough()].map((stream) => Object.assign(stream, { isTTY: tty })) as unknown as [PassThrough, PassThrough];
  const api = fakeApi(answers);
  const io = {
    env: { MAILORA_API_KEY: 'mlr_live_abc', MAILORA_CONFIG_DIR: '/nonexistent', MAILORA_DATA_DIR: '/nonexistent', MAILORA_NO_UPDATE: '1', MAILORA_LANG: 'en', ...env },
    stdin: Object.assign(Readable.from(input ? [Buffer.from(input)] : []), { isTTY: tty }), stdout, stderr, fetch: api.fetch,
  } as unknown as Io;
  const read = (stream: PassThrough) => ((stream.read() as Buffer | null) ?? '').toString();
  return { io, calls: api.calls, out: () => read(stdout), err: () => read(stderr) };
}
