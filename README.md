# Mailora for developers

Everything you need to build with [Mailora](https://mailora.me), the private email, calendar, password and file service hosted in France.

| Folder | Content |
| --- | --- |
| [`sdk`](sdk) | TypeScript SDK, `@mailora/sdk`, with the code that decrypts Pass and Drive |
| [`cli`](cli) | Command line, `mailora`: Pass and Drive in your terminal, secrets for your programs, local MCP server |
| [`n8n`](n8n) | n8n nodes, `n8n-nodes-mailora`: Mailora in your workflows, and a trigger |
| [`examples`](examples) | Small programs in Node.js, Python and curl, and the MCP setup for AI assistants |
| [`sdk/openapi.json`](sdk/openapi.json) | OpenAPI 3.1 description of the API |

Documentation: [mailora.me/developers](https://mailora.me/developers)

## Android apps without Google

The [Releases](../../releases) page holds the Android apps built without any Google service: notifications go through UnifiedPush. They are signed with the same key as the Play Store versions. Each release gives the SHA-256 of its file.

To get updates automatically, add this repository to [Obtainium](https://obtainium.imranr.dev), once per app, with this filter in "Filter Release Titles by Regular Expression":

| App | Filter |
| --- | --- |
| Mailora | `^Mailora [0-9.]+ for Android` |
| Mailora Agenda | `^Mailora Agenda` |
| Mailora Pass | `^Mailora Pass` |
| Mailora Drive | `^Mailora Drive` |

## Feedback

Open an [issue](../../issues) for a bug or an idea about the API, the SDK, the command line, the n8n nodes or the examples. This repository is generated from the main Mailora code, so pull requests are read but applied there.

Found a security problem? Do not open an issue, write to [abuse@mailora.me](mailto:abuse@mailora.me).

## License

The SDK, the command line, the n8n nodes and the examples are under the [MIT license](LICENSE). The Android apps are not open source.
