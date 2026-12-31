import { describe, expect, it } from 'vitest';
import { MailoraError } from '../errors.js';
import { finishSignIn, oauthSession, refreshTokens, signIn, signOut, startSignIn, type OAuthTokens } from './index.js';

const ORIGIN = 'https://api.mailora.me';

/** A sign-in server in memory. */
function fakeServer(overrides: Record<string, unknown> = {}) {
  const requests: { path: string; body: Record<string, string> }[] = [];
  let issued = 0;
  const fetchImpl = (async (input: string, init?: RequestInit) => {
    const { pathname } = new URL(input);
    if (pathname === '/.well-known/oauth-protected-resource/v1') return Response.json({ resource: `${ORIGIN}/v1`, scopes_supported: ['mail:read', 'mail:send'] });
    if (pathname === '/.well-known/oauth-authorization-server/oauth') {
      return Response.json({ issuer: `${ORIGIN}/oauth`, authorization_endpoint: `${ORIGIN}/oauth/auth`, token_endpoint: `${ORIGIN}/oauth/token`, revocation_endpoint: `${ORIGIN}/oauth/token/revocation`, registration_endpoint: `${ORIGIN}/oauth/reg`, ...overrides });
    }
    const raw = String(init?.body ?? '');
    const body = (raw.startsWith('{') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw))) as Record<string, string>;
    requests.push({ path: pathname, body });
    if (pathname === '/oauth/reg') return Response.json({ client_id: 'registered' }, { status: 201 });
    if (pathname === '/oauth/token/revocation') return new Response(null, { status: 200 });
    if (body.refresh_token === 'dead') return Response.json({ error: 'invalid_grant', error_description: 'grant request is invalid' }, { status: 400 });
    issued += 1;
    return Response.json({ access_token: `access-${issued}`, refresh_token: `refresh-${issued}`, expires_in: 3600, scope: 'mail:read' });
  }) as typeof fetch;
  return { fetch: fetchImpl, requests };
}

const tokens = (more: Partial<OAuthTokens> = {}): OAuthTokens => ({ clientId: 'c', accessToken: 'old', refreshToken: 'r0', expiresAt: Date.now() + 3_600_000, scopes: ['mail:read'], ...more });

describe('sign-in', () => {
  it('comes back on this computer, whatever else knocks at the door', async () => {
    const { fetch: fake, requests } = fakeServer();
    let last: Response | undefined;
    const result = await signIn({
      name: 'My tool',
      fetch: fake,
      onUrl: async (address) => {
        const url = new URL(address);
        expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: 'registered', response_type: 'code', scope: 'mail:read mail:send', code_challenge_method: 'S256', resource: `${ORIGIN}/v1` });
        const back = new URL(url.searchParams.get('redirect_uri')!);
        expect(back.hostname).toBe('127.0.0.1');
        expect((await fetch(`${back}?code=evil&state=other`)).status).toBe(404);
        void fetch(`${back}?code=good&state=${url.searchParams.get('state')}&iss=${encodeURIComponent(`${ORIGIN}/oauth`)}`).then((response) => (last = response));
      },
    });
    expect(result).toMatchObject({ clientId: 'registered', accessToken: 'access-1', refreshToken: 'refresh-1', scopes: ['mail:read'] });
    expect(requests.map(({ path }) => path)).toEqual(['/oauth/reg', '/oauth/token']);
    expect(requests[0]!.body).toMatchObject({ application_type: 'native', redirect_uris: ['http://127.0.0.1/callback'] });
    expect(requests[1]!.body).toMatchObject({ code: 'good', resource: `${ORIGIN}/v1` });
    await expect.poll(() => last?.status).toBe(200);
  });

  it('says when the person refuses, and when nobody comes', async () => {
    const { fetch: fake } = fakeServer();
    const refused = signIn({ clientId: 'c', fetch: fake, onUrl: (address) => {
      const { searchParams } = new URL(address);
      void fetch(`${searchParams.get('redirect_uri')}?error=access_denied&state=${searchParams.get('state')}`).then((response) => response.text());
    } });
    await expect(refused).rejects.toMatchObject({ code: 'access_denied' });
    await expect(signIn({ clientId: 'c', fetch: fake, onUrl: () => undefined, timeoutMs: 60 })).rejects.toMatchObject({ code: 'sign_in_timeout' });
    const stop = new AbortController();
    const stopped = signIn({ clientId: 'c', fetch: fake, signal: stop.signal, onUrl: () => stop.abort(new Error('stopped')) });
    await expect(stopped).rejects.toThrow('stopped');
  });

  it('accepts a typed code, refuses the answer of another sign-in', async () => {
    const { fetch: fake, requests } = fakeServer();
    const pending = await startSignIn({ clientId: 'c', redirectUri: 'https://app.example/back', scopes: ['mail:read'], inFragment: true, fetch: fake });
    expect(new URL(pending.url).searchParams.get('response_mode')).toBe('fragment');
    await finishSignIn(pending, ' typed-code ', { fetch: fake });
    expect(requests.at(-1)!.body).toMatchObject({ code: 'typed-code', code_verifier: pending.verifier, redirect_uri: 'https://app.example/back' });
    await finishSignIn(pending, `https://app.example/back#code=x&state=${pending.state}`, { fetch: fake });
    await expect(finishSignIn(pending, 'https://app.example/back?code=x&state=other', { fetch: fake })).rejects.toMatchObject({ code: 'invalid_state' });
    await expect(finishSignIn(pending, `https://app.example/back?code=x&state=${pending.state}&iss=https://evil.example`, { fetch: fake })).rejects.toMatchObject({ code: 'invalid_state' });
  });

  it('never follows an address of another site', async () => {
    const { fetch: fake, requests } = fakeServer({ token_endpoint: 'https://evil.example/token' });
    await expect(refreshTokens(tokens(), { fetch: fake })).rejects.toMatchObject({ code: 'invalid_server' });
    expect(requests).toEqual([]);
  });
});

describe('session', () => {
  it('renews once for simultaneous requests, and saves', async () => {
    const { fetch: fake, requests } = fakeServer();
    const saved: OAuthTokens[] = [];
    const session = oauthSession(tokens({ expiresAt: Date.now() + 5_000 }), { fetch: fake, save: (next) => void saved.push(next) });
    expect(await Promise.all([session(), session(), session()])).toEqual(['access-1', 'access-1', 'access-1']);
    expect(requests.map(({ body }) => body.refresh_token)).toEqual(['r0']);
    expect(saved).toMatchObject([{ refreshToken: 'refresh-1', clientId: 'c' }]);
    expect(await oauthSession(tokens(), { fetch: fake })()).toBe('old');
  });

  it('asks to sign in again when the access ended, and can end it', async () => {
    const { fetch: fake, requests } = fakeServer();
    const ended = refreshTokens(tokens({ refreshToken: 'dead' }), { fetch: fake });
    await expect(ended).rejects.toBeInstanceOf(MailoraError);
    await expect(ended).rejects.toMatchObject({ status: 401, code: 'sign_in_expired' });
    await signOut(tokens(), { fetch: fake });
    expect(requests.at(-1)).toMatchObject({ path: '/oauth/token/revocation', body: { token: 'r0', client_id: 'c' } });
  });
});
