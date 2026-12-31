import { stat } from 'node:fs/promises';
import { MailoraError } from '@mailora/sdk';
import { expectArgs, readArgs } from '../args.js';
import { apiFor, credentialsPath, findCredentials, opensVaults, vaultsFor } from '../credentials.js';
import { localText } from '../dates.js';
import { behindIgnoredProxy } from '../errors.js';
import { line, printable, printJson, type Io } from '../io.js';
import { latestRelease } from '../update/install.js';
import { compareVersions, dataFolder, readState } from '../update/versions.js';
import { VERSION } from '../version.js';

export interface Check {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

/** The interactive space needs more recent functions of Node.js than the commands. */
export const SPACE_NODE = '22.19.0';
const MAX_CLOCK_DRIFT_MS = 60_000;

async function checkVersion(io: Io): Promise<Check> {
  const latest = await latestRelease(io, 5_000).catch(() => null);
  const { last } = readState(io.env);
  const failed = last && !last.ok ? ` Last update failed on ${localText(last.at)}: ${last.message}.` : '';
  if (!latest) return { name: 'Version', status: 'warn', detail: `${VERSION}. The latest version could not be read.${failed}` };
  if (compareVersions(latest.version, VERSION) > 0) return { name: 'Version', status: 'warn', detail: `${VERSION}, ${latest.version} is available: run “mailora update”.${failed}` };
  return { name: 'Version', status: 'pass', detail: `${VERSION}, the latest` };
}

function checkUpdates({ env }: Io): Check {
  if (env.MAILORA_NO_UPDATE === '1') return { name: 'Updates', status: 'warn', detail: 'Off: MAILORA_NO_UPDATE is set.' };
  const { checkedAt } = readState(env);
  return { name: 'Updates', status: 'pass', detail: `Automatic, ${checkedAt ? `last check ${localText(checkedAt)}` : 'not checked yet'}, in ${dataFolder(env)}` };
}

function checkNode(): Check {
  const { node } = process.versions;
  const recent = compareVersions(node, SPACE_NODE) >= 0;
  return { name: 'Node.js', status: recent ? 'pass' : 'warn', detail: recent ? node : `${node}. The interactive space needs ${SPACE_NODE}, the commands work.` };
}

async function checkFile(io: Io): Promise<Check> {
  const path = credentialsPath(io);
  const info = await stat(path).catch(() => null);
  // Windows protects the folder of the user, not each file.
  const open = info && process.platform !== 'win32' && (info.mode & 0o077) !== 0;
  return open ? { name: 'Saved file', status: 'warn', detail: `Other users of this computer can read ${path}: chmod 600.` } : { name: 'Saved file', status: 'pass', detail: path };
}

async function checkKey(io: Io): Promise<Check[]> {
  const found = await findCredentials(io);
  if (!found) return [{ name: 'Access', status: 'fail', detail: 'Not connected. Run “mailora login”.' }];
  const checks: Check[] = found.source === 'file' ? [await checkFile(io)] : [];
  let clock: number | null = null;
  const watched: Io = { ...io, fetch: async (input, init) => {
    const response = await (io.fetch ?? fetch)(input, init);
    const date = Date.parse(response.headers.get('date') ?? '');
    if (!Number.isNaN(date)) clock = Date.now() - date;
    return response;
  } };
  try {
    const { kind, name, scopes } = await apiFor(watched, found).credentials.get();
    checks.push({ name: 'Access', status: 'pass', detail: kind === 'oauth' ? 'signed in to your account' : `key “${name}”, ${found.source === 'environment' ? 'from MAILORA_API_KEY' : 'saved on this computer'}` }, { name: 'Permissions', status: 'pass', detail: scopes.join(', ') });
    if (opensVaults(found)) {
      const vaults = await vaultsFor(watched, found);
      checks.push(vaults.lockedIds.length > 0
        ? { name: 'Vaults', status: 'warn', detail: `${vaults.lockedIds.length} waiting for a new key: open Pass once on one of your devices.` }
        : { name: 'Vaults', status: 'pass', detail: vaults.list().map((vault) => vault.name).join(', ') || 'none' });
      vaults.close();
    }
  } catch (error) {
    if (error instanceof MailoraError && error.status === 401) checks.push({ name: 'Access', status: 'fail', detail: 'Refused by Mailora: revoked, expired or incomplete. Run “mailora login”.' });
    else if (error instanceof MailoraError && error.status > 0) checks.push({ name: 'Access', status: 'fail', detail: error.message });
    else checks.push({ name: 'Network', status: 'fail', detail: `Cannot reach ${found.baseUrl ?? 'https://api.mailora.me'}.${behindIgnoredProxy(io) ? ' This computer uses a proxy: set NODE_USE_ENV_PROXY=1.' : ''}` });
  }
  if (clock !== null) {
    const wrong = Math.abs(clock) > MAX_CLOCK_DRIFT_MS;
    checks.push({ name: 'Clock', status: wrong ? 'warn' : 'pass', detail: wrong ? `${Math.round(Math.abs(clock) / 1000)} s ${clock > 0 ? 'ahead' : 'late'}: one-time codes will be refused.` : 'on time' });
  }
  return checks;
}

export async function diagnose(io: Io): Promise<Check[]> {
  const [version, key] = await Promise.all([checkVersion(io), checkKey(io)]);
  return [version, checkUpdates(io), checkNode(), ...key];
}

/** Everything that can prevent Mailora from working here. Code 1 when something must be fixed. */
export async function doctor(io: Io, argv: string[]): Promise<number> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const checks = await diagnose(io);
  if (values.json) printJson(io, checks);
  else for (const { name, status, detail } of checks) line(io, `${{ pass: '✓', warn: '!', fail: '✗' }[status]} ${name.padEnd(12)}${printable(detail)}`);
  return checks.some(({ status }) => status === 'fail') ? 1 : 0;
}
