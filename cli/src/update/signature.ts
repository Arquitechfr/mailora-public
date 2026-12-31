import { createPublicKey, verify } from 'node:crypto';

/**
 * Keys that may sign a version, SPKI in base64. The private halves are never
 * on Mailora's servers: a stolen server alone cannot make this program install
 * something else. The second key is kept offline, to replace the first.
 * The same two are in `install.sh`, `install.ps1` and on the server.
 */
export const SIGNING_KEYS: readonly string[] = [
  'MCowBQYDK2VwAyEAcIGseA3Dt9D+bhkA8f2YitLpwtXGb8YtACgaT0cT+PA=',
  'MCowBQYDK2VwAyEAgH5WcJhETJQICQZwEZ9rtU+Lr9C/Q0/0asu+Q9xBFik=',
];

/** What is signed: the version too, so that an old archive cannot pass for a new one. */
export const signedText = (version: string, sha256: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(`mailora-cli ${version} ${sha256}`);

export function isSigned(version: string, sha256: string, signature: string, keys: readonly string[] = SIGNING_KEYS): boolean {
  const bytes = Buffer.from(signature, 'base64');
  return bytes.length === 64 && keys.some((key) => verify(null, signedText(version, sha256), createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), bytes));
}
