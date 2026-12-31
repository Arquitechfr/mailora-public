import { Mailora } from '@mailora/sdk';
import { MailoraError } from '@mailora/sdk';
import type { Vaults } from '@mailora/sdk/vaults';
import { pickAccount, type Account } from '../accounts.js';
import { apiFor, findCredentials, opensVaults, vaultsFor, type Credentials } from '../credentials.js';
import { openPage } from './system.js';
import { behindIgnoredProxy } from '../errors.js';
import { UsageError, type Io } from '../io.js';
import type { Language } from './language.js';
import type { Ui } from './ui.js';

export const DEVELOPERS_URL = 'https://mailora.me/mail/settings/developers/api-keys';

/** Nothing on this computer opens Mailora yet. */
export class NotConnected extends Error {}

/** What every view shares: the key in use, the open vaults, the way to say things. */
export class Context {
  private credentials: Credentials | null = null;
  private opened: Promise<Vaults> | null = null;
  private main: Promise<Account> | null = null;

  constructor(readonly io: Io, readonly ui: Ui, public language: Language) {}

  /** Answers of the server come in the language of the space. */
  private get localized(): Io {
    const base = this.io.fetch ?? fetch;
    return {
      ...this.io,
      // The panels already say that the space is waiting.
      stderr: Object.assign(Object.create(this.io.stderr) as Io['stderr'], { write: () => true }),
      fetch: (input, init) => {
        const request = new Request(input, init);
        request.headers.set('accept-language', this.language);
        return base(request);
      },
    };
  }

  /** Reads the key again: after /login, /logout, or at the start. */
  async reconnect(): Promise<boolean> {
    await this.close();
    this.credentials = await findCredentials(this.io);
    return this.credentials !== null;
  }
  get connected(): boolean { return this.credentials !== null; }

  private key(): Credentials {
    if (!this.credentials) throw new NotConnected();
    return this.credentials;
  }
  get api(): Mailora { return apiFor(this.localized, this.key()); }
  get opensVaults(): boolean { return this.credentials !== null && opensVaults(this.credentials); }
  /** Signed in with the account, not with a key. */
  get signedIn(): boolean { return Boolean(this.credentials?.oauth); }

  /** Mailbox used to write. */
  account(): Promise<Account> {
    this.main ??= pickAccount(this.api);
    this.main.catch(() => { this.main = null; });
    return this.main;
  }

  /** Opened once, then kept until the space closes. */
  vaults(): Promise<Vaults> {
    this.opened ??= vaultsFor(this.localized, this.key());
    this.opened.catch(() => { this.opened = null; });
    return this.opened;
  }

  async close(): Promise<void> {
    const { opened } = this;
    this.opened = this.main = null;
    (await opened?.catch(() => null))?.close();
  }

  date(iso: string | null | undefined, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }): string {
    if (!iso) return '';
    const day = /^\d{4}-\d{2}-\d{2}$/.test(iso);
    const { timeStyle: _time, ...dayOnly } = options;
    const date = new Date(day ? `${iso}T12:00` : iso);
    return Number.isNaN(date.getTime()) ? iso : new Intl.DateTimeFormat(this.language, day ? dayOnly : options).format(date);
  }

  /** Says what went wrong, in the language of the space. */
  report(error: unknown): void {
    const { t } = this.ui;
    if (error instanceof NotConnected) return this.ui.print(t('notConnected'));
    this.ui.failure(this.explain(error));
  }

  openPage(url: string): void { (this.io.openPage ?? openPage)(url); }

  private explain(error: unknown): string {
    const { t } = this.ui;
    if (!(error instanceof MailoraError)) return error instanceof Error ? error.message : String(error);
    if (error.code === 'sign_in_expired') return t('signInEnded');
    if (error.status === 401) return t('refused');
    if (error.status === 0 && !error.code) return `${t('offline')}${behindIgnoredProxy(this.io) ? ` ${t('proxy')}` : ''}`;
    if (error.status === 429 && error.retryAfter) return t('tooMany', { n: error.retryAfter });
    return error.message;
  }

  /** Runs a step and says its failure instead of ending the view. */
  async attempt<T>(message: string, work: Promise<T> | ((signal: AbortSignal) => Promise<T>)): Promise<T | null> {
    try {
      return await this.ui.busy(message, work);
    } catch (error) {
      this.report(error);
      return null;
    }
  }

  /** A date typed by the person, null when it cannot be read. */
  parse<T>(text: string, read: () => T): T | null {
    try {
      return read();
    } catch (error) {
      if (!(error instanceof UsageError)) throw error;
      this.ui.failure(this.ui.t('notADate', { text }));
      return null;
    }
  }
}
