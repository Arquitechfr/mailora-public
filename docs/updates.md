# Updates

The command line keeps itself up to date.

- **When you open the space** (`mailora` alone), it looks for a new version, installs it and opens it at once. This takes a few seconds at most. Offline, it opens the version you have.
- **When you run a command**, it never waits: a separate process checks from time to time, and the new version answers the next time.

You need no administrator rights, whatever the way you installed it: new versions go to a folder of your own.

| System | Folder |
| --- | --- |
| Linux, macOS | `~/.local/share/mailora` |
| Windows | `%LOCALAPPDATA%\Mailora` |

## What is checked

1. The version and the SHA-256 fingerprint come from Mailora, over https. The file comes from the [Releases](../../../releases) of this repository.
2. A file with another fingerprint, or with anything unexpected inside, is refused.
3. The new version must start on your computer before it replaces the current one. Otherwise yours stays in place, and `mailora doctor` tells why.

The request says nothing about you: neither your key nor your address, not even the version you have.

## Your choice

```bash
mailora update            # now
mailora update --check    # only tell
```

To stop automatic updates, set `MAILORA_NO_UPDATE=1`. `mailora update` still works, but the version it downloads is only used once the variable is removed.

In CI (`CI` is set) and without a terminal, nothing updates by itself: a pipeline keeps the version you gave it.
