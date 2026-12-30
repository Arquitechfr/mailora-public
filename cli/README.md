# Mailora command line

[Mailora](https://mailora.me) in your terminal: Pass and Drive decrypted on your machine, secrets for your programs, the whole API, and a local MCP server for your AI assistant.

One file, no dependency to download, Node.js 20.12 or later. Linux, macOS and Windows.

```bash
npm install -g https://github.com/Arquitechfr/mailora-public/releases/download/sdk-v0.4.1/mailora-cli-0.4.1.tgz
mailora login
```

Create the API key in Mailora, Settings → Developers. For Pass and Drive, give it a "Pass and Drive" permission and choose the vaults it opens. `mailora login` keeps it in a file readable by you only. On a server or in CI, set `MAILORA_API_KEY` instead: nothing is written.

## Pass

```bash
mailora pass list staging
mailora pass get "Staging server"                      # secrets stay hidden
mailora pass get "Staging server" --field password     # one value, for a script
mailora pass otp "Staging server"
mailora pass create login "Build server" --field username=ci --generate
mailora pass update "Build server" --field password=-  # read from the standard input
```

Fields depend on the type: `login`, `note`, `card`, `identity`, `totp`, `ssh`, `wifi`, `custom`. A wrong name lists the right ones. `--custom label=value` and `--hidden label=value` add custom fields. Avoid writing a secret in the command itself, your shell keeps a history: use `-`.

## Secrets for a program

```bash
mailora run --env DB_PASSWORD="mailora://Work/Database/password" -- node server.js
```

A reference reads `mailora://Vault/Item/field`, with `%2F` for a slash inside a name and `otp` for a one-time code. It also works in a file, which can then be committed without a secret:

```bash
# .env
DB_PASSWORD="mailora://Work/Database/password"
```

```bash
mailora run --env-file .env -- docker compose up
```

The program receives the values in its environment, never your API key. Its exit code is passed on.

## Drive

```bash
mailora drive ls /Reports
mailora drive put ./reports /Archives      # a file or a whole folder
mailora drive get /Archives/reports ./copy
mailora drive cat /notes.md | grep TODO
```

Sending a file that exists adds a version, the previous one stays in the history. `trash` moves to the trash, nothing is ever deleted for good from here. A download never replaces a local file without `--force`.

## The whole API

```bash
mailora api                                             # every operation
mailora api tasks.create title="Call Ada"
mailora api contacts.list limit:=10
```

`name=text` sends text, `name:=json` a number, a list or an object, `--data` a whole JSON object. Parameters: [API reference](https://mailora.me/developers/api).

## AI assistants (MCP)

Mail, contacts, calendars and tasks go through the [online MCP server](https://mailora.me/developers#mcp). Pass and Drive never do: this local server decrypts them on your computer.

```bash
claude mcp add mailora-vaults -- mailora mcp
```

Any other client:

```json
{
  "mcpServers": {
    "mailora-vaults": { "command": "mailora", "args": ["mcp"] }
  }
}
```

By default the assistant sees names, usernames and websites. Passwords, one-time codes, hidden fields and notes read `[hidden]`, and it can create a strong password without seeing it.

| Option | Effect |
| --- | --- |
| `--read-only` | No tool that changes anything |
| `--folder <folder>` | Copies files between Drive and this local folder, and no other |
| `--reveal-secrets` | Shows secrets and one-time codes to the assistant |

What the assistant reads goes to its provider, files of Drive included. Open only the vaults it needs, with a key made for it.

## Good to know

- `--json` prints data for a script, `--vault <name>` chooses a vault when the key opens several. Errors are then JSON too, on the standard error.
- Behind a proxy, set `NODE_USE_ENV_PROXY=1` next to `HTTPS_PROXY` (Node.js 24 or later).
- Exit codes: 0 done, 1 failed, 2 wrong use.
- “Waiting for their new key” means a vault was renewed after a share or a key was removed: open Pass once on one of your devices.
- `mailora logout` removes the key from this computer. Revoke it in Settings → Developers to end its access.

## License

MIT. The licenses of the bundled packages are in `THIRD-PARTY-LICENSES.txt`.
