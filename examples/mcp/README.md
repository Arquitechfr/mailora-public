# Mailora in an AI assistant (MCP)

Mailora has a hosted MCP server. You sign in to Mailora, choose the permissions, and can remove the access at any time in Settings → Developers.

Address: `https://api.mailora.me/mcp`

- **Claude** (web, desktop, mobile): Settings → Connectors → Add custom connector, then paste the address.
- **Claude Code**: `claude mcp add --transport http mailora https://api.mailora.me/mcp`, then `/mcp` to sign in.
- **Any other MCP client** with Streamable HTTP and OAuth:

```json
{
  "mcpServers": {
    "mailora": { "type": "http", "url": "https://api.mailora.me/mcp" }
  }
}
```

For Pass and Drive, which this server never opens, add the [local MCP server](../../cli#ai-assistants-mcp): it decrypts on your computer.

"Draft first" is on by default: the assistant prepares drafts, you send them.
