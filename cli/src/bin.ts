#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import type { Io } from './io.js';
import { newerEntry } from './update/versions.js';
import { VERSION } from './version.js';

const io: Io = { env: process.env, stdin: process.stdin, stdout: process.stdout, stderr: process.stderr };
const argv = process.argv.slice(2);
/** Set by the version that hands over: the one it starts neither checks nor hands over again. */
const CHOSEN = Symbol.for('mailora.version.chosen');
/** From there on, a command may have acted: it must not run a second time. */
const STARTED = Symbol.for('mailora.command.started');
const shared = globalThis as { [CHOSEN]?: true; [STARTED]?: true };

/** Runs the newest version on this computer: the installed one, or one that Mailora downloaded since. */
async function handOver(): Promise<boolean> {
  if (shared[CHOSEN]) return false;
  shared[CHOSEN] = true;
  // `mailora` alone opens the interactive space: the moment to update.
  if (argv.length === 0) await (await import('./update/auto.js')).updateAtLaunch(io);
  const newer = newerEntry(process.env, VERSION);
  if (!newer) return false;
  try {
    await import(pathToFileURL(newer.file).href);
    return true;
  } catch (error) {
    if (shared[STARTED]) throw error;
    // Damaged since its download: the installed version still works.
    return false;
  }
}

if (!(await handOver())) {
  // `mailora drive cat … | head` closes the pipe early: nothing to report.
  process.stdout.on('error', (error: NodeJS.ErrnoException) => process.exit(error.code === 'EPIPE' ? 0 : 1));
  const { main } = await import('./main.js');
  shared[STARTED] = true;
  process.exitCode = await main(io, argv);
}
