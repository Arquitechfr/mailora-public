const ORIGIN = 'https://api.mailora.me';

/** The sign-in server, in front of the fake API. Codes `good` and `typed-code` work, the refresh token `dead` does not. */
export function fakeSignIn(api: typeof fetch) {
  const seen = { opened: [] as string[], revoked: [] as string[], refreshed: [] as string[], bearers: [] as (string | null)[] };
  let issued = 0;
  const fetchMock = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    if (pathname === '/.well-known/oauth-protected-resource/v1') return Response.json({ resource: `${ORIGIN}/v1`, scopes_supported: ['mail:read', 'tasks:read'] });
    if (pathname === '/.well-known/oauth-authorization-server/oauth') {
      return Response.json({ issuer: `${ORIGIN}/oauth`, authorization_endpoint: `${ORIGIN}/oauth/auth`, token_endpoint: `${ORIGIN}/oauth/token`, revocation_endpoint: `${ORIGIN}/oauth/token/revocation`, registration_endpoint: `${ORIGIN}/oauth/reg` });
    }
    if (!pathname.startsWith('/oauth/')) {
      seen.bearers.push(request.headers.get('authorization'));
      return api(request);
    }
    const body = new URLSearchParams(await request.text());
    if (pathname === '/oauth/token/revocation') {
      seen.revoked.push(body.get('token')!);
      return new Response(null, { status: 200 });
    }
    const refresh = body.get('refresh_token');
    if (refresh) seen.refreshed.push(refresh);
    if (refresh ? refresh === 'dead' : !['good', 'typed-code'].includes(body.get('code')!)) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    issued += 1;
    return Response.json({ access_token: `access-${issued}`, refresh_token: `refresh-${issued}`, expires_in: 3600, scope: 'mail:read' });
  }) as typeof fetch;
  return { ...seen, fetch: fetchMock };
}
