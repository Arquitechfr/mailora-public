# Mailora SDK for TypeScript

Mail, contacts, calendars, tasks, bookings, signed webhooks, and Pass and Drive decrypted on your machine. Fully typed. Its only dependencies are [@noble/curves](https://github.com/paulmillr/noble-curves) and [@noble/hashes](https://github.com/paulmillr/noble-hashes), audited, and loaded only for Pass and Drive. Works in Node.js 20+, Deno, Bun and edge runtimes.

```bash
npm install https://github.com/Arquitechfr/mailora-public/releases/download/sdk-v0.6.0/mailora-sdk-0.6.0.tgz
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

The SDK waits, one minute at most, and retries twice on a rate limit. It retries server and network errors only for reads, or for writes sent with an `Idempotency-Key`, so an email is never sent twice.

```ts
await mailora.messages.send({ accountId, ...message, 'Idempotency-Key': `order-${order.id}` });
```

## Every page of a list

```ts
import { paginate } from '@mailora/sdk';

for await (const contact of paginate((page) => mailora.contacts.list({ page, limit: 100 }))) {
  console.log(contact.email);
}
```

## Live events

Events as they happen, without a public address. It reconnects by itself.

```ts
for await (const event of mailora.listen({ events: ['message.received', 'task.completed'] })) {
  console.log(event.type, event.data.id);
}
```

An event is confirmed when the loop asks for the next one: after a cut, the last one can come again, with the same `id`. Pass a `signal` to end the loop.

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

An event can arrive twice after a network failure. Use `event.id` to ignore the second one. `signWebhook` builds the headers of a call, to test your endpoint.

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

## Sign in with a Mailora account

Instead of an API key, a person can approve your program in their browser. It opens mail, contacts, calendars and tasks, never Pass or Drive, whose key Mailora does not have.

**A program on their computer** (Node.js, Deno, Bun):

```ts
import { Mailora } from '@mailora/sdk';
import { oauthSession, signIn } from '@mailora/sdk/oauth';

const tokens = await signIn({
  name: 'My notes',
  scopes: ['account:read', 'tasks:write'],
  onUrl: (url) => console.log(`Open ${url}`),
});
await save(tokens);

const mailora = new Mailora({ apiKey: oauthSession(tokens, { save }) });
```

`save` is yours: a file readable by the person only, or the keychain. `signIn` registers your program each time it gets a `name`; keep `tokens.clientId` and give it back as `clientId` the next time.

**A web application**, which receives the answer on its own page:

```ts
import { finishSignIn, registerClient, startSignIn } from '@mailora/sdk/oauth';

// Once, then keep it in your configuration.
const clientId = await registerClient({ name: 'My app', redirectUris: ['https://example.com/callback'] });

// Your "Connect Mailora" button. Keep `pending` in the session of the person, then redirect to `pending.url`.
const pending = await startSignIn({ clientId, redirectUri: 'https://example.com/callback', scopes: ['tasks:write'] });

// Your callback page.
const tokens = await finishSignIn(pending, request.url);
```

Access tokens last one hour. `oauthSession` renews them and calls `save` with the new ones. A refresh token works **once**: always save the answer, and never renew the same tokens from two places at the same time, or the whole sign-in ends. A sign-in that has ended throws a `MailoraError` with the code `sign_in_expired`. `signOut(tokens)` ends the access.

## License

MIT
