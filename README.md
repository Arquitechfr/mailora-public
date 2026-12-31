<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo-light.svg" alt="Mailora" width="320">
  </picture>
</p>

<p align="center">
  <strong>Your mail, calendar, tasks, passwords and files, in your terminal and in your code.</strong><br>
  Command line, TypeScript and Python SDKs, webhooks, AI assistants, n8n, GitHub Actions.
</p>

<p align="center">
  <a href="docs/getting-started.md">Getting started</a> ·
  <a href="docs">Guides</a> ·
  <a href="https://mailora.me/developers/api">API reference</a> ·
  <a href="examples">Examples</a> ·
  <a href="../../releases">Releases</a>
</p>

[Mailora](https://mailora.me) is a private mail, calendar, password and file service, hosted in France. This repository holds everything you need to build with it, and its Android apps without Google.

## Open Mailora in your terminal

```bash
curl -fsSL https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.sh | sh
mailora
```

Sign in with your Mailora account, in your browser, or with an API key.

<p align="center"><img src="assets/space.svg" alt="The Mailora space: unread messages, events and tasks of the day, then the list of commands" width="760"></p>

Type `/` for the commands, or a few words to search everywhere. It reads and writes your mail, plans your day, copies a password, and keeps itself up to date. It speaks six languages.

On Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.ps1 | iex
```

It needs Node.js 22.19 or later. Prefer npm? See [Getting started](docs/getting-started.md).

<table>
<tr>
<td width="50%"><img src="assets/mail.svg" alt="The inbox in the terminal"></td>
<td width="50%"><img src="assets/search.svg" alt="A search across contacts, tasks and mail"></td>
</tr>
</table>

Every screen also exists as a [command](docs/commands.md), for your scripts:

```bash
mailora tasks add "Send the invoice" --due tomorrow --priority high
mailora mail search "from:ada invoice" --json
mailora run --env DB_PASSWORD=mailora://Work/Database/password -- node server.js
```

## What is here

| | |
| --- | --- |
| [**Command line**](cli) | `mailora`: the space above, 22 commands, secrets for your programs, local MCP server |
| [**TypeScript SDK**](sdk) | `@mailora/sdk`: the whole API, typed, with the code that decrypts Pass and Drive |
| [**Python SDK**](python) | `mailora`: the whole API, typed, without any dependency |
| [**GitHub action**](action) | Secrets of a Pass vault for your workflows |
| [**n8n nodes**](n8n) | `n8n-nodes-mailora`: Mailora in your workflows, and a trigger |
| [**Skill for AI agents**](skills/mailora/SKILL.md) | Teaches Claude Code, Codex and others to use the command line safely |
| [**Examples**](examples) | Small programs in Node.js, Python and curl, and the MCP setup |
| [**OpenAPI**](sdk/openapi.json) | Description of the API, for any other language |

## In your code

Create your API key in Mailora, **Settings → Developers**, with only the permissions your program needs. For a program used by other people, let them [sign in with their account](docs/api.md#sign-in-with-an-account) instead.

**TypeScript**, for Node.js, Deno, Bun and edge runtimes:

```bash
npm install https://github.com/Arquitechfr/mailora-public/releases/download/sdk-v0.6.0/mailora-sdk-0.6.0.tgz
```

```ts
import { Mailora } from '@mailora/sdk';

const mailora = new Mailora({ apiKey: process.env.MAILORA_API_KEY! });
await mailora.tasks.create({ title: 'Call the plumber' });
```

**Python**, 3.9 or later:

```bash
pip install "https://github.com/Arquitechfr/mailora-public/archive/refs/tags/sdk-v0.6.0.zip#subdirectory=python"
```

```python
import os
from mailora import Mailora

mailora = Mailora(os.environ["MAILORA_API_KEY"])
mailora.tasks.create(title="Call the plumber")
```

## "Sign in with Mailora" on your site

```html
<script src="https://mailora.me/connect/v1.js" async></script>
<mailora-login client-id="mlrapp_…" redirect-uri="https://example.com/login"></mailora-login>
```

One button, no tracking, and nothing but the identity: people choose to share their name, and can mask their address. [The guide](docs/sign-in.md).

## Work on a webhook without a public address

<p align="center"><img src="assets/listen.svg" alt="Live events passed on, signed, to a local program" width="760"></p>

`mailora listen` receives your events live and passes them on, signed like real webhooks. [How it works](docs/live-events.md).

## Guides

| Start | Build | Understand |
| --- | --- | --- |
| [Getting started](docs/getting-started.md) | [REST API](docs/api.md) | [Pass and Drive: who can read what](docs/pass-and-drive.md) |
| [The interactive space](docs/interactive-space.md) | [Live events and webhooks](docs/live-events.md) | [Updates: what is checked](docs/updates.md) |
| [All commands](docs/commands.md) | [AI assistants](docs/ai-assistants.md) | [Troubleshooting](docs/troubleshooting.md) |

## Your content stays yours

Mailora cannot read Pass and Drive. These tools receive encrypted content and decrypt it on your computer, with the part of the key that is never sent. The code is here to be read: [`sdk/src/vault-core`](sdk/src/vault-core). None of these tools measures how you use it.

## Android apps without Google

The [Releases](../../releases) page holds the Android apps built without any Google service: notifications go through UnifiedPush. Each release gives the SHA-256 of its file.

The four apps are signed with Mailora's own certificate, whose SHA-256 is:

```
5D:4A:F6:DE:62:99:52:5E:26:54:D9:8E:4A:E3:0F:69:D9:78:32:16:CB:59:4A:46:B9:1C:FE:02:BA:C2:B3:58
```

Google Play signs its copies with another key, so Android does not replace one with the other. To switch between the Play Store version and this one, uninstall the app first, then sign in again.

To get updates automatically, add this repository to [Obtainium](https://obtainium.imranr.dev), once per app, with this filter in "Filter Release Titles by Regular Expression":

| App | Filter |
| --- | --- |
| Mailora | `^Mailora [0-9.]+ for Android` |
| Mailora Agenda | `^Mailora Agenda` |
| Mailora Pass | `^Mailora Pass` |
| Mailora Drive | `^Mailora Drive` |

## Feedback

Open an [issue](../../issues) for a bug or an idea about any of these tools. This repository is generated from the main Mailora code, so pull requests are read but applied there.

Found a security problem? Do not open an issue, write to [abuse@mailora.me](mailto:abuse@mailora.me).

## License

The command line, the SDKs, the action, the skill, the n8n nodes and the examples are under the [MIT license](LICENSE). The Android apps are not open source.
