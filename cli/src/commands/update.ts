import { expectArgs, readArgs } from '../args.js';
import { note, printJson, type Io } from '../io.js';
import { failedRecently, install, latestRelease } from '../update/install.js';
import { compareVersions } from '../update/versions.js';
import { VERSION } from '../version.js';

/** Installs the latest version now. `--check` only tells which it is. */
export async function update(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { check: { type: 'boolean' }, background: { type: 'boolean' } });
  expectArgs(positionals);
  const release = await latestRelease(io, 10_000).catch((error: Error) => {
    throw new Error(`Cannot check for updates: ${error.message}.`);
  });
  const newer = release !== null && compareVersions(release.version, VERSION) > 0;
  if (values.check) {
    if (values.json) return printJson(io, { current: VERSION, latest: release?.version ?? null, newer });
    return note(io, newer ? `Mailora ${release.version} is available, this is ${VERSION}. “mailora update” installs it.` : `Mailora ${VERSION} is the latest version.`);
  }
  if (values.background && newer && (!release.autoUpdate || failedRecently(io.env, release))) return;
  if (newer) {
    await install(io, release).catch((error: Error) => {
      throw new Error(`Not updated: ${error.message}. Mailora ${VERSION} still works.`);
    });
  }
  if (values.json) return printJson(io, { previous: VERSION, version: newer ? release.version : VERSION, updated: newer });
  note(io, newer ? `Mailora ${VERSION} → ${release.version}.` : `Mailora ${VERSION} is the latest version.`);
}
