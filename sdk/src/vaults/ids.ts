/** Same shape as the ids of the API: 24 hexadecimal characters starting with the date. */
export function newId(): string {
  const random = crypto.getRandomValues(new Uint8Array(8));
  const seconds = Math.floor(Date.now() / 1000).toString(16).padStart(8, '0');
  return seconds + Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
