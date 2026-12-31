/** Sign in with a Mailora account instead of an API key. Pass and Drive are never opened this way: only an API key holds their key. */
export { finishSignIn, needsRefresh, oauthSession, refreshTokens, registerClient, signOut, startSignIn } from './signIn.js';
export type { PendingSignIn, StartOptions } from './signIn.js';
export { signIn, type SignInOptions } from './loopback.js';
export type { OAuthOptions, OAuthTokens } from './protocol.js';
