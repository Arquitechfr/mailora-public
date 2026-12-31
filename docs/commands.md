# Commands

`mailora` alone opens the [interactive space](interactive-space.md). Followed by a command, it answers and ends, for a script or a quick question.

**Mail and agenda**: [`mail`](#mail), [`calendar`](#calendar), [`tasks`](#tasks), [`contacts`](#contacts), [`booking`](#booking), [`alias`](#alias), [`auto-reply`](#auto-reply)  
**Pass and Drive**: [`pass`](#pass), [`password`](#password), [`drive`](#drive), [`vaults`](#vaults)  
**Developers**: [`run`](#run), [`listen`](#listen), [`webhooks`](#webhooks), [`api`](#api), [`mcp`](#mcp)  
**This computer**: [`login`](#login), [`logout`](#logout), [`status`](#status), [`doctor`](#doctor), [`update`](#update), [`completion`](#completion)

Everywhere:

- `--help` lists the actions and options of a command.
- `--json` prints data for a script. Errors are then JSON too, on the standard error.
- `--vault <name>` chooses a vault when the key opens several.
- A value of `-` is read from the standard input: it stays out of the history of your shell.
- A date reads `2026-12-31`, `"2026-12-31 14:00"`, `today`, `"tomorrow 9:30"`, `+2h` or `+3d`.
- Exit codes: 0 done, 1 failed, 2 wrong use.

## Mail and agenda

### mail

Read, search, send and sort your e-mail.

```bash
mailora mail list --unread
mailora mail send --to ada@example.com --subject "Report" --text - --attach report.pdf < note.txt
```

| Action | |
| --- | --- |
| `list` | Messages of a folder, newest first |
| `search <text>` | Search in every folder |
| `read <id>` | One message |
| `save <id>` | Download its attachments |
| `send` | Write a message |
| `reply <id>` | Answer a message |
| `forward <id>` | Pass it on |
| `mark <read\|unread\|star\|unstar\|archive\|trash\|junk> <id>…` | Sort messages |
| `move <id>…` | Move to another folder |
| `folders` | Folders and unread messages |
| `accounts` | Mailboxes you gave access to |
| `scheduled` | Messages waiting to be sent, --cancel \<id> |

| Option | |
| --- | --- |
| `--account <address>` | Another mailbox than the main one |
| `--folder <path>` | Folder to list or search |
| `--unread` | Only unread messages |
| `--limit <n>` | Rows per page |
| `--page <n>` | Next pages |
| `--to, --cc, --bcc <address>` | Several times, or separated by commas. For “move”, the folder; for “save”, where to write |
| `--subject <text>` | Subject |
| `--text <text>` | Body. “-” reads the standard input |
| `--html <file>` | HTML version of the body |
| `--attach <file>` | Several times if needed |
| `--at <date>` | Send later: "tomorrow 9:00", +2h |
| `--draft` | Keep it as a draft |
| `--all` | Reply to everyone |
| `--mark-read` | Mark as read when reading |
| `--from <address>` | Send from one of your aliases |
| `--part <number>` | One attachment only |

### calendar

Your events and free time.

```bash
mailora calendar create "Lunch with Ada" --start "tomorrow 12:30" --minutes 90
mailora calendar free --minutes 30 --days 3
```

| Action | |
| --- | --- |
| `list` | Events of the next 7 days |
| `create <title>` | New event |
| `update <id>` | Change an event |
| `delete <id>` | Delete an event |
| `free` | Free slots |
| `calendars` | Your calendars |

| Option | |
| --- | --- |
| `--from <date>` | First day: today, 2026-12-31 |
| `--days <n>` | Number of days |
| `--calendar <name>` | One calendar |
| `--start, --end <date>` | "2026-12-31 14:00", or a date alone for whole days |
| `--minutes <n>` | Length, 60 by default |
| `--title <text>` | New title |
| `--location <text>` | Place |
| `--video <address>` | Video call link |
| `--notes <text>` | Description |
| `--day-start, --day-end <hh:mm>` | Working hours for “free” |
| `--weekends` | Weekends too, for “free” |
| `--yes` | Skip the question of “delete” |

### tasks

Your to-do lists.

```bash
mailora tasks add "Send the invoice" --due tomorrow --priority high
```

| Action | |
| --- | --- |
| `list` | Open tasks |
| `add <title>` | New task |
| `update <id>` | Change a task |
| `done <id>…` | Mark as done |
| `reopen <id>…` | Mark as open |
| `delete <id>` | Delete a task |
| `lists` | Your lists, --create \<name> |

| Option | |
| --- | --- |
| `--list <name>` | One list |
| `--today` | Due today or late |
| `--done, --all` | Finished tasks, or every task |
| `--due <date>` | Due date |
| `--priority <level>` | high, medium, low, none |
| `--remind <date>` | Reminder |
| `--notes <text>` | Notes |
| `--title <text>` | New title |
| `--limit <n>` | Rows per page |
| `--page <n>` | Next pages |
| `--yes` | Skip the question of “delete” |

### contacts

Your address book.

```bash
mailora contacts list
```

| Action | |
| --- | --- |
| `list [text]` | Contacts, or those matching a text |
| `get <id>` | One contact |
| `create <email>` | New contact |
| `update <id>` | Change a contact |
| `delete <id>` | Delete a contact |

| Option | |
| --- | --- |
| `--name, --email, --phone <text>` | Main details |
| `--company, --job <text>` | Work |
| `--birthday <date>` | 2026-12-31 |
| `--notes <text>` | Notes |
| `--favorite` | Favourite |
| `--limit <n>` | Rows per page |
| `--page <n>` | Next pages |
| `--yes` | Skip the question of “delete” |

### booking

Online appointments.

```bash
mailora booking list
```

| Action | |
| --- | --- |
| `list` | Upcoming appointments |
| `pages` | Booking pages and their links |
| `open <id>` | Accept appointments |
| `close <id>` | Stop accepting them |

### alias

Extra addresses for your mailbox.

```bash
mailora alias list
```

| Action | |
| --- | --- |
| `list` | Your aliases |
| `create <name>` | New alias |
| `enable <address>` | Turn on |
| `disable <address>` | Turn off |
| `delete <address>` | Delete an alias |

| Option | |
| --- | --- |
| `--account <address>` | Another mailbox than the main one |
| `--note <text>` | What it is for |
| `--private` | Unguessable address |
| `--days <n>` | Expires by itself |
| `--yes` | Skip the question of “delete” |

### auto-reply

Out-of-office reply.

```bash
mailora auto-reply on --subject "Away" --text "Back on Monday." --until 2027-01-04
```

| Option | |
| --- | --- |
| `--account <address>` | Another mailbox than the main one |
| `--subject <text>` | Subject |
| `--text <text>` | Message |
| `--from <date>` | First day |
| `--until <date>` | Last day |

## Pass and Drive

### pass

Your passwords, decrypted on this computer.

```bash
mailora pass get GitHub --field password
mailora pass create login GitHub --field username=ada --generate
```

| Action | |
| --- | --- |
| `list [text]` | Items, or those matching a text |
| `get <item>` | One item, secrets hidden |
| `otp <item>` | Current one-time code |
| `create <type> <name>` | New item |
| `update <item>` | Change an item |
| `trash <item>` | Move to the trash |
| `restore <item>` | Bring it back |

| Option | |
| --- | --- |
| `--field <name>` | With “get”, one value alone. With “create” and “update”, name=value |
| `--reveal` | Show the secrets |
| `--type <type>` | login, card, note… |
| `--trash` | What is in the trash |
| `--generate, --length <n>` | New random password |
| `--custom, --hidden <name=value>` | Your own fields |
| `--tag <name>` | Tag |
| `--notes <text>` | Notes |
| `--name <text>` | New name |

### password

A new random password.

```bash
mailora password
```

| Option | |
| --- | --- |
| `--length <n>` | 8 to 128, 24 by default |
| `--no-symbols` | Letters and digits only |

### drive

Your files, decrypted on this computer.

```bash
mailora drive ls
```

| Action | |
| --- | --- |
| `ls [path]` | Content of a folder |
| `cat <path>` | Write a file to the standard output |
| `get <path> [local]` | Download a file or a folder |
| `put <local>… [path]` | Send files or folders. An existing file gets a new version |
| `mkdir <path>` | New folder |
| `mv <from> <to>` | Move or rename |
| `trash <path>` | Move to the trash |
| `restore <id>` | Bring it back |

| Option | |
| --- | --- |
| `--recursive` | Folders inside too |
| `--trash` | What is in the trash |
| `--force` | Replace the local file |

### vaults

Pass vaults and Drive spaces your key opens.

```bash
mailora vaults
```

## Developers

### run

Run a program with secrets from Pass.

```bash
mailora run --env DATABASE_URL=mailora://Work/Database/url -- node app.js
```

| Option | |
| --- | --- |
| `--env <NAME=value>` | Several times if needed |
| `--env-file <file>` | A .env file with mailora:// references |

### listen

Live events, without a public address.

```bash
mailora listen --events message.received --forward-to http://localhost:3000/hook
```

| Option | |
| --- | --- |
| `--events <names>` | message.received,task.* |
| `--forward-to <address>` | Pass them on, signed, to a local program |
| `--secret <whsec_…>` | Signing secret, a new one by default |
| `--object` | The whole item, not only its id |
| `--account <address>` | One mailbox |
| `--count <n>` | Stop after n events |

### webhooks

Events sent to your server.

```bash
mailora webhooks list
```

| Action | |
| --- | --- |
| `list` | Your webhooks |
| `create <url>` | New webhook, prints its signing secret |
| `test <webhook>` | Send a test event |
| `deliveries <webhook>` | Last calls, --retry \<id> |
| `enable <webhook>` | Turn on |
| `disable <webhook>` | Turn off |
| `secret <webhook>` | Replace the signing secret |
| `delete <webhook>` | Delete a webhook |

| Option | |
| --- | --- |
| `--events <names>` | message.received,task.* |
| `--name <text>` | Name |
| `--account <address>` | One mailbox |
| `--object` | The whole item, not only its id |
| `--limit <n>` | Rows |
| `--yes` | Skip the question |

### api

Any operation of the API.

```bash
mailora api
mailora api messages.search q=invoice limit:=5
```

| Option | |
| --- | --- |
| `--data <json>` | Parameters as one JSON object |
| `--output <file>` | Where to write a file |

### mcp

MCP server for an AI assistant on this computer.

```bash
mailora mcp
```

| Option | |
| --- | --- |
| `--read-only` | Nothing can be changed |
| `--reveal-secrets` | The assistant may read the secrets |
| `--folder <folder>` | Folder it can use for files |

## This computer

### login

Sign in with your account, or save an API key.

```bash
mailora login
```

| Option | |
| --- | --- |
| `--key` | Paste a key without opening the interactive space |

### logout

Sign out and forget the key on this computer.

```bash
mailora logout
```

### status

Account or key in use, and what it opens.

```bash
mailora status
```

### doctor

Find what is wrong: key, network, version, clock.

```bash
mailora doctor
```

### update

Install the latest version now.

```bash
mailora update
```

| Option | |
| --- | --- |
| `--check` | Only tell which it is |

### completion

Tab completion for your shell.

```bash
mailora completion <bash|zsh|fish|powershell>
```

<!-- Written by the program itself: pnpm --filter @mailora/cli captures -->
