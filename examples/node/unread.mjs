// Lists the unread messages of the inbox.
// Permissions: account:read, mail:read. Run: node unread.mjs
import { Mailora, MailoraError } from '@mailora/sdk';

const mailora = new Mailora({ apiKey: process.env.MAILORA_API_KEY });

try {
  const { data: accounts } = await mailora.accounts.list();
  for (const account of accounts) {
    const { data: messages } = await mailora.messages.list({ accountId: account.id, folder: 'INBOX', unread: true });
    console.log(`${account.email}: ${messages.length} unread`);
    for (const message of messages) {
      console.log(`  ${message.date}  ${message.from.name ?? message.from.address}  ${message.subject}`);
    }
  }
} catch (error) {
  if (!(error instanceof MailoraError)) throw error;
  console.error(`Mailora: ${error.message} (${error.code ?? error.status})`);
  process.exitCode = 1;
}
