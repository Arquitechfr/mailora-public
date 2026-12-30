import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** What is known of updates, next to the downloaded versions. */
export interface UpdateState {
  /** Version to run instead of the installed one, when newer. */
  active?: string;
  checkedAt?: string;
  /** Hours between two checks by ordinary commands, chosen by Mailora. */
  checkHours?: number;
  latest?: string;
  last?: { at: string; version: string; ok: boolean; message?: string };
  /** Version the person was already told about. */
  announced?: string;
}

const VERSION_PATTERN = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;
export const isVersion = (text: unknown): text is string => typeof text === 'string' && VERSION_PATTERN.test(text);

/** Positive when `a` is newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number)) as [number[], number[]];
  for (let part = 0; part < 3; part += 1) if (left[part] !== right[part]) return left[part]! - right[part]!;
  return 0;
}

/** Private folder of the downloaded versions. The installed package itself is never touched. */
export function dataFolder(env: NodeJS.ProcessEnv): string {
  if (env.MAILORA_DATA_DIR) return env.MAILORA_DATA_DIR;
  if (process.platform === 'win32' && env.LOCALAPPDATA) return join(env.LOCALAPPDATA, 'Mailora');
  return join(env.XDG_DATA_HOME || join(env.HOME || homedir(), '.local', 'share'), 'mailora');
}
export const versionsFolder = (env: NodeJS.ProcessEnv): string => join(dataFolder(env), 'versions');
export const entryOf = (env: NodeJS.ProcessEnv, version: string): string => join(versionsFolder(env), version, 'dist', 'mailora.mjs');

export function readState(env: NodeJS.ProcessEnv): UpdateState {
  try {
    const state = JSON.parse(readFileSync(join(dataFolder(env), 'update.json'), 'utf8')) as UpdateState;
    return state && typeof state === 'object' ? state : {};
  } catch {
    return {};
  }
}

export function writeState(env: NodeJS.ProcessEnv, changes: Partial<UpdateState>): UpdateState {
  const folder = dataFolder(env);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const state = { ...readState(env), ...changes };
  const temporary = join(folder, `update.json.${process.pid}`);
  writeFileSync(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  renameSync(temporary, join(folder, 'update.json'));
  return state;
}

/** Entry file of the downloaded version to run, when it is newer than ours. */
export function newerEntry(env: NodeJS.ProcessEnv, current: string): { version: string; file: string } | null {
  if (env.MAILORA_NO_UPDATE === '1') return null;
  const { active } = readState(env);
  if (!isVersion(active) || compareVersions(active, current) <= 0) return null;
  const file = entryOf(env, active);
  try {
    const info = statSync(file);
    // `sudo mailora` must not run code that another account can change.
    if (!info.isFile() || (process.getuid && info.uid !== process.getuid())) return null;
    return { version: active, file };
  } catch {
    return null;
  }
}

/** Downloaded versions, newest first. */
export function downloaded(env: NodeJS.ProcessEnv): string[] {
  try {
    return readdirSync(versionsFolder(env)).filter(isVersion).sort((a, b) => compareVersions(b, a));
  } catch {
    return [];
  }
}
