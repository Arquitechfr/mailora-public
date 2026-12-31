import { hostname } from 'node:os';
import { finishSignIn, signIn, signOut, startSignIn, type OAuthTokens, type PendingSignIn } from '@mailora/sdk/oauth';
import { apiFor, deleteSaved, opensVaults, readSaved, writeSaved } from './credentials.js';
import { UsageError, type Io } from './io.js';
import { alone } from './session.js';

/** Known by the server as the tool of Mailora: nothing to register. Public, it proves nothing by itself. */
const CLIENT_ID = 'mailora-cli';
const SIGN_OUT_TIMEOUT_MS = 5_000;

const options = (io: Io) => ({ ...(io.env.MAILORA_API_URL ? { baseUrl: io.env.MAILORA_API_URL } : {}), ...(io.fetch ? { fetch: io.fetch } : {}) });
const client = () => ({ clientId: CLIENT_ID, deviceName: hostname() });

/** No browser to open here: a server over SSH, or Linux without a screen. */
export function isRemote({ env }: Io): boolean {
  if (env.SSH_CONNECTION || env.SSH_TTY) return true;
  return process.platform === 'linux' && !env.DISPLAY && !env.WAYLAND_DISPLAY && !env.WSL_DISTRO_NAME;
}

/** The browser of this computer comes back by itself. */
export const signInHere = (io: Io, page: { done: string; refused: string }, onUrl: (url: string) => void, signal: AbortSignal): Promise<OAuthTokens> =>
  signIn({ ...options(io), ...client(), page, onUrl, signal });

/** The browser is elsewhere: its page shows a code to type here. */
export const startElsewhere = (io: Io): Promise<PendingSignIn> =>
  startSignIn({ ...options(io), ...client(), redirectUri: `${io.env.MAILORA_WEB_URL || 'https://mailora.me'}/oauth/code`, inFragment: true });
export const finishElsewhere = (io: Io, pending: PendingSignIn, code: string): Promise<OAuthTokens> => finishSignIn(pending, code, options(io));

/** Ends an access on Mailora's side. False when it could not be reached: the access ends by itself later. */
async function end(io: Io, tokens: OAuthTokens | undefined): Promise<boolean> {
  if (!tokens) return true;
  return signOut(tokens, { ...options(io), signal: AbortSignal.timeout(SIGN_OUT_TIMEOUT_MS) }).then(() => true, () => false);
}

const saved = (io: Io) => readSaved(io).catch(() => null);
const baseUrlOf = ({ env }: Io) => env.MAILORA_API_URL || undefined;

/** Keeps the account. A key that opens vaults stays beside it. */
export async function saveAccount(io: Io, oauth: OAuthTokens): Promise<string> {
  const { before, path } = await alone(io, async () => {
    const before = await saved(io);
    return { before, path: await writeSaved(io, { oauth, baseUrl: baseUrlOf(io), ...(before && opensVaults(before) ? { apiKey: before.apiKey } : {}) }) };
  });
  await end(io, before?.oauth);
  return path;
}

/** Checks a key, then keeps it: beside the account when it opens vaults, instead of it otherwise. */
export async function saveKey(io: Io, typed: string): Promise<{ path: string; name: string; besideAccount: boolean }> {
  const apiKey = typed.trim();
  if (!apiKey.startsWith('mlr_')) throw new UsageError('An API key starts with mlr_.');
  const baseUrl = baseUrlOf(io);
  const { name } = await apiFor(io, { apiKey, baseUrl }).credentials.get();
  const { before, path, besideAccount } = await alone(io, async () => {
    const before = await saved(io);
    const besideAccount = Boolean(before?.oauth) && opensVaults({ apiKey });
    return { before, besideAccount, path: await writeSaved(io, { apiKey, baseUrl, ...(besideAccount ? { oauth: before!.oauth } : {}) }) };
  });
  if (!besideAccount) await end(io, before?.oauth);
  return { path, name, besideAccount };
}

export interface SignedOut {
  /** The access of the account ended on Mailora's side. Null: there was none. */
  accountEnded: boolean | null;
  /** A key was removed from here. It still works until it is revoked on the web. */
  hadKey: boolean;
}

export async function forget(io: Io): Promise<SignedOut> {
  const before = await saved(io);
  if (!before) await deleteSaved(io);
  else await alone(io, () => deleteSaved(io));
  const ended = await end(io, before?.oauth);
  return { accountEnded: before?.oauth ? ended : null, hadKey: Boolean(before?.apiKey) };
}
