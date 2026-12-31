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

1. The version, its SHA-256 fingerprint and its signature come from Mailora, over https. The file comes from the [Releases](../../../releases) of this repository.
2. The version and the fingerprint must be **signed by Mailora**. Without a valid signature, nothing is downloaded.
3. A file with another fingerprint, or with anything unexpected inside, is refused. So is a version older than yours.
4. The new version must start on your computer before it replaces the current one. Otherwise yours stays in place, and `mailora doctor` tells why.

The request says nothing about you: neither your key nor your address, not even the version you have.

The signing key is not on the servers of Mailora. Someone who took control of them, or of this repository, could not make your computer install something else. `install.sh` and `install.ps1` make the same checks.

The two public keys (Ed25519) are in [`signature.ts`](../cli/src/update/signature.ts). The second one is kept offline, to replace the first if it were ever lost. The signed text is `mailora-cli <version> <sha256>`, and the signature is in [`cli.signature`](https://api.mailora.me/api/desktop/public-repo).

An installation with npm does not check the signature, npm has no way to: later updates do.

## Your choice

```bash
mailora update            # now
mailora update --check    # only tell
```

To stop automatic updates, set `MAILORA_NO_UPDATE=1`. `mailora update` still works, but the version it downloads is only used once the variable is removed.

In CI (`CI` is set) and without a terminal, nothing updates by itself: a pipeline keeps the version you gave it.
