# Pass and Drive

Mailora cannot read what you keep in Pass and Drive: your devices encrypt it before sending it. The tools of this repository follow the same rule. They receive encrypted content and decrypt it on your computer.

## The key has two parts

```
mlr_live_…  .  …
 identifies     decrypts
```

What follows the dot never leaves your computer: the tools remove it before any call. Mailora does not have it, and cannot give it back to you.

The key opens the vaults chosen when it was created, and no other. Shared vaults and team vaults cannot be opened. Prefer a vault kept for your program.

## In the terminal

```bash
mailora pass get "Staging server"                    # secrets stay hidden
mailora pass get "Staging server" --field password   # one value, for a script
mailora pass otp "Staging server"

mailora drive ls /Reports
mailora drive put ./report.pdf /Reports
```

## Secrets for your programs

Replace the values of a `.env` file with references. The file can then be committed:

```bash
# .env
DB_PASSWORD="mailora://Work/Database/password"
```

```bash
mailora run --env-file .env -- docker compose up
```

A reference reads `mailora://Vault/Item/field`, with `%2F` for a slash inside a name and `otp` for a one-time code. The program receives the values, never your API key.

In a GitHub workflow, the [action](../action) does the same.

## In your code

The [TypeScript SDK](../sdk#pass-and-drive) opens the vaults. The code that decrypts is the one of the Mailora apps, in [`sdk/src/vault-core`](../sdk/src/vault-core). In Python, start your program with `mailora run`.

## What to know

- Nothing is ever deleted for good from here: an item goes to the trash, a file gets a new version.
- Revoking a key ends its access at once. What it already copied cannot be taken back.
- "Waiting for their new key" means a vault was renewed after a share or a key was removed. Open Pass once on one of your devices.
- Mailora still sees the size and dates of your content, as with its own apps.
