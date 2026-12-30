# Mailora SDK for TypeScript

Mail, contacts, calendars, tasks, bookings, signed webhooks, and Pass and Drive decrypted on your machine. Fully typed. Its only dependencies are [@noble/curves](https://github.com/paulmillr/noble-curves) and [@noble/hashes](https://github.com/paulmillr/noble-hashes), audited, and loaded only for Pass and Drive. Works in Node.js 20+, Deno, Bun and edge runtimes.

```bash
npm install https://github.com/Arquitechfr/mailora-public/releases/download/sdk-v0.4.1/mailora-sdk-0.4.1.tgz
```

The archive comes from the [Releases](https://github.com/Arquitechfr/mailora-public/releases) page, with its SHA-256.

## First call

Create an API key in Mailora, Settings → Developers, and keep it on your server.

```ts
import { Mailora } from '@mailora/sdk';

const mailora = new Mailora({ apiKey: process.env.MAILORA_API_KEY! });

const { data: accounts } = await mailora.accounts.list();
const { data: messages } = await mailora.messages.list({
  accountId: accounts[0].id,
  folder: 'INBOX',
});
```

Every operation of the [API reference](https://mailora.me/developers/api) has its method: `messages.send` is `mailora.messages.send()`, `events.create` is `mailora.events.create()`.

## Errors and retries

Methods return the response body and throw a `MailoraError` otherwise.

```ts
import { MailoraError } from '@mailora/sdk';

try {
  await mailora.messages.get({ messageId });
} catch (error) {
  if (error instanceof MailoraError && error.status === 404) return null;
  throw error;
}
```

The SDK waits and retries twice on a rate limit. It retries server and network errors only for reads, or for writes sent with an `Idempotency-Key`, so an email is never sent twice.

```ts
await mailora.messages.send({ accountId, ...message, 'Idempotency-Key': `order-${order.id}` });
```

## Webhooks

`verifyWebhook` checks that a call comes from Mailora and returns its event. Give it the raw body, before any JSON parsing.

```ts
import { verifyWebhook } from '@mailora/sdk/webhooks';

export async function POST(request: Request) {
  const event = await verifyWebhook({
    payload: await request.text(),
    headers: request.headers,
    secret: process.env.MAILORA_WEBHOOK_SECRET!,
  }).catch(() => null);
  if (!event) return new Response('Invalid signature', { status: 400 });

  if (event.type === 'message.received') {
    // event.data.id is the message id
  }
  return new Response(null, { status: 204 });
}
```

An event can arrive twice after a network failure. Use `event.id` to ignore the second one.

## Pass and Drive

Mailora cannot read what you keep in Pass and Drive. The SDK downloads encrypted content and decrypts it on your machine, with the same code as the Mailora apps ([`src/vault-core`](src/vault-core)).

Create an API key with a "Pass and Drive" permission and choose the vaults it opens. The key reads `mlr_live_….<secret>`: only the part before the dot is ever sent, the rest decrypts. Keep the whole key secret, and prefer a vault kept for your program.

```ts
import { oneTimeCode, openVaults } from '@mailora/sdk/vaults';

const vaults = await openVaults({ apiKey: process.env.MAILORA_API_KEY! });

const pass = vaults.pass('Work');
const login = await pass.find('Staging server');
if (login.type === 'login') console.log(login.fields, oneTimeCode(login)?.code);
await pass.create('note', { name: 'Release', notes: 'Shipped today' });

const drive = vaults.drive();
await drive.write('/Reports/today.csv', 'a;b\n1;2\n');
for (const entry of await drive.entriesIn('/Reports')) console.log(entry.path, entry.size);

vaults.close();
```

Good to know:

- `trash` moves to the trash. The API never deletes for good.
- Writing to a path that exists adds a version, the previous one stays in the history.
- Shared vaults and team vaults cannot be opened by an API key.
- After the key of a vault is renewed (a share removed, another key revoked), `VaultError` with the code `vault_locked` means: open Pass once on one of your devices, then try again.
- Mailora still sees the size and dates of your content, as with its own apps.

## OAuth

To act for other Mailora users, use OAuth 2.1 (mail, contacts, calendars and tasks, never Pass or Drive) and pass a function that returns a fresh access token:

```ts
const mailora = new Mailora({ apiKey: () => tokens.getAccessToken(userId) });
```

## License

MIT
