# The interactive space

Type `mailora`, without anything else.

![The Mailora space in a terminal, with its list of commands](../assets/space.svg)

It opens with your day: unread messages, events, tasks due. From there:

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
| `/login`, `/logout`, `/status` | The key, and what it opens |
| `/doctor`, `/update`, `/language` | This computer |
| `/help`, `/clear`, `/exit` | |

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
