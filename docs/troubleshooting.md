# Troubleshooting

Start with `mailora doctor`: it finds most of what follows.

| What you see | What to do |
| --- | --- |
| `mailora: command not found` | Open a new terminal. If you used `install.sh`, add `~/.local/bin` to your `PATH`. |
| The space does not open, only the help | It needs a terminal and Node.js 22.19 or later: `node --version`. |
| “Refused by Mailora: revoked, expired or incomplete” | Copy the whole key again, with the part after the dot, or create another one, then `mailora login`. |
| “Your sign-in on this computer has ended” | It was revoked, or not used for a long time: `mailora`, then sign in again. |
| The browser does not come back to the terminal | Choose “From another device” in `/login`. |
| `/pass` or `/drive` asks for a key | Your account does not open them. Create an API key with a “Pass and Drive” permission. |
| “it is not signed by Mailora” | Do not install that file by hand. Try later, and [tell us](https://mailora.me/contact) if it lasts. |
| “Cannot reach Mailora”, behind a company proxy | Set `NODE_USE_ENV_PROXY=1` next to `HTTPS_PROXY` (Node.js 24 or later). |
| A permission is missing | A key keeps the permissions it was created with. Create another one. |
| “Waiting for their new key” | Open Pass once on one of your devices. |
| One-time codes are refused | The clock of your computer is wrong: set it automatically. |
| “Too many requests” | The tools wait up to a minute by themselves. Beyond, the daily limit is reached. |
| An update fails each time | `mailora doctor` gives the reason. The version you have keeps working. |
| Strange characters or no colour in the space | Use a terminal in UTF-8. `NO_COLOR=1` removes the colours. |

## Remove everything

```bash
mailora logout                        # your access
rm -rf ~/.local/share/mailora         # downloaded versions
rm -f ~/.local/bin/mailora            # if you used install.sh
npm uninstall -g @mailora/cli         # if you used npm
```

If you used an API key, revoke it too in **Settings → Developers**.

Still stuck? Open an [issue](../../../issues), without your key. For your account, [contact us](https://mailora.me/contact).
