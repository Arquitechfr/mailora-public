import { execFile } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { createTarGzip } from 'nanotar';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { main } from '../main.js';
import { fakeIo } from '../test/fakeApi.js';
import { VERSION } from '../version.js';
import { updateAtLaunch, updatesItself } from './auto.js';
import { signedText } from './signature.js';
import { compareVersions, newerEntry, readState, writeState } from './versions.js';

const script = (version: string) => `if (process.argv[2] === '--version') console.log('${version}'); else console.log('running ${version}', process.argv.slice(2).join(' '));\n`;
type Files = Parameters<typeof createTarGzip>[0];
const packed = (version: string, more: Files = []) => createTarGzip([{ name: 'package/package.json', data: '{}' }, { name: 'package/dist/mailora.mjs', data: script(version) }, ...more]);

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const signingKeys = [publicKey.export({ format: 'der', type: 'spki' }).toString('base64')];
const signatureOf = (version: string, sha256: string) => sign(null, signedText(version, sha256), privateKey).toString('base64');

describe('updates', () => {
  let data: string;
  let installed: string;
  let tools: string;

  beforeAll(async () => {
    tools = await mkdtemp(join(tmpdir(), 'mailora-bin-'));
    installed = join(tools, 'mailora.mjs');
    await build({ entryPoints: { mailora: 'src/bin.ts' }, outdir: tools, outExtension: { '.js': '.mjs' }, bundle: true, splitting: true, platform: 'node', format: 'esm', logLevel: 'error', external: ['@xterm/headless'], banner: { js: "import { createRequire as __r } from 'node:module';\nconst require = __r(import.meta.url);" } });
  });
  afterAll(() => rm(tools, { recursive: true, force: true }));
  beforeEach(async () => { data = await mkdtemp(join(tmpdir(), 'mailora-data-')); });
  afterEach(() => rm(data, { recursive: true, force: true }));

  function released(version: string, archive: Uint8Array, changes: object = {}, options: { tty?: boolean; env?: NodeJS.ProcessEnv } = {}) {
    const cli = { version, url: 'https://github.com/x/mailora-cli.tgz', size: archive.length, sha256: createHash('sha256').update(archive).digest('hex'), autoUpdate: true, checkHours: 6, ...changes };
    const made = fakeIo({ ...options, env: { MAILORA_DATA_DIR: data, MAILORA_NO_UPDATE: '', ...options.env }, answers: { 'GET /api/desktop/public-repo': () => ({ cli: { signature: signatureOf(version, cli.sha256), ...cli } }), 'GET /x/mailora-cli.tgz': () => new Response(archive as Uint8Array<ArrayBuffer>) } });
    made.io.signingKeys = signingKeys;
    return made;
  }
  const start = (...argv: string[]) => promisify(execFile)(process.execPath, [installed, ...argv], { env: { PATH: process.env.PATH, MAILORA_DATA_DIR: data, MAILORA_CONFIG_DIR: data } });

  it('downloads, checks, then hands over at the next start', async () => {
    const { io, calls, err } = released('99.0.0', await packed('99.0.0'));
    expect(await main(io, ['update'])).toBe(0);
    expect(err()).toContain(`${VERSION} → 99.0.0`);
    expect((await stat(join(data, 'versions'))).mode & 0o077).toBe(0);
    expect((await start('status', '--json')).stdout).toBe('running 99.0.0 status --json\n');
    // Nothing about the person leaves with the check.
    expect(calls.map(({ query }) => [...query])).toEqual([[], []]);
  });

  it.each([
    ['another fingerprint', { sha256: '0'.repeat(64) }, []],
    ['a larger archive', { size: 10 }, []],
    ['a file out of its folder', {}, [{ name: 'package/../../evil.mjs', data: 'x' }]],
    ['an unexpected file', {}, [{ name: 'package/.npmrc', data: 'x' }]],
  ])('refuses %s and keeps the current version', async (_name, changes, more) => {
    const { io, err } = released('99.0.0', await packed('99.0.0', more), changes);
    expect(await main(io, ['update'])).toBe(1);
    expect(err()).toContain(`Mailora ${VERSION} still works`);
    expect([readState(io.env).active, readState(io.env).last?.ok, await readdir(join(data, 'versions'))]).toEqual([undefined, false, []]);
    expect((await start('--version')).stdout.trim()).toBe(VERSION);
  });

  it.each([
    ['no signature', undefined, 'not signed'],
    ['the signature of an older version', signatureOf('98.0.0', createHash('sha256').update('x').digest('hex')), 'not the one of Mailora'],
    ['something else', 'not base64!', 'not the one of Mailora'],
  ])('downloads nothing with %s', async (_name, signature, message) => {
    const { io, calls, err } = released('99.0.0', await packed('99.0.0'), { signature });
    expect(await main(io, ['update'])).toBe(1);
    expect([err(), calls.length, readState(io.env).active]).toEqual([expect.stringContaining(message), 1, undefined]);
  });

  it('knows only the keys of Mailora by default', async () => {
    const { io } = released('99.0.0', await packed('99.0.0'));
    delete io.signingKeys;
    expect(await main(io, ['update'])).toBe(1);
    expect(readState(io.env).active).toBeUndefined();
  });

  it('refuses a version that does not start here', async () => {
    const { io } = released('99.0.0', await packed('98.0.0'));
    expect(await main(io, ['update'])).toBe(1);
    expect(readState(io.env)).toMatchObject({ last: { ok: false, message: expect.stringContaining('does not start') } });
  });

  it('updates by itself when the space opens, unless Mailora or the person paused it', async () => {
    const archive = await packed('99.0.0');
    const paused = released('99.0.0', archive, { autoUpdate: false }, { tty: true });
    await updateAtLaunch(paused.io);
    const refused = released('99.0.0', archive, {}, { tty: true, env: { MAILORA_NO_UPDATE: '1' } });
    await updateAtLaunch(refused.io);
    expect([readState(paused.io.env).active, refused.calls]).toEqual([undefined, []]);
    const { io } = released('99.0.0', archive, {}, { tty: true });
    await updateAtLaunch(io);
    expect(newerEntry(io.env, VERSION)?.version).toBe('99.0.0');
  });

  it('stays quiet offline and does not download a broken version again and again', async () => {
    const { io, calls } = released('99.0.0', await packed('98.0.0'), {}, { tty: true });
    await updateAtLaunch(io);
    await updateAtLaunch(io);
    expect(calls.filter(({ path }) => path.endsWith('.tgz'))).toHaveLength(1);
    const offline = fakeIo({ tty: true, env: { MAILORA_NO_UPDATE: '', MAILORA_DATA_DIR: data } });
    offline.io.fetch = () => Promise.reject(new TypeError('fetch failed'));
    await expect(updateAtLaunch(offline.io)).resolves.toBeUndefined();
  });

  it('leaves servers and pipelines alone', () => {
    const check = (env: NodeJS.ProcessEnv, tty: boolean) => updatesItself(fakeIo({ env: { MAILORA_NO_UPDATE: '', ...env }, tty }).io);
    expect([check({}, true), check({}, false), check({ CI: 'true' }, true)]).toEqual([true, false, false]);
  });

  it('never goes back, and survives a damaged folder', async () => {
    const env = { MAILORA_DATA_DIR: data };
    writeState(env, { active: '0.0.1' });
    expect(newerEntry(env, VERSION)).toBeNull();
    writeState(env, { active: '99.0.0' });
    expect(newerEntry(env, VERSION)).toBeNull();
    await writeFile(join(data, 'update.json'), '{oops');
    expect((await start('--version')).stdout.trim()).toBe(VERSION);
  });

  it('keeps the two newest versions', async () => {
    for (const version of ['97.0.0', '98.0.0', '99.0.0']) await main(released(version, await packed(version)).io, ['update']);
    expect((await readdir(join(data, 'versions'))).sort()).toEqual(['98.0.0', '99.0.0']);
  });

  it('falls back when the downloaded version is damaged', async () => {
    const { io } = released('99.0.0', await packed('99.0.0'));
    await main(io, ['update']);
    writeFileSync(newerEntry(io.env, VERSION)!.file, 'not javascript(');
    expect((await start('--version')).stdout.trim()).toBe(VERSION);
    expect(existsSync(installed)).toBe(true);
  });
});

it('orders versions by number', () => {
  expect(['0.10.0', '0.9.9', '1.0.0', '0.10.1'].sort(compareVersions)).toEqual(['0.9.9', '0.10.0', '0.10.1', '1.0.0']);
});
