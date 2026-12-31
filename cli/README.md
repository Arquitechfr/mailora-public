# Mailora command line

[Mailora](https://mailora.me) in your terminal: an interactive space for your mail, calendar, tasks, passwords and files, a command for each of them, secrets for your programs, live events, and a local MCP server for your AI assistant.

![The Mailora space in a terminal](https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/assets/space.svg)

```bash
curl -fsSL https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.sh | sh
```

In Windows PowerShell: `irm https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.ps1 | iex`. With npm:

```bash
npm install -g https://github.com/Arquitechfr/mailora-public/releases/download/sdk-v0.6.0/mailora-cli-0.6.0.tgz
```

One file, no dependency to download. Node.js 20.12 or later, 22.19 for the interactive space. Linux, macOS and Windows.

```bash
mailora
```

## Sign in

The space asks how you want to connect, without leaving it:

- **With your account**: your browser opens, you choose what this computer may do, and it comes back by itself. On a server over SSH, open the address on another device and type the code it shows.
- **With an API key**, created in Settings → Developers.

Pass and Drive always need an API key, even next to an account: Mailora does not have the key of your vaults, so your account alone cannot open them. Give the key a "Pass and Drive" permission and choose its vaults. The space asks for it the first time you open one, or use `mailora login --key`.

What connects you is kept in a file readable by you only. On a server or in CI, set `MAILORA_API_KEY` instead: nothing is written.

It [updates itself](https://github.com/Arquitechfr/mailora-public/blob/main/docs/updates.md) when you open it, and installs only versions signed by Mailora. `MAILORA_NO_UPDATE=1` stops that.

## Mail, calendar, tasks, contacts

```bash
mailora mail list --unread
mailora mail send --to ada@example.com --subject "Report" --text - --attach report.pdf < note.txt
mailora calendar create "Lunch with Ada" --start "tomorrow 12:30" --minutes 90
mailora calendar free --minutes 30 --days 3
mailora tasks add "Send the invoice" --due tomorrow --priority high
mailora contacts list ada
```

There is also `booking`, `alias` and `auto-reply`. Every command, action and option: [list of commands](https://github.com/Arquitechfr/mailora-public/blob/main/docs/commands.md), or `mailora <command> --help`.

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

## Live events and webhooks

```bash
mailora listen --events message.received,task.*
mailora listen --events message.received --forward-to http://localhost:3000/hook
mailora webhooks create https://example.com/hook --events message.received
```

`listen` needs no public address. With `--forward-to`, each event reaches your local program signed like a real webhook.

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

- `mailora doctor` finds what is wrong: access, permissions, network, version, clock.
- `mailora completion <bash|zsh|fish|powershell>` adds completion with the Tab key.
- `--json` prints data for a script, `--vault <name>` chooses a vault when the key opens several. Errors are then JSON too, on the standard error.
- Behind a proxy, set `NODE_USE_ENV_PROXY=1` next to `HTTPS_PROXY` (Node.js 24 or later).
- Exit codes: 0 done, 1 failed, 2 wrong use.
- “Waiting for their new key” means a vault was renewed after a share or a key was removed: open Pass once on one of your devices.
- `mailora logout` disconnects this computer. The access of your account ends at once. An API key is only removed from here: revoke it in Settings → Developers to end it.

## License

MIT. The licenses of the bundled packages are in `THIRD-PARTY-LICENSES.txt`.
