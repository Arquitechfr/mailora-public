import { MailoraError } from '../errors.js';
import { discover, requestJson, requestTokens, revokeToken, type OAuthOptions, type OAuthTokens, type Server } from './protocol.js';

/** A sign-in the person has not finished yet. Holds a secret: keep it on your side. */
export interface PendingSignIn {
  /** Page to open in the browser of the person. */
  url: string;
  clientId: string;
  redirectUri: string;
  state: string;
  verifier: string;
}

export interface StartOptions extends OAuthOptions {
  clientId: string;
  redirectUri: string;
  /** Permissions asked for. Default: all, and the person unticks what they do not want. */
  scopes?: string[];
  /** Gives the code after `#`, which the browser sends to no server. */
  inFragment?: boolean;
  /** Name of this computer, read for the client of Mailora only. */
  deviceName?: string;
}

const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (): string => base64url(crypto.getRandomValues(new Uint8Array(32)));

/** Registers your application, once. Gives the `clientId` to keep and reuse. */
export async function registerClient({ name, redirectUris, ...options }: OAuthOptions & { name: string; redirectUris: string[] }): Promise<string> {
  const server = await discover(options);
  const local = redirectUris.every((uri) => new URL(uri).protocol !== 'https:');
  const body = await requestJson(options, server.register, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      client_name: name,
      redirect_uris: redirectUris,
      application_type: local ? 'native' : 'web',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });
  if (typeof body.client_id !== 'string') throw new MailoraError('Unexpected answer of the sign-in server.', { status: 0, code: 'invalid_response' });
  return body.client_id;
}

/** Prepares a sign-in, for a web application that receives the answer on its own page. */
export async function startSignIn({ clientId, redirectUri, scopes, inFragment, deviceName, ...options }: StartOptions): Promise<PendingSignIn> {
  const server = await discover(options);
  const [verifier, state] = [random(), random()];
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const url = new URL(server.authorize);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: (scopes ?? server.scopes).join(' '),
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
    resource: server.resource,
    state,
    ...(inFragment ? { response_mode: 'fragment' } : {}),
    ...(deviceName ? { device_name: deviceName } : {}),
  }).toString();
  return { url: url.href, clientId, redirectUri, state, verifier };
}

/** The code of an answer that belongs to this sign-in. */
function codeOf(pending: PendingSignIn, server: Server, answer: string): string {
  if (!URL.canParse(answer)) return answer.trim();
  const url = new URL(answer);
  const values = new URLSearchParams(url.hash.length > 1 ? url.hash.slice(1) : url.search);
  if (values.get('state') !== pending.state || (values.get('iss') ?? server.issuer) !== server.issuer) {
    throw new MailoraError('This answer belongs to another sign-in.', { status: 0, code: 'invalid_state' });
  }
  const error = values.get('error');
  if (error) throw new MailoraError(error === 'access_denied' ? 'The person refused the access.' : (values.get('error_description') ?? error), { status: 0, code: error });
  return values.get('code') ?? '';
}

/** Ends a sign-in. `answer`: the address your page was opened with, or the code alone when the person typed it. */
export async function finishSignIn(pending: PendingSignIn, answer: string, options: OAuthOptions = {}): Promise<OAuthTokens> {
  const server = await discover(options);
  const code = codeOf(pending, server, answer);
  if (!code) throw new MailoraError('The answer holds no code.', { status: 0, code: 'invalid_request' });
  return requestTokens(options, server, {
    grant_type: 'authorization_code', client_id: pending.clientId, redirect_uri: pending.redirectUri, code, code_verifier: pending.verifier,
  });
}

/**
 * New tokens before the old ones end. The old refresh token is dead at once:
 * save the answer, and never run this twice at the same time with one token.
 */
export async function refreshTokens(tokens: OAuthTokens, options: OAuthOptions = {}): Promise<OAuthTokens> {
  const server = await discover(options);
  try {
    return await requestTokens(options, server, { grant_type: 'refresh_token', client_id: tokens.clientId, refresh_token: tokens.refreshToken }, tokens);
  } catch (error) {
    if (!(error instanceof MailoraError) || (error.code !== 'invalid_grant' && error.code !== 'invalid_client')) throw error;
    throw new MailoraError('This sign-in has ended. Sign in again.', { status: 401, code: 'sign_in_expired', cause: error });
  }
}

/** Ends the access on Mailora's side: every token of this sign-in stops working. */
export async function signOut(tokens: Pick<OAuthTokens, 'clientId' | 'refreshToken'>, options: OAuthOptions = {}): Promise<void> {
  await revokeToken(options, await discover(options), tokens.clientId, tokens.refreshToken);
}

const RENEW_BEFORE_MS = 60_000;
export const needsRefresh = ({ expiresAt }: Pick<OAuthTokens, 'expiresAt'>): boolean => expiresAt - Date.now() < RENEW_BEFORE_MS;

/**
 * Gives a valid access token before each request. Pass it as `apiKey`.
 *
 * @example
 * const mailora = new Mailora({ apiKey: oauthSession(tokens, { save: (next) => store(next) }) });
 */
export function oauthSession(tokens: OAuthTokens, { save, ...options }: OAuthOptions & { save?: (tokens: OAuthTokens) => void | Promise<void> } = {}): () => Promise<string> {
  let current = tokens;
  let renewing: Promise<void> | null = null;
  const renew = async () => {
    current = await refreshTokens(current, options);
    await save?.(current);
  };
  return async () => {
    if (needsRefresh(current)) await (renewing ??= renew().finally(() => { renewing = null; }));
    return current.accessToken;
  };
}
