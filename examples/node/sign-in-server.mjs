// "Sign in with Mailora" with a server, with any OpenID Connect library.
// In Mailora, Settings → Developers → Sign in with Mailora, register a site of
// the kind "With a server", with the return address
// http://localhost:3000/callback, then run:
//   MAILORA_CLIENT_ID=mlrapp_... MAILORA_CLIENT_SECRET=mlrsec_... node sign-in-server.mjs
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import * as oidc from 'openid-client';

const { MAILORA_CLIENT_ID, MAILORA_CLIENT_SECRET, MAILORA_ISSUER = 'https://api.mailora.me/oauth', PORT = '3000' } = process.env;
if (!MAILORA_CLIENT_ID || !MAILORA_CLIENT_SECRET) throw new Error('MAILORA_CLIENT_ID or MAILORA_CLIENT_SECRET is missing');

const site = `http://localhost:${PORT}`;
const issuer = new URL(MAILORA_ISSUER);
const config = await oidc.discovery(issuer, MAILORA_CLIENT_ID, MAILORA_CLIENT_SECRET, undefined, {
  execute: issuer.hostname === 'localhost' ? [oidc.allowInsecureRequests] : [],
});

// In memory for the example. Use your own session store in a real program.
const sessions = new Map();

const escape = (text) => String(text).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const sessionOf = (request) => sessions.get(/(?:^|; )session=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1]);

function open(response, data) {
  const id = randomUUID();
  sessions.set(id, data);
  response.setHeader('Set-Cookie', `session=${id}; Path=/; HttpOnly; SameSite=Lax`);
}

async function handle(request, response) {
  const url = new URL(request.url, site);

  if (url.pathname === '/login/mailora') {
    const verifier = oidc.randomPKCECodeVerifier();
    const state = oidc.randomState();
    open(response, { verifier, state });
    const target = oidc.buildAuthorizationUrl(config, {
      redirect_uri: `${site}/callback`,
      scope: 'openid profile email',
      state,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
    });
    return response.writeHead(302, { Location: target.href }).end();
  }

  if (url.pathname === '/callback') {
    const pending = sessionOf(request);
    if (!pending?.state) return response.writeHead(400).end('Start again from the home page');
    if (url.searchParams.get('error') === 'access_denied') return response.writeHead(302, { Location: '/' }).end();
    const tokens = await oidc.authorizationCodeGrant(config, url, {
      pkceCodeVerifier: pending.verifier,
      expectedState: pending.state,
    });
    // Link the person to an account with `sub`, never with the address, which can change or be masked.
    open(response, { user: tokens.claims() });
    return response.writeHead(302, { Location: '/' }).end();
  }

  const user = sessionOf(request)?.user;
  response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(
    user
      ? `<p>Hello ${escape(user.name ?? user.email ?? user.sub)}</p>`
      : '<script src="https://mailora.me/connect/v1.js" async></script><mailora-login href="/login/mailora"></mailora-login>',
  );
}

createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.warn('Sign-in failed:', error.message);
    response.writeHead(400).end('Sign-in failed');
  });
}).listen(Number(PORT), () => console.log(`Open ${site}`));
