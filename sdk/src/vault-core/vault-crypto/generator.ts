// Generated from the Mailora apps, which use this same code. Do not edit.
import type { VaultCryptoPlatform } from "./platform.js";

export interface PasswordOptions {
  mode?: "random" | "passphrase";

  words?: number;
  separator?: string;
  capitalize?: boolean;
  includeNumber?: boolean;
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
  avoidAmbiguous: boolean;
}

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  lower: true,
  upper: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true,
};

export const PASSWORD_LENGTH_MIN = 8;
export const PASSWORD_LENGTH_MAX = 128;

const CLASSES = {
  lower: "abcdefghijklmnopqrstuvwxyz",
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!#$%&*+-=?@^_~.,:;",
} as const;
const AMBIGUOUS = /[Il1O0o]/g;

function randomIndex(platform: VaultCryptoPlatform, max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  for (;;) {
    const bytes = platform.randomBytes(4);
    const value = ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
    if (value < limit) return value % max;
  }
}

export function generatePassword(platform: VaultCryptoPlatform, options: PasswordOptions): string {
  const length = Math.min(PASSWORD_LENGTH_MAX, Math.max(PASSWORD_LENGTH_MIN, Math.round(options.length)));
  const pools = (Object.keys(CLASSES) as (keyof typeof CLASSES)[])
    .filter((k) => options[k])
    .map((k) => (options.avoidAmbiguous ? CLASSES[k].replace(AMBIGUOUS, "") : CLASSES[k]));
  if (pools.length === 0) pools.push(CLASSES.lower);
  const all = pools.join("");
  const chars = pools.map((pool) => pool[randomIndex(platform, pool.length)]!);
  while (chars.length < length) chars.push(all[randomIndex(platform, all.length)]!);

  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(platform, i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join("");
}

export function generatePin(platform: VaultCryptoPlatform, length = 6): string {
  return Array.from({ length: Math.min(12, Math.max(4, length)) }, () => String(randomIndex(platform, 10))).join("");
}

export function passwordEntropyBits(options: PasswordOptions): number {
  const size = (Object.keys(CLASSES) as (keyof typeof CLASSES)[])
    .filter((k) => options[k])
    .reduce((n, k) => n + (options.avoidAmbiguous ? CLASSES[k].replace(AMBIGUOUS, "") : CLASSES[k]).length, 0);
  return Math.round(options.length * Math.log2(Math.max(2, size)));
}
