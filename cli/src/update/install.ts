import { execFile } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { parseTarGzip } from 'nanotar';
import type { Io } from '../io.js';
import { isSigned } from './signature.js';
import { downloaded, entryOf, isVersion, readState, versionsFolder, writeState } from './versions.js';

/** The address is Mailora's own, never the one of `MAILORA_API_URL`: it decides which code runs here. */
const MANIFEST_URL = 'https://api.mailora.me/api/desktop/public-repo';
const MAX_ARCHIVE_BYTES = 30 * 1024 * 1024;
const KEPT_VERSIONS = 2;
/** Files of the package. Anything else in an archive is refused. */
const EXPECTED = /^package\/(?:package\.json|README\.md|LICENSE|THIRD-PARTY-LICENSES\.txt|dist\/[\w-]+(?:\.[\w-]+)*\.mjs)$/;

export interface Release {
  version: string;
  url: string;
  size: number;
  sha256: string;
  /** Made outside Mailora's servers, see `signature.ts`. Empty when there is none. */
  signature: string;
  /** False when Mailora pauses automatic updates: only `mailora update` installs then. */
  autoUpdate: boolean;
  checkHours: number;
}

/** Latest published version. Sends nothing about the person, not even the key. */
export async function latestRelease(io: Io, timeoutMs: number): Promise<Release | null> {
  const response = await (io.fetch ?? fetch)(io.env.MAILORA_UPDATE_URL || MANIFEST_URL, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`Mailora answered ${response.status}`);
  const { cli } = (await response.json()) as { cli?: Partial<Release> | null };
  if (!cli) return null;
  const { version, url, size, sha256, signature, autoUpdate = true, checkHours = 6 } = cli;
  if (!isVersion(version) || typeof url !== 'string' || typeof size !== 'number' || !/^[0-9a-f]{64}$/i.test(sha256 ?? '')) throw new Error('unexpected answer');
  writeState(io.env, { checkedAt: new Date().toISOString(), latest: version, checkHours });
  return { version, url, size, sha256: sha256!.toLowerCase(), signature: typeof signature === 'string' ? signature : '', autoUpdate, checkHours };
}

async function fetchArchive(io: Io, { version, url, size, sha256, signature }: Release, timeoutMs: number): Promise<Uint8Array> {
  // Before anything else: whoever gives the address and the fingerprint could be someone else.
  if (!isSigned(version, sha256, signature, io.signingKeys)) throw new Error(signature ? 'its signature is not the one of Mailora' : 'it is not signed by Mailora');
  if (size > MAX_ARCHIVE_BYTES) throw new Error('the archive is too large');
  const response = await (io.fetch ?? fetch)(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok || !response.body) throw new Error(`the download answered ${response.status}`);
  const chunks: Uint8Array[] = [];
  let received = 0;
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    received += chunk.length;
    if (received > size) throw new Error('the archive is larger than announced');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('the archive does not match the fingerprint given by Mailora');
  return bytes;
}

async function unpack(bytes: Uint8Array, folder: string): Promise<void> {
  for (const file of await parseTarGzip(bytes)) {
    if (file.type === 'directory') continue;
    if (file.type !== 'file' || !EXPECTED.test(file.name) || !file.data) throw new Error(`unexpected file in the archive: ${file.name}`);
    const path = join(folder, ...file.name.split('/').slice(1));
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, file.data, { mode: 0o600, flag: 'wx' });
  }
}

/** The new version must start here, with this Node.js, before it replaces the current one. */
async function assertRuns(entry: string, version: string, env: NodeJS.ProcessEnv): Promise<void> {
  const clean: NodeJS.ProcessEnv = { ...env, MAILORA_NO_UPDATE: '1' };
  delete clean.MAILORA_API_KEY;
  const { stdout } = await promisify(execFile)(process.execPath, [entry, '--version'], { env: clean, timeout: 20_000, windowsHide: true }).catch(() => ({ stdout: '' }));
  if (stdout.trim() !== version) throw new Error(`version ${version} does not start with Node.js ${process.versions.node}`);
}

/** Downloads, checks and activates a version. A failure leaves the current one in place. */
export async function install(io: Io, release: Release, timeoutMs = 60_000): Promise<void> {
  const { env } = io;
  const at = new Date().toISOString();
  const target = join(versionsFolder(env), release.version);
  const partial = `${target}.${randomBytes(6).toString('hex')}.part`;
  try {
    if (!downloaded(env).includes(release.version)) {
      await mkdir(partial, { recursive: true, mode: 0o700 });
      await unpack(await fetchArchive(io, release, timeoutMs), partial);
      await assertRuns(join(partial, 'dist', 'mailora.mjs'), release.version, env);
      // Another terminal may have finished first: its copy has the same fingerprint.
      await rename(partial, target).catch((error) => {
        if (!downloaded(env).includes(release.version)) throw error;
      });
    } else {
      await assertRuns(entryOf(env, release.version), release.version, env).catch(async (error) => {
        // Damaged since its download: the next attempt starts from a fresh one.
        await rm(target, { recursive: true, force: true });
        throw error;
      });
    }
    writeState(env, { active: release.version, last: { at, version: release.version, ok: true } });
  } catch (error) {
    writeState(env, { last: { at, version: release.version, ok: false, message: (error as Error).message } });
    throw error;
  } finally {
    await rm(partial, { recursive: true, force: true });
  }
  for (const old of downloaded(env).slice(KEPT_VERSIONS)) await rm(join(versionsFolder(env), old), { recursive: true, force: true }).catch(() => undefined);
}

/** True when this version already failed here not long ago: no new download at each launch. */
export function failedRecently(env: NodeJS.ProcessEnv, { version, checkHours }: Release): boolean {
  const { last } = readState(env);
  return last?.ok === false && last.version === version && Date.now() - Date.parse(last.at) < checkHours * 3_600_000;
}
