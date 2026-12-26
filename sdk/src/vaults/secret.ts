/**
 * A key opening Pass or Drive reads `mlr_live_….<secret>`. Mailora only knows
 * the part before the dot: the secret decrypts, and stays on your machine.
 */
export function splitApiKey(apiKey: string): { token: string; secret: string | null } {
  const key = apiKey.trim();
  const dot = key.startsWith('mlr_') ? key.indexOf('.') : -1;
  return dot < 0 ? { token: key, secret: null } : { token: key.slice(0, dot), secret: key.slice(dot + 1) || null };
}
