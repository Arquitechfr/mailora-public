// Generated from the Mailora apps, which use this same code. Do not edit.
export interface KdfParams {
  alg: "argon2id";

  m: number;

  t: number;

  p: number;

  salt: string;
}

export interface VaultCryptoPlatform {
  randomBytes(length: number): Uint8Array;

  argon2id(
    password: Uint8Array,
    salt: Uint8Array,
    params: Omit<KdfParams, "alg" | "salt">,
    length: number,
    onProgress?: (fraction: number) => void,
  ): Promise<Uint8Array>;
  subtle: SubtleCrypto;
}

export const DEFAULT_KDF = { m: 64 * 1024, t: 3, p: 4 } as const;

export const MIN_KDF = { m: 19 * 1024, t: 2, p: 1 } as const;

export const LINK_KDF = { m: 19 * 1024, t: 2, p: 1 } as const;

export function assertKdfParams(params: Pick<KdfParams, "m" | "t" | "p">): void {
  const { m, t, p } = params;
  const ok =
    Number.isInteger(m) && Number.isInteger(t) && Number.isInteger(p) &&
    m >= MIN_KDF.m && m <= 1024 * 1024 && t >= MIN_KDF.t && t <= 20 && p >= 1 && p <= 16;
  if (!ok) throw new Error("vault-crypto: KDF parameters out of bounds");
}

export function webRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);

  for (let offset = 0; offset < length; offset += 65_536) {
    globalThis.crypto.getRandomValues(out.subarray(offset, Math.min(length, offset + 65_536)));
  }
  return out;
}
