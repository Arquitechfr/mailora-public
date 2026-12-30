# n8n-nodes-mailora

[Mailora](https://mailora.me) in [n8n](https://n8n.io): mail, contacts, calendars, tasks and booking pages, and Pass and Drive decrypted on your n8n server. Mailora is a private email, calendar, password and file service hosted in France.

## Installation

On your own n8n server, then restart n8n:

```bash
mkdir -p ~/.n8n/nodes && cd ~/.n8n/nodes
npm install --omit=peer https://github.com/Arquitechfr/mailora-public/releases/download/sdk-v0.5.0/n8n-nodes-mailora-0.5.0.tgz
```

In Docker, run the same commands inside the container, with the `/home/node/.n8n` volume. Once the package is on npm, you can also type its name in **Settings → Community nodes**.

## Credentials

1. In Mailora, open Settings → Developers and create an API key. Give it only the permissions your workflows need, and choose its mailboxes.
2. In n8n, create a **Mailora API** credential and paste the key.

For Pass and Drive, give the key a "Pass and Drive" permission and choose the vaults it opens. Such a key has two parts separated by a dot. The first one identifies you. The second one decrypts your vaults inside n8n and is never sent to Mailora.

**Who can read your vaults?** Whoever runs the n8n server holds the whole key. For Pass and Drive, prefer a server you control, and a key limited to the vaults the workflow needs. Revoking the key in Mailora closes the access at once.

## Mailora node

| Resource | Operations |
| --- | --- |
| Message | send, reply, forward, search, read, mark, move, delete, tag, download an attachment |
| Draft, Scheduled Message | write, change, list, cancel |
| Mailbox, Folder, Tag, Alias | list, automatic reply, create |
| Contact | create, read, search, change, delete |
| Calendar, Event | list, create, change, delete, free slots |
| Task, Task List | list, create, complete, change, delete |
| Booking Page | pages and appointments |
| Pass Item | find, create, change, trash, restore, one-time code, generate a password |
| Drive File | upload, download, list, move, trash, create a folder |
| Vault | list what the key opens |

- **Secrets stay hidden.** Pass returns names, usernames and websites. Turn on **Reveal Secrets** to get passwords, card numbers, hidden fields and notes: n8n then keeps them in its execution history. To avoid that, turn off **Save successful production executions** in the settings of the workflow.
- **Nothing is deleted for good** in Pass and Drive: items go to the trash, and a file sent again adds a version.
- **No double sending.** When n8n retries a step, an email already sent is not sent again.
- **Dates without a time zone** are read in the time zone of the workflow.

The node also works as a tool for the AI Agent node. The content it reads then goes to the provider of your AI model.

## Mailora Trigger node

Starts a workflow when a message, a contact, an event, a task or an appointment changes. It creates its webhook in Mailora when you activate the workflow, and deletes it when you deactivate it.

- The API key needs the `webhooks:write` permission, and the read permission of each event.
- Mailora must reach your n8n server over https.
- Every call is checked: one that Mailora did not sign is refused.
- Mailora sends an event again when it gets no answer, so the same one can arrive twice. Compare the `id` field if it matters, for instance with the **Remove Duplicates** node.
- After too many failures Mailora turns the webhook off. Deactivate then activate the workflow to create it again.

## Compatibility

Tested with n8n 2.50. No dependency to download: the Mailora SDK is part of the package, licenses in `THIRD-PARTY-LICENSES.txt`.

## Development

```bash
(cd ../sdk && npm install && npm run build)
npm install
npm test
npm run build
npm run scan    # the official checks of n8n
```

## Resources

- [Mailora for developers](https://mailora.me/developers)
- [n8n community nodes](https://docs.n8n.io/integrations/community-nodes/)

## License

[MIT](LICENSE)
