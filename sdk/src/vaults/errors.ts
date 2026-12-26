export type VaultErrorCode =
  /** The key has no secret part: it does not open Pass or Drive. */
  | 'secret_missing'
  /** The secret part was cut or altered. */
  | 'secret_invalid'
  /** The server presented another owner than the one who created the key. */
  | 'owner_mismatch'
  /** The vault key was renewed. Open Pass once, then try again. */
  | 'vault_locked'
  | 'not_found'
  /** Several vaults or items have this name: use the id. */
  | 'ambiguous'
  | 'invalid_name'
  /** The file is still being uploaded, or its content was altered. */
  | 'content_unavailable';

/** Raised on your machine, before or after the call to the API (see `MailoraError` for the API itself). */
export class VaultError extends Error {
  override readonly name = 'VaultError';
  readonly code: VaultErrorCode;

  constructor(code: VaultErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
