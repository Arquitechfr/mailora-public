import type { AccountsListResponse, Mailora } from '@mailora/sdk';
import { UsageError } from './io.js';

export type Account = AccountsListResponse['data'][number];

/** Mailbox by address or id. Without a name, the main one. */
export async function pickAccount(api: Mailora, wanted?: string): Promise<Account> {
  const { data } = await api.accounts.list();
  if (data.length === 0) throw new UsageError('This key opens no mailbox.');
  if (!wanted) return data.find((account) => account.primary) ?? data[0]!;
  const name = wanted.trim().toLowerCase();
  const found = data.find((account) => account.id === wanted || account.email.toLowerCase() === name);
  if (!found) throw new UsageError(`No mailbox “${wanted}”. Mailboxes: ${data.map((account) => account.email).join(', ')}.`);
  return found;
}
