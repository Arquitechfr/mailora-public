import { describe, expect, it, vi } from 'vitest';
import { Mailora, paginate, signWebhook, verifyWebhook } from './index.js';

type Answer = (request: Request) => Response | Promise<Response>;
function client(answer: Answer) {
  const calls: string[] = [];
  const mailora = new Mailora({
    apiKey: 'mlr_live_abc',
    maxRetries: 0,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const { pathname, search } = new URL(request.url);
      calls.push(`${request.method} ${pathname}${search}`);
      return answer(request);
    },
  });
  return { mailora, calls };
}
const event = (id: string) => ({ id, type: 'task.created', timestamp: '2026-01-01T00:00:00Z', data: { id } });

describe('listen', () => {
  it('confirms what was read, opens a new listener when the first ended, and closes it', async () => {
    const answers = [
      Response.json({ id: 'l1', events: ['task.created'] }, { status: 201 }),
      Response.json({ data: [event('a'), event('b')], cursor: 'c1' }),
      Response.json({ error: { message: 'gone' } }, { status: 404 }),
      Response.json({ id: 'l2', events: ['task.created'] }, { status: 201 }),
      Response.json({ data: [event('c')], cursor: 'c2' }),
      Response.json({ ok: true }),
    ];
    const { mailora, calls } = client(() => answers.shift()!);
    const seen: string[] = [];
    for await (const { id } of mailora.listen({ events: ['task.created'] })) if (seen.push(id) === 3) break;
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(calls).toEqual([
      'POST /v1/listeners', 'GET /v1/listeners/l1/events', 'GET /v1/listeners/l1/events?cursor=c1',
      'POST /v1/listeners', 'GET /v1/listeners/l2/events', 'DELETE /v1/listeners/l2',
    ]);
  });

  it('survives a cut, and stops on a refused key', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const answers: Answer[] = [
      () => { throw new TypeError('fetch failed'); },
      () => Response.json({ error: { message: 'No' } }, { status: 401 }),
    ];
    const { mailora } = client((request) => answers.shift()!(request));
    const lost = vi.fn();
    const reading = mailora.listen({ onReconnect: lost }).next();
    const refused = expect(reading).rejects.toMatchObject({ status: 401 });
    await vi.advanceTimersByTimeAsync(1000);
    await refused;
    expect(lost).toHaveBeenCalledWith(expect.anything(), 1);
    vi.useRealTimers();
  });
});

it('reads every page', async () => {
  const read = vi.fn(async (page: number) => ({ data: [page, page + 0.5], hasMore: page < 3 }));
  const all: number[] = [];
  for await (const item of paginate(read)) all.push(item);
  expect(all).toEqual([1, 1.5, 2, 2.5, 3, 3.5]);
  expect(read).toHaveBeenCalledTimes(3);
});

it('signs like Mailora does', async () => {
  const secret = `whsec_${btoa('0123456789abcdef0123456789abcdef')}`;
  const payload = JSON.stringify(event('a'));
  const headers = await signWebhook({ payload, secret, id: 'evt_1' });
  await expect(verifyWebhook({ payload, headers, secret })).resolves.toMatchObject({ id: 'a' });
});
