import { MailoraError, retryAfterOf } from '../errors.js';

const DEFAULT_BASE_URL = 'https://api.mailora.me/v1';

export interface OAuthOptions {
  /** Default: `https://api.mailora.me/v1`. */
  baseUrl?: string;
  /** Custom `fetch`, for a proxy or tests. */
  fetch?: typeof fetch;
  signal?: AbortSignal;
}

/** What a sign-in gives. Keep it like a password: the refresh token gives new access tokens for weeks. */
export interface OAuthTokens {
  clientId: string;
  accessToken: string;
  refreshToken: string;
  /** End of the access token, in milliseconds since 1970. */
  expiresAt: number;
  /** What the person allowed, maybe less than what was asked. */
  scopes: string[];
}

export interface Server {
  issuer: string;
  /** The API these tokens are for: they open nothing else. */
  resource: string;
  scopes: string[];
  authorize: string;
  token: string;
  revoke: string;
  register: string;
}

const call = (options: OAuthOptions) => options.fetch ?? ((input: Parameters<typeof fetch>[0], init?: RequestInit) => globalThis.fetch(input, init));

/** An answer in JSON, or a `MailoraError` with the OAuth error as its code. */
export async function requestJson(options: OAuthOptions, url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await call(options)(url, { redirect: 'error', ...init, ...(options.signal ? { signal: options.signal } : {}) });
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason;
    throw new MailoraError(error instanceof Error ? error.message : 'Request failed', { status: 0, cause: error });
  }
  const text = await response.text();
  let body: Record<string, unknown> = {};
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    if (response.ok) throw new MailoraError('Unexpected answer of the sign-in server.', { status: response.status, code: 'invalid_response' });
  }
  if (response.ok) return body;
  const code = typeof body.error === 'string' ? body.error : undefined;
  const description = typeof body.error_description === 'string' ? body.error_description : undefined;
  throw new MailoraError(description ?? `HTTP ${response.status}`, { status: response.status, code, retryAfter: retryAfterOf(response) });
}

/** Addresses of the sign-in server, published by the API. None may lead to another site. */
export async function discover(options: OAuthOptions): Promise<Server> {
  const base = new URL(options.baseUrl ?? DEFAULT_BASE_URL);
  const [api, server] = await Promise.all([
    requestJson(options, `${base.origin}/.well-known/oauth-protected-resource/v1`),
    requestJson(options, `${base.origin}/.well-known/oauth-authorization-server/oauth`),
  ]);
  const address = (value: unknown): string => {
    if (typeof value !== 'string' || !URL.canParse(value) || new URL(value).origin !== base.origin) {
      throw new MailoraError('The sign-in server gave an unexpected address.', { status: 0, code: 'invalid_server' });
    }
    return value;
  };
  return {
    issuer: address(server.issuer),
    resource: address(api.resource),
    scopes: Array.isArray(api.scopes_supported) ? api.scopes_supported.map(String) : [],
    authorize: address(server.authorization_endpoint),
    token: address(server.token_endpoint),
    revoke: address(server.revocation_endpoint),
    register: address(server.registration_endpoint),
  };
}

const form = (values: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
  body: new URLSearchParams(values).toString(),
});

/** Asks for tokens. `known` completes an answer that leaves out what did not change. */
export async function requestTokens(options: OAuthOptions, server: Server, values: Record<string, string> & { client_id: string }, known?: OAuthTokens): Promise<OAuthTokens> {
  const body = await requestJson(options, server.token, form({ ...values, resource: server.resource }));
  const refreshToken = typeof body.refresh_token === 'string' ? body.refresh_token : known?.refreshToken;
  if (typeof body.access_token !== 'string' || !refreshToken) {
    throw new MailoraError('Unexpected answer of the sign-in server.', { status: 0, code: 'invalid_response' });
  }
  const lifetime = Number(body.expires_in);
  return {
    clientId: values.client_id,
    accessToken: body.access_token,
    refreshToken,
    expiresAt: Date.now() + (Number.isFinite(lifetime) ? lifetime : 0) * 1000,
    scopes: typeof body.scope === 'string' ? body.scope.split(' ').filter(Boolean) : (known?.scopes ?? []),
  };
}

export const revokeToken = (options: OAuthOptions, server: Server, clientId: string, refreshToken: string): Promise<unknown> =>
  requestJson(options, server.revoke, form({ token: refreshToken, token_type_hint: 'refresh_token', client_id: clientId }));
