import { VERSION } from './version.js';

export const HELP = `Mailora ${VERSION}

Usage: mailora <command> [options]

Account
  login                          Save an API key (Settings → Developers)
  logout                         Remove it from this computer
  status                         Key in use and vaults it opens
  vaults                         Pass vaults and Drive spaces of the key

Pass
  pass list [text]               --type <type>, --trash
  pass get <item>                --field <name> prints one value, --reveal shows secrets
  pass otp <item>                Current one-time code
  pass create <type> <name>      --field name=value, --generate, --custom, --hidden, --tag, --notes
  pass update <item>             Same options, and --name
  pass trash <item>
  pass restore <item>
  password                       New random password, --length <8-128>, --no-symbols

Drive
  drive ls [path]                --recursive, --trash
  drive cat <path>               Writes the content to the standard output
  drive get <path> [local]       A file or a whole folder, --force to replace
  drive put <local>… [path]      Files or folders. An existing file gets a new version
  drive mkdir <path>
  drive mv <from> <to>
  drive trash <path>
  drive restore <id>

Programs
  run --env NAME=mailora://Vault/Item/field -- <program>
                                 Secrets from Pass in the environment, --env-file <file>
  api [operation] [name=text] [name:=json]
                                 Any operation of the API: mail, contacts, events, tasks…
                                 --data <json>, --output <file>
  mcp                            MCP server for an AI assistant on this computer
                                 --read-only, --reveal-secrets, --folder <folder>

Everywhere: --vault <name> when the key opens several, --json, --help
A value of “-” is read from the standard input: it stays out of the shell history.

Environment
  MAILORA_API_KEY                Used before the saved key
  MAILORA_API_URL                Another address than https://api.mailora.me/v1
  MAILORA_CONFIG_DIR             Folder of the saved key

Documentation: https://mailora.me/developers`;
