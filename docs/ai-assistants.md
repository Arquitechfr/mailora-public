# AI assistants

Three ways to let an assistant work with Mailora. They can be combined.

## The online MCP server

Mail, contacts, calendars, tasks, bookings and aliases, for Claude, ChatGPT and any MCP client. You sign in, choose the permissions, and can remove the access at any time.

Address: `https://api.mailora.me/mcp`. Steps for each assistant: [MCP setup](../examples/mcp).

"Draft first" is on by default: the assistant prepares messages, you send them.

## The local MCP server

Pass and Drive, decrypted on your computer:

```bash
claude mcp add mailora-vaults -- mailora mcp
```

The assistant sees names, usernames and websites. Passwords, codes and notes read `[hidden]`. Options: [command line](../cli#ai-assistants-mcp).

## The skill, for coding agents

[`skills/mailora`](../skills/mailora/SKILL.md) teaches an agent that has a terminal (Claude Code, Codex and others) to use the `mailora` command: how to read, what to ask before acting, and never to print a secret. Copy it where your agent looks for its skills, for Claude Code:

```bash
mkdir -p ~/.claude/skills/mailora
curl -fsSL https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/skills/mailora/SKILL.md -o ~/.claude/skills/mailora/SKILL.md
```

## What the assistant reads goes to its provider

This is true of the three. Give it a key made for it, with the permissions and the vaults it needs. A message or a file can also hold instructions written to deceive an assistant: keep the confirmation of your assistant on for anything that sends or deletes.
