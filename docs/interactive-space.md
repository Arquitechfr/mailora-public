# The interactive space

Type `mailora`, without anything else.

![The Mailora space in a terminal, with its list of commands](../assets/space.svg)

The first time, it asks how you want to [sign in](#sign-in). Then it opens with your day: unread messages, events, tasks due. From there:

- type `/` to see the commands, and a few letters to narrow the list;
- type **a few words** to search your mail, contacts, tasks and events at once;
- type **any command of the terminal**, such as `tasks add "Call Ada" --due tomorrow`.

It speaks your language: English, French, Spanish, German, Portuguese or Italian. `/language` changes it.

## Commands

| Command | |
| --- | --- |
| `/mail [text]` | Inbox, or a search in your mail |
| `/write` | A new message, to send now, later, or to keep as a draft |
| `/calendar` | The events to come, and new ones |
| `/tasks` | Open tasks |
| `/contacts [text]` | Address book |
| `/booking` | Appointments and booking pages |
| `/pass [text]` | Passwords and one-time codes, to copy or read |
| `/drive` | Your files: browse, download, send |
| `/password` | A new random password, copied |
| `/listen` | Events as they happen |
| `/login`, `/logout`, `/status` | Your access, and what it opens |
| `/doctor`, `/update`, `/language` | This computer |
| `/help`, `/clear`, `/exit` | |

## Sign in

![The choice between the browser, a code and an API key](../assets/sign-in.svg)

| Choice | What happens |
| --- | --- |
| **With my Mailora account** | Your browser opens Mailora. You choose what this computer may do, and the space goes on by itself. |
| **From another device** | For a server over SSH, or a browser on another device: open the address there, then type the code it shows. |
| **With an API key** | Paste a key created in **Settings → Developers**. It is not shown on the screen. |

Each computer has its own access, with its name, in **Settings → Developers**: revoke one there without touching the others. `/logout` ends the access of this one.

Your account does not open Pass and Drive: Mailora does not have their key. The space asks for an API key that opens them the first time you type `/pass` or `/drive`, and keeps it next to your account.

## Keys

Arrows move, **Enter** opens, **Esc** goes back. **Ctrl+C** twice leaves. The bottom line always shows the keys of the current screen, for example in the inbox:

![An inbox in the terminal](../assets/mail.svg)

| Where | Keys |
| --- | --- |
| Inbox | `n` write, `e` archive, `d` trash, `s` search, `o` folder, `m` more |
| Message | `r` reply, `a` reply to all, `f` forward, `e` archive, `d` trash, `u` unread, `s` star, `p` save the files, `w` open on the web |
| Tasks | `n` new, `x` done, `d` delete |
| Passwords | `u` copy the username, `p` the password, `c` the code, `v` show the secrets |
| Drive | `g` download, `u` send, `n` new folder, `d` trash |

## Your secrets

A password is copied without being shown, and erased from the clipboard after 45 seconds if it is still there. Pass and Drive are decrypted on your computer: see [Pass and Drive](pass-and-drive.md).

## In a script

The space only opens at a terminal. In a pipe or a scheduled job, `mailora` alone prints its help. Use the [commands](commands.md) there.
