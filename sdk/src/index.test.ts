import { afterEach, describe, expect, it, vi } from 'vitest';
import { Mailora, MailoraError } from './index.js';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

function setup(...answers: (Response | Error)[]) {
  const requests: Request[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    const answer = answers.shift();
    if (!answer) throw new Error('unexpected request');
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { requests, mailora: new Mailora({ apiKey: 'mlr_live_x', fetch: fetchMock as typeof fetch }) };
}

const failure = (promise: Promise<unknown>) => promise.then(() => expect.unreachable(), (error: MailoraError) => error);

describe('Mailora client', () => {
  afterEach(() => vi.useRealTimers());

  it('sends the key, path, query and body, and returns the body', async () => {
    const { mailora, requests } = setup(json({ data: [], page: 2 }), json({ id: 'm1' }));
    expect(await mailora.messages.list({ accountId: 'a/1', folder: 'INBOX', page: 2 })).toMatchObject({ page: 2 });
    expect(requests[0]!.url).toBe('https://api.mailora.me/v1/accounts/a%2F1/messages?folder=INBOX&page=2');
    expect(requests[0]!.headers.get('authorization')).toBe('Bearer mlr_live_x');
    await mailora.tasks.create({ title: 'Call back', 'Idempotency-Key': 'task-0001' });
    expect(requests[1]!.method).toBe('POST');
    expect(requests[1]!.headers.get('idempotency-key')).toBe('task-0001');
    expect(await requests[1]!.json()).toEqual({ title: 'Call back' });
  });

  it('turns an API error into a MailoraError', async () => {
    const { mailora } = setup(json({ error: { code: 'errors.message.notFound', message: 'Message introuvable' } }, 404));
    const error = await failure(mailora.messages.get({ messageId: 'x' }));
    expect(error).toBeInstanceOf(MailoraError);
    expect(error).toMatchObject({ status: 404, code: 'errors.message.notFound', message: 'Message introuvable' });
  });

  it('waits for Retry-After on 429, even for a write', async () => {
    vi.useFakeTimers();
    const { mailora, requests } = setup(json({}, 429, { 'retry-after': '3' }), json({ id: 't1' }));
    const done = mailora.tasks.create({ title: 'A' });
    await vi.advanceTimersByTimeAsync(2_900);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(await done).toEqual({ id: 't1' });
    expect(await requests[1]!.json()).toEqual({ title: 'A' });
  });

  it('waits for the end of the minute when the rate limit is reached', async () => {
    vi.useFakeTimers();
    const { mailora, requests } = setup(json({}, 429, { 'retry-after': '60' }), json({ data: [] }));
    const done = mailora.accounts.list();
    await vi.advanceTimersByTimeAsync(60_100);
    expect(await done).toEqual({ data: [] });
    expect(requests).toHaveLength(2);
  });

  it('never repeats a write that may have been executed', async () => {
    const { mailora, requests } = setup(json({}, 502), new Error('socket closed'));
    expect(await failure(mailora.tasks.create({ title: 'A' }))).toMatchObject({ status: 502 });
    expect(await failure(mailora.tasks.create({ title: 'A' }))).toMatchObject({ status: 0, message: 'socket closed' });
    expect(requests).toHaveLength(2);
  });

  it('repeats reads, then gives up', async () => {
    vi.useFakeTimers();
    const { mailora, requests } = setup(new Error('reset'), json({}, 503), json({}, 503));
    const failed = failure(mailora.accounts.list());
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await failed).toMatchObject({ status: 503 });
    expect(requests).toHaveLength(3);
  });

  it('leaves a long wait (daily quota) to the caller', async () => {
    const { mailora, requests } = setup(json({ error: { message: 'Quota' } }, 429, { 'retry-after': '40000' }));
    expect(await failure(mailora.accounts.list())).toMatchObject({ status: 429, retryAfter: 40_000 });
    expect(requests).toHaveLength(1);
  });
});
