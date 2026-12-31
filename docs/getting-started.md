# Getting started

To use Mailora in a terminal, go straight to [step 3](#3-install-the-command-line): it signs in with your account.

## 1. Create a key for your program

In Mailora, open **Settings → Developers** and create an API key. You choose:

- its **permissions**: reading mail, sending it, writing in the calendar, and so on. Give only what the program needs;
- the **mailboxes** it can use;
- the **vaults** of Pass and Drive it opens, if any;
- how long it stays valid.

The key is shown once. Keep it out of your code and of your messages.

## 2. Pick a tool

| You want to | Use |
| --- | --- |
| Read your mail, tasks and passwords in a terminal | the [command line](interactive-space.md) |
| Write a shell script or a scheduled job | the [commands](commands.md), with `--json` |
| Build with JavaScript or TypeScript | the [TypeScript SDK](../sdk) |
| Build with Python | the [Python SDK](../python) |
| Automate without code | the [n8n nodes](../n8n) |
| Give secrets to a GitHub workflow | the [GitHub action](../action) |
| Let an AI assistant work for you | the [MCP servers and the skill](ai-assistants.md) |
| Use another language | the [REST API](api.md) and its [OpenAPI description](../sdk/openapi.json) |

## 3. Install the command line

It needs [Node.js](https://nodejs.org) 20.12 or later, 22.19 for the interactive space.

macOS and Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.sh | sh
```

Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.ps1 | iex
```

Both install in your own folder, without administrator rights, after checking that the file is [signed by Mailora](updates.md#what-is-checked). With npm, if you prefer:

```bash
npm install -g https://github.com/Arquitechfr/mailora-public/releases/download/sdk-v0.6.0/mailora-cli-0.6.0.tgz
```

Then:

```bash
mailora
```

It asks how you want to sign in: with your account in the browser, or with an API key. For Pass and Drive you need a key that opens them, and it asks for it when the time comes.

It then [updates itself](updates.md).

## 4. Something is wrong?

```bash
mailora doctor
```

It checks your access, its permissions, the network, the version and the clock, and says what to do. See also [Troubleshooting](troubleshooting.md).
