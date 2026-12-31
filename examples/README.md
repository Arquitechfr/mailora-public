# Examples

Create an API key in Mailora, Settings → Developers, with only the permissions listed below. Then:

```bash
export MAILORA_API_KEY=mlr_live_...
```

| Example | What it does | Permissions |
| --- | --- | --- |
| [`node/unread.mjs`](node/unread.mjs) | Lists the unread messages of the inbox | `account:read`, `mail:read` |
| [`node/webhook-server.mjs`](node/webhook-server.mjs) | Receives and checks webhooks | none |
| [`node/live-events.mjs`](node/live-events.mjs) | Prints the messages that arrive, live | `mail:read` |
| [`node/pass.mjs`](node/pass.mjs) | Prints a login of Pass as environment variables, decrypted locally | `vaults:read` |
| [`node/drive-backup.mjs`](node/drive-backup.mjs) | Sends a local file to an encrypted Drive folder | `vaults:write` |
| [`node/sign-in-server.mjs`](node/sign-in-server.mjs) | "Sign in with Mailora" on a site with a server | none, see [the guide](../docs/sign-in.md) |
| [`browser/sign-in.html`](browser/sign-in.html) | "Sign in with Mailora" on a page without a server | none |
| [`python/create_task.py`](python/create_task.py) | Creates a task, standard library only | `tasks:write` |
| [`python/live_events.py`](python/live_events.py) | Prints the messages that arrive, live | `mail:read` |
| [`curl/contacts.sh`](curl/contacts.sh) | Lists your contacts | `contacts:read` |
| [`mcp`](mcp) | Connects an AI assistant to Mailora | your choice |

A key with a `vaults:` permission opens only the vaults chosen when it was created, and needs the SDK: it decrypts on your machine.

For the Node.js examples: `cd node && npm install`. For `live_events.py`: install the [Python SDK](../python).
