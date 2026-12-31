import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { apiFor, findCredentials, type Saved } from '../credentials.js';
import { main } from '../main.js';
import { fakeIo, type Answer } from '../test/fakeApi.js';
import { fakeSignIn } from '../test/fakeSignIn.js';
import { KEYS, VirtualTerminal } from '../test/virtualTerminal.js';
import { runSpace } from './app.js';

const KEY = 'mlr_live_abcdefghij';
const VAULT_KEY = `${KEY}.c2VjcmV0`;

describe('signing in, inside the space', () => {
  let folder: string;
  beforeEach(async () => { folder = await mkdtemp(join(tmpdir(), 'mailora-sign-')); });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  const file = () => join(folder, 'credentials.json');
  const saved = () => JSON.parse(readFileSync(file(), 'utf8')) as Saved;
  const tokens = (more: object = {}) => ({ clientId: 'mailora-cli', accessToken: 'access-0', refreshToken: 'refresh-0', expiresAt: Date.now() + 3_600_000, scopes: ['mail:read'], ...more });
  const env = (more: NodeJS.ProcessEnv = {}) => ({ MAILORA_API_KEY: '', MAILORA_CONFIG_DIR: folder, DISPLAY: ':0', SSH_CONNECTION: '', ...more });

  function setup(more: NodeJS.ProcessEnv = {}, answers: Record<string, Answer> = {}) {
    const made = fakeIo({ env: env(more), answers });
    const server = fakeSignIn(made.io.fetch!);
    made.io.fetch = server.fetch;
    return { ...made, server };
  }
  async function open(more: NodeJS.ProcessEnv = {}, answer: 'code' | 'access_denied' = 'code') {
    const terminal = new VirtualTerminal(110, 40);
    const { io, server, calls } = setup(more);
    io.openPage = (address) => {
      server.opened.push(address);
      const { searchParams } = new URL(address);
      void fetch(`${searchParams.get('redirect_uri')}?${answer === 'code' ? 'code=good' : `error=${answer}`}&state=${searchParams.get('state')}`).then((response) => response.text());
    };
    void runSpace(io, terminal);
    await terminal.shows('How do you want to sign in?');
    return { terminal, server, calls, io };
  }

  it('opens the browser, comes back, and shows the day', async () => {
    const { terminal, server } = await open();
    await terminal.type(KEYS.enter);
    await terminal.shows(`with the name of this computer: ${hostname()}`);
    await terminal.shows('ada@mailora.me');
    expect(new URL(server.opened[0]!).searchParams.get('device_name')).toBe(hostname());
    expect(saved()).toMatchObject({ oauth: { clientId: 'mailora-cli', accessToken: 'access-1' } });
    expect(server.bearers).toContain('Bearer access-1');
    if (process.platform !== 'win32') expect(statSync(file()).mode & 0o077).toBe(0);
  });

  it('says when the access is refused, and offers another way', async () => {
    const { terminal } = await open({}, 'access_denied');
    await terminal.type(KEYS.enter);
    await terminal.shows('You refused the access. Nothing was saved.');
    await terminal.shows('How do you want to sign in?');
    expect(existsSync(file())).toBe(false);
  });

  it('over SSH, proposes the code of another device first', async () => {
    const { terminal, server } = await open({ SSH_CONNECTION: '10.0.0.1 22' });
    await terminal.type(KEYS.enter);
    await terminal.shows('Code shown by the page');
    expect(server.opened).toEqual([]);
    expect(terminal.text().replace(/\s/g, '')).toContain('redirect_uri=https%3A%2F%2Fmailora.me%2Foauth%2Fcode');
    await terminal.type(...'bad', KEYS.enter);
    await terminal.shows('This code did not work');
    await terminal.type(KEYS.enter);
    await terminal.shows('Code shown by the page');
    await terminal.type(...'typed-code', KEYS.enter);
    await terminal.shows('ada@mailora.me');
    expect(saved().oauth?.accessToken).toBe('access-1');
  });

  it('accepts an API key as before', async () => {
    const { terminal } = await open();
    await terminal.type(KEYS.down, KEYS.down, KEYS.enter);
    await terminal.shows('API key, created at');
    await terminal.type(...KEY);
    expect(terminal.text()).not.toContain(KEY);
    await terminal.type(KEYS.enter);
    await terminal.shows('Connected. Key: My laptop');
    expect(saved()).toEqual({ apiKey: KEY });
  });

  it('asks for the key of Pass and Drive, and keeps the account', async () => {
    writeFileSync(file(), JSON.stringify({ oauth: tokens() }));
    const terminal = new VirtualTerminal(110, 40);
    void runSpace(setup().io, terminal);
    await terminal.shows('ada@mailora.me');
    await terminal.type(...'/pass');
    await terminal.settle(80);
    await terminal.type(KEYS.enter);
    await terminal.shows('Mailora never has their key');
    await terminal.type(...KEY, KEYS.enter);
    await terminal.shows('This key opens no vault');
    await terminal.type(...'/pass');
    await terminal.settle(80);
    await terminal.type(KEYS.enter);
    await terminal.shows('API key that opens Pass or Drive');
    await terminal.type(...VAULT_KEY, KEYS.enter);
    await terminal.shows('your account stays connected');
    expect(saved()).toMatchObject({ apiKey: VAULT_KEY, oauth: { accessToken: 'access-0' } });
  });

  it('ends the access on Mailora’s side when signing out or replacing it', async () => {
    writeFileSync(file(), JSON.stringify({ oauth: tokens() }));
    const out = setup();
    expect(await main(out.io, ['logout'])).toBe(0);
    expect([out.server.revoked, existsSync(file()), out.err()]).toEqual([['refresh-0'], false, 'Signed out: this computer no longer has access to your account.\n']);

    writeFileSync(file(), JSON.stringify({ oauth: tokens() }));
    const replaced = fakeIo({ env: env(), input: KEY });
    const server = fakeSignIn(replaced.io.fetch!);
    replaced.io.fetch = server.fetch;
    expect(await main(replaced.io, ['login'])).toBe(0);
    expect([server.revoked, saved()]).toEqual([['refresh-0'], { apiKey: KEY }]);
  });

  it('renews an access once, even for several commands at the same time', async () => {
    writeFileSync(file(), JSON.stringify({ oauth: tokens({ expiresAt: Date.now() - 1 }) }));
    const { io, server } = setup();
    const commands = await Promise.all([1, 2, 3].map(async () => apiFor(io, (await findCredentials(io))!)));
    await Promise.all(commands.flatMap((api) => [api.accounts.list(), api.tasks.list()]));
    expect(server.refreshed).toEqual(['refresh-0']);
    expect(new Set(server.bearers)).toEqual(new Set(['Bearer access-1']));
    expect(saved().oauth).toMatchObject({ refreshToken: 'refresh-1' });
    expect(existsSync(`${file()}.lock`)).toBe(false);
  });

  it('says that a sign-in has ended, and why Pass needs a key', async () => {
    writeFileSync(file(), JSON.stringify({ oauth: tokens({ expiresAt: 0, refreshToken: 'dead' }) }));
    const ended = setup();
    expect(await main(ended.io, ['status'])).toBe(1);
    expect(ended.err()).toContain('Your sign-in on this computer has ended');
    writeFileSync(file(), JSON.stringify({ oauth: tokens() }));
    for (const command of [['pass', 'list'], ['mcp']]) {
      const { io, err } = setup();
      expect([await main(io, command), err()]).toEqual([2, expect.stringContaining('mailora login --key')]);
    }
    const { io, out } = setup();
    await main(io, ['status']);
    expect(out()).toContain('Signed in to your account');
  });
});
