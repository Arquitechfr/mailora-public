import { DEFAULT_PASSWORD_OPTIONS, generatePassword, type PasswordOptions } from '../vault-core/vault-crypto/generator.js';
import { webPlatform } from '../vault-core/vault-crypto/web-platform.js';

export type { PasswordOptions } from '../vault-core/vault-crypto/generator.js';

/** Strong random password, same generator as Pass. */
export const createPassword = (options: Partial<PasswordOptions> = {}): string => generatePassword(webPlatform, { ...DEFAULT_PASSWORD_OPTIONS, ...options });
