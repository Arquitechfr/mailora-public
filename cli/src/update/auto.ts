import { spawn } from 'node:child_process';
import { note, type Io } from '../io.js';
import { VERSION } from '../version.js';
import { failedRecently, install, latestRelease } from './install.js';
import { compareVersions, readState, writeState } from './versions.js';

const HOUR_MS = 3_600_000;
const CHECK_TIMEOUT_MS = 2_500;
const DOWNLOAD_TIMEOUT_MS = 30_000;

/** Automatic updates are for a person at a terminal. A server or a pipeline keeps the version it was given. */
export const updatesItself = ({ env, stdin, stdout }: Io): boolean => env.MAILORA_NO_UPDATE !== '1' && !env.CI && Boolean(stdin.isTTY && stdout.isTTY);

/** Before the interactive space opens: check, then install, without ever keeping the person out. */
export async function updateAtLaunch(io: Io): Promise<void> {
  if (!updatesItself(io)) return;
  try {
    const release = await latestRelease(io, CHECK_TIMEOUT_MS);
    if (!release?.autoUpdate || compareVersions(release.version, VERSION) <= 0 || release.version === readState(io.env).active || failedRecently(io.env, release)) return;
    io.stderr.write(`Mailora ${VERSION} → ${release.version}…`);
    await install(io, release, DOWNLOAD_TIMEOUT_MS);
    writeState(io.env, { announced: release.version });
    io.stderr.write('\r\u001b[K');
  } catch {
    // Offline, or the download failed: “mailora doctor” tells which.
    io.stderr.write('\r\u001b[K');
  }
}

/** Ordinary commands never wait: a separate process checks from time to time, for the next run. */
export function updateInBackground(io: Io): void {
  if (!updatesItself(io)) return;
  const { checkedAt, checkHours = 6, active, announced } = readState(io.env);
  try {
    if (active === VERSION && announced !== VERSION) {
      writeState(io.env, { announced: VERSION });
      note(io, `Mailora was updated to ${VERSION}.`);
    }
    if (checkedAt && Date.now() - Date.parse(checkedAt) < checkHours * HOUR_MS) return;
    // Written first: two commands in a row start one check.
    writeState(io.env, { checkedAt: new Date().toISOString() });
    const env = { ...io.env };
    delete env.MAILORA_API_KEY;
    const child = spawn(process.execPath, [process.argv[1]!, 'update', '--background'], { env, detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => undefined);
    child.unref();
  } catch {
    // A read-only home folder: no update, the command itself works.
  }
}
