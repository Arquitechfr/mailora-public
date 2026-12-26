// Generated from the Mailora apps, which use this same code. Do not edit.
import { VaultCryptoError } from "./aead.js";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const RECOVERY_KEY_BYTES = 32;
export const RECOVERY_KEY_SYMBOLS = Math.ceil((RECOVERY_KEY_BYTES * 8) / 5);

function symbolValue(char: string): number {
  const c = char.toUpperCase();
  if (c === "O") return 0;
  if (c === "I" || c === "L") return 1;
  return ALPHABET.indexOf(c);
}

export function encodeRecoveryKey(bytes: Uint8Array): string {
  if (bytes.length !== RECOVERY_KEY_BYTES) throw new VaultCryptoError("params");
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(buffer >> bits) & 31];
    }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join("-");
}

export function decodeRecoveryKey(input: string): Uint8Array {
  const symbols = input.replace(/[\s-]/g, "");
  if (symbols.length !== RECOVERY_KEY_SYMBOLS) throw new VaultCryptoError("format");
  const out = new Uint8Array(RECOVERY_KEY_BYTES);
  let buffer = 0;
  let bits = 0;
  let o = 0;
  for (const char of symbols) {
    const value = symbolValue(char);
    if (value < 0) throw new VaultCryptoError("format");
    buffer = ((buffer << 5) | value) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      if (o < RECOVERY_KEY_BYTES) out[o++] = (buffer >> bits) & 0xff;
    }
  }

  if ((buffer & ((1 << bits) - 1)) !== 0) throw new VaultCryptoError("format");
  return out;
}

export function isRecoveryKeyShape(input: string): boolean {
  try {
    decodeRecoveryKey(input);
    return true;
  } catch {
    return false;
  }
}
