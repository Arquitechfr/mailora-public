# Troubleshooting

Start with `mailora doctor`: it finds most of what follows.

| What you see | What to do |
| --- | --- |
| `mailora: command not found` | Open a new terminal. If you used `install.sh`, add `~/.local/bin` to your `PATH`. |
| The space does not open, only the help | It needs a terminal and Node.js 22.19 or later: `node --version`. |
| “Refused by Mailora: revoked, expired or incomplete” | Copy the whole key again, with the part after the dot, or create another one, then `mailora login`. |
| “Cannot reach Mailora”, behind a company proxy | Set `NODE_USE_ENV_PROXY=1` next to `HTTPS_PROXY` (Node.js 24 or later). |
| A permission is missing | A key keeps the permissions it was created with. Create another one. |
| “Waiting for their new key” | Open Pass once on one of your devices. |
| One-time codes are refused | The clock of your computer is wrong: set it automatically. |
| “Too many requests” | The tools wait up to a minute by themselves. Beyond, the daily limit is reached. |
| An update fails each time | `mailora doctor` gives the reason. The version you have keeps working. |
| Strange characters or no colour in the space | Use a terminal in UTF-8. `NO_COLOR=1` removes the colours. |

## Remove everything

```bash
mailora logout                        # the key
rm -rf ~/.local/share/mailora         # downloaded versions
rm -f ~/.local/bin/mailora            # if you used install.sh
npm uninstall -g @mailora/cli         # if you used npm
```

Then revoke the key in **Settings → Developers**.

Still stuck? Open an [issue](../../../issues), without your key. For your account, [contact us](https://mailora.me/contact).
