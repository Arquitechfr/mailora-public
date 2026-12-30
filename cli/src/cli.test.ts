import { readFileSync } from 'node:fs';
import { PassThrough, Readable } from 'node:stream';
import { Mailora } from '@mailora/sdk';
import { describe, expect, it } from 'vitest';
import { operationsOf, parseParams } from './commands/api.js';
import { localName } from './files.js';
import { typedFields } from './items.js';
import type { Io } from './io.js';
import { main } from './main.js';
import { VERSION } from './version.js';

async function mailora(argv: string[], answer: (request: Request) => Response = () => Response.json({ data: [] }), env: NodeJS.ProcessEnv = {}) {
  const [stdout, stderr] = [new PassThrough(), new PassThrough()];
  const requests: Request[] = [];
  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request);
    return answer(request);
  }) as typeof fetch;
  const io = { env: { MAILORA_API_KEY: 'mlr_live_abc', ...env }, stdin: Readable.from([]), stdout, stderr, fetch: fetchMock } as unknown as Io;
  const code = await main(io, argv);
  const read = (stream: PassThrough) => ((stream.read() as Buffer | null) ?? '').toString();
  return { code, out: read(stdout), err: read(stderr), requests };
}

describe('mailora api', () => {
  it('lists the operations of the reference, without the encrypted ones', () => {
    const names = [...operationsOf(new Mailora({ apiKey: 'x' })).keys()];
    const spec = JSON.parse(readFileSync(new URL('../../sdk/openapi.json', import.meta.url), 'utf8')) as { paths: Record<string, Record<string, { operationId?: string }>> };
    const documented = Object.values(spec.paths).flatMap((path) => Object.values(path).flatMap((operation) => operation.operationId ?? []));
    expect(names).toEqual(documented.filter((name) => !name.startsWith('vault')).sort((a, b) => a.localeCompare(b)));
  });

  it('sends text, JSON and path parameters', async () => {
    const { code, requests } = await mailora(['api', 'tasks.create', 'title=Call Ada: 3pm', 'priority:=1']);
    expect(code).toBe(0);
    expect([requests[0]!.method, await requests[0]!.json()]).toEqual(['POST', { title: 'Call Ada: 3pm', priority: 1 }]);
    expect((await mailora(['api', 'contacts.get', 'contactId=c1'])).requests[0]!.url).toMatch(/\/contacts\/c1$/);
  });

  it('explains refusals and wrong parameters', async () => {
    const refused = await mailora(['api', 'accounts.list'], () => Response.json({ error: { message: 'No' } }, { status: 401 }));
    expect([refused.code, refused.err]).toEqual([1, expect.stringContaining('refused this API key')]);
    expect((await mailora(['api', 'nope.list'])).code).toBe(2);
    expect(() => parseParams(['oops'])).toThrow(/name=text/);
    expect(() => parseParams([], '[1]')).toThrow(/JSON object/);
  });

  it('names a missing path parameter instead of calling the API', async () => {
    const { code, err, requests } = await mailora(['api', 'aliases.list']);
    expect([code, err, requests]).toEqual([2, 'Missing parameter “accountId”.\n', []]);
  });

  it('shows the permissions of the key', async () => {
    const key = () => Response.json({ kind: 'apiKey', name: 'Laptop', scopes: ['mail:read', 'tasks:write'], accountIds: null, vaults: false });
    expect((await mailora(['status'], key)).out).toContain('Permissions: mail:read, tasks:write');
    expect(JSON.parse((await mailora(['status', '--json'], key)).out)).toMatchObject({ name: 'Laptop', scopes: ['mail:read', 'tasks:write'] });
  });

  it('reports errors as JSON to a script', async () => {
    const refused = await mailora(['status', '--json'], () => Response.json({ error: { message: 'No', code: 'errors.api.invalidToken' } }, { status: 401 }));
    expect([refused.code, refused.out]).toEqual([1, '']);
    expect(JSON.parse(refused.err)).toEqual({ error: { message: expect.stringContaining('refused this API key'), code: 'errors.api.invalidToken', status: 401 } });
    expect(JSON.parse((await mailora(['nope', '--json'])).err)).toEqual({ error: { message: expect.stringContaining('Unknown command') } });
  });

  it('announces a wait, and says when to come back after the daily quota', async () => {
    const answers = [Response.json({}, { status: 429, headers: { 'retry-after': '3' } }), Response.json({ data: [] })];
    const waited = await mailora(['api', 'accounts.list'], () => answers.shift()!);
    expect([waited.code, waited.err]).toEqual([0, expect.stringContaining('Waiting 3 s')]);
    const quota = await mailora(['api', 'accounts.list'], () => Response.json({ error: { message: 'Daily quota reached.' } }, { status: 429, headers: { 'retry-after': '40000' } }));
    expect(quota.err).toBe('Daily quota reached. Try again in 12 h.\n');
  });

  it('says how to use a proxy when Mailora cannot be reached', async () => {
    const offline = () => { throw new TypeError('fetch failed'); };
    const proxy = { HTTPS_PROXY: 'http://proxy.example:8080' };
    expect((await mailora(['status'], offline)).err).not.toContain('proxy');
    expect((await mailora(['status'], offline, proxy)).err).toContain('NODE_USE_ENV_PROXY=1');
    expect((await mailora(['status'], offline, { ...proxy, NODE_USE_ENV_PROXY: '1' })).err).not.toContain('proxy');
  });
});

describe('safety', () => {
  it('never turns the name of a file into a path or a terminal command', async () => {
    expect(['../a', 'a/b', '..', '', 'a\\b', 'ok.txt'].map(localName)).toEqual(['.._a', 'a_b', '_..', '_', 'a_b', 'ok.txt']);
    const { out } = await mailora(['api', 'accounts.list'], () => Response.json({ data: '\u001b[2J' }));
    expect(out).not.toContain('\u001b');
  });

  it('refuses a key on the command line', async () => {
    expect(await mailora(['login', 'mlr_live_abc'])).toMatchObject({ code: 2 });
  });
});

it('reads typed fields', () => {
  expect(typedFields('login', [['urls', 'a'], ['urls', 'b'], ['username', 'ada']])).toEqual({ urls: ['a', 'b'], username: 'ada' });
  expect(typedFields('totp', [['digits', '8']])).toEqual({ digits: 8 });
  expect(() => typedFields('totp', [['digits', 'x']])).toThrow(/whole number/);
  expect(() => typedFields('note', [['password', 'x']])).toThrow(/custom field/);
});

it('carries one version everywhere', () => {
  const read = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as { version: string };
  expect([read('../package.json').version, read('../../sdk/package.json').version]).toEqual([VERSION, VERSION]);
});
