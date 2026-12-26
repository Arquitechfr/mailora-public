// Generated from the Mailora apps, which use this same code. Do not edit.
import { argon2idAsync } from "@noble/hashes/argon2.js";
import { webRandomBytes, type VaultCryptoPlatform } from "./platform.js";

export const webPlatform: VaultCryptoPlatform = {
  randomBytes: webRandomBytes,
  get subtle() {
    return globalThis.crypto.subtle;
  },
  argon2id: (password, salt, params, length, onProgress) =>
    argon2idAsync(password, salt, { m: params.m, t: params.t, p: params.p, dkLen: length, asyncTick: 20, onProgress }),
};
