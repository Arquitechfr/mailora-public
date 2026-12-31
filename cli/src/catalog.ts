/** Every command with its words: the help, the completion and the interactive space read this list. */
export interface Entry {
  name: string;
  group: 'Mail and agenda' | 'Pass and Drive' | 'Developers' | 'This computer';
  summary: string;
  /** Arguments of a command without actions. */
  args?: string;
  /** Name, arguments, what it does. */
  actions?: [string, string, string][];
  options?: [string, string][];
  examples?: string[];
}

const ACCOUNT: [string, string] = ['--account <address>', 'Another mailbox than the main one'];
const PAGE: [string, string][] = [['--limit <n>', 'Rows per page'], ['--page <n>', 'Next pages']];
const YES: [string, string] = ['--yes', 'Skip the question of “delete”'];

export const CATALOG: Entry[] = [
  {
    name: 'mail', group: 'Mail and agenda', summary: 'Read, search, send and sort your e-mail',
    actions: [
      ['list', '', 'Messages of a folder, newest first'], ['search', '<text>', 'Search in every folder'], ['read', '<id>', 'One message'],
      ['save', '<id>', 'Download its attachments'], ['send', '', 'Write a message'], ['reply', '<id>', 'Answer a message'], ['forward', '<id>', 'Pass it on'],
      ['mark', '<read|unread|star|unstar|archive|trash|junk> <id>…', 'Sort messages'], ['move', '<id>…', 'Move to another folder'],
      ['folders', '', 'Folders and unread messages'], ['accounts', '', 'Mailboxes you gave access to'], ['scheduled', '', 'Messages waiting to be sent, --cancel <id>'],
    ],
    options: [
      ACCOUNT, ['--folder <path>', 'Folder to list or search'], ['--unread', 'Only unread messages'], ...PAGE,
      ['--to, --cc, --bcc <address>', 'Several times, or separated by commas. For “move”, the folder; for “save”, where to write'], ['--subject <text>', 'Subject'],
      ['--text <text>', 'Body. “-” reads the standard input'], ['--html <file>', 'HTML version of the body'], ['--attach <file>', 'Several times if needed'],
      ['--at <date>', 'Send later: "tomorrow 9:00", +2h'], ['--draft', 'Keep it as a draft'], ['--all', 'Reply to everyone'], ['--mark-read', 'Mark as read when reading'],
      ['--from <address>', 'Send from one of your aliases'], ['--part <number>', 'One attachment only'],
    ],
    examples: ['mailora mail list --unread', 'mailora mail send --to ada@example.com --subject "Report" --text - --attach report.pdf < note.txt'],
  },
  {
    name: 'calendar', group: 'Mail and agenda', summary: 'Your events and free time',
    actions: [
      ['list', '', 'Events of the next 7 days'], ['create', '<title>', 'New event'], ['update', '<id>', 'Change an event'], ['delete', '<id>', 'Delete an event'],
      ['free', '', 'Free slots'], ['calendars', '', 'Your calendars'],
    ],
    options: [
      ['--from <date>', 'First day: today, 2026-12-31'], ['--days <n>', 'Number of days'], ['--calendar <name>', 'One calendar'],
      ['--start, --end <date>', '"2026-12-31 14:00", or a date alone for whole days'], ['--minutes <n>', 'Length, 60 by default'], ['--title <text>', 'New title'],
      ['--location <text>', 'Place'], ['--video <address>', 'Video call link'], ['--notes <text>', 'Description'],
      ['--day-start, --day-end <hh:mm>', 'Working hours for “free”'], ['--weekends', 'Weekends too, for “free”'], YES,
    ],
    examples: ['mailora calendar create "Lunch with Ada" --start "tomorrow 12:30" --minutes 90', 'mailora calendar free --minutes 30 --days 3'],
  },
  {
    name: 'tasks', group: 'Mail and agenda', summary: 'Your to-do lists',
    actions: [
      ['list', '', 'Open tasks'], ['add', '<title>', 'New task'], ['update', '<id>', 'Change a task'], ['done', '<id>…', 'Mark as done'],
      ['reopen', '<id>…', 'Mark as open'], ['delete', '<id>', 'Delete a task'], ['lists', '', 'Your lists, --create <name>'],
    ],
    options: [
      ['--list <name>', 'One list'], ['--today', 'Due today or late'], ['--done, --all', 'Finished tasks, or every task'], ['--due <date>', 'Due date'],
      ['--priority <level>', 'high, medium, low, none'], ['--remind <date>', 'Reminder'], ['--notes <text>', 'Notes'], ['--title <text>', 'New title'], ...PAGE, YES,
    ],
    examples: ['mailora tasks add "Send the invoice" --due tomorrow --priority high'],
  },
  {
    name: 'contacts', group: 'Mail and agenda', summary: 'Your address book',
    actions: [['list', '[text]', 'Contacts, or those matching a text'], ['get', '<id>', 'One contact'], ['create', '<email>', 'New contact'], ['update', '<id>', 'Change a contact'], ['delete', '<id>', 'Delete a contact']],
    options: [['--name, --email, --phone <text>', 'Main details'], ['--company, --job <text>', 'Work'], ['--birthday <date>', '2026-12-31'], ['--notes <text>', 'Notes'], ['--favorite', 'Favourite'], ...PAGE, YES],
  },
  {
    name: 'booking', group: 'Mail and agenda', summary: 'Online appointments',
    actions: [['list', '', 'Upcoming appointments'], ['pages', '', 'Booking pages and their links'], ['open', '<id>', 'Accept appointments'], ['close', '<id>', 'Stop accepting them']],
  },
  {
    name: 'alias', group: 'Mail and agenda', summary: 'Extra addresses for your mailbox',
    actions: [['list', '', 'Your aliases'], ['create', '<name>', 'New alias'], ['enable', '<address>', 'Turn on'], ['disable', '<address>', 'Turn off'], ['delete', '<address>', 'Delete an alias']],
    options: [ACCOUNT, ['--note <text>', 'What it is for'], ['--private', 'Unguessable address'], ['--days <n>', 'Expires by itself'], YES],
  },
  {
    name: 'auto-reply', group: 'Mail and agenda', summary: 'Out-of-office reply', args: '[status|on|off]',
    options: [ACCOUNT, ['--subject <text>', 'Subject'], ['--text <text>', 'Message'], ['--from <date>', 'First day'], ['--until <date>', 'Last day']],
    examples: ['mailora auto-reply on --subject "Away" --text "Back on Monday." --until 2027-01-04'],
  },
  {
    name: 'pass', group: 'Pass and Drive', summary: 'Your passwords, decrypted on this computer',
    actions: [
      ['list', '[text]', 'Items, or those matching a text'], ['get', '<item>', 'One item, secrets hidden'], ['otp', '<item>', 'Current one-time code'],
      ['create', '<type> <name>', 'New item'], ['update', '<item>', 'Change an item'], ['trash', '<item>', 'Move to the trash'], ['restore', '<item>', 'Bring it back'],
    ],
    options: [
      ['--field <name>', 'With “get”, one value alone. With “create” and “update”, name=value'], ['--reveal', 'Show the secrets'], ['--type <type>', 'login, card, note…'], ['--trash', 'What is in the trash'],
      ['--generate, --length <n>', 'New random password'], ['--custom, --hidden <name=value>', 'Your own fields'], ['--tag <name>', 'Tag'], ['--notes <text>', 'Notes'], ['--name <text>', 'New name'],
    ],
    examples: ['mailora pass get GitHub --field password', 'mailora pass create login GitHub --field username=ada --generate'],
  },
  { name: 'password', group: 'Pass and Drive', summary: 'A new random password', options: [['--length <n>', '8 to 128, 24 by default'], ['--no-symbols', 'Letters and digits only']] },
  {
    name: 'drive', group: 'Pass and Drive', summary: 'Your files, decrypted on this computer',
    actions: [
      ['ls', '[path]', 'Content of a folder'], ['cat', '<path>', 'Write a file to the standard output'], ['get', '<path> [local]', 'Download a file or a folder'],
      ['put', '<local>… [path]', 'Send files or folders. An existing file gets a new version'], ['mkdir', '<path>', 'New folder'], ['mv', '<from> <to>', 'Move or rename'],
      ['trash', '<path>', 'Move to the trash'], ['restore', '<id>', 'Bring it back'],
    ],
    options: [['--recursive', 'Folders inside too'], ['--trash', 'What is in the trash'], ['--force', 'Replace the local file']],
  },
  { name: 'vaults', group: 'Pass and Drive', summary: 'Pass vaults and Drive spaces your key opens' },
  {
    name: 'run', group: 'Developers', summary: 'Run a program with secrets from Pass', args: '--env NAME=mailora://Vault/Item/field -- <program>',
    options: [['--env <NAME=value>', 'Several times if needed'], ['--env-file <file>', 'A .env file with mailora:// references']],
    examples: ['mailora run --env DATABASE_URL=mailora://Work/Database/url -- node app.js'],
  },
  {
    name: 'listen', group: 'Developers', summary: 'Live events, without a public address',
    options: [
      ['--events <names>', 'message.received,task.*'], ['--forward-to <address>', 'Pass them on, signed, to a local program'], ['--secret <whsec_…>', 'Signing secret, a new one by default'],
      ['--object', 'The whole item, not only its id'], ['--account <address>', 'One mailbox'], ['--count <n>', 'Stop after n events'],
    ],
    examples: ['mailora listen --events message.received --forward-to http://localhost:3000/hook'],
  },
  {
    name: 'webhooks', group: 'Developers', summary: 'Events sent to your server',
    actions: [
      ['list', '', 'Your webhooks'], ['create', '<url>', 'New webhook, prints its signing secret'], ['test', '<webhook>', 'Send a test event'], ['deliveries', '<webhook>', 'Last calls, --retry <id>'],
      ['enable', '<webhook>', 'Turn on'], ['disable', '<webhook>', 'Turn off'], ['secret', '<webhook>', 'Replace the signing secret'], ['delete', '<webhook>', 'Delete a webhook'],
    ],
    options: [['--events <names>', 'message.received,task.*'], ['--name <text>', 'Name'], ['--account <address>', 'One mailbox'], ['--object', 'The whole item, not only its id'], ['--limit <n>', 'Rows'], ['--yes', 'Skip the question']],
  },
  {
    name: 'api', group: 'Developers', summary: 'Any operation of the API', args: '[operation] [name=text] [name:=json]',
    options: [['--data <json>', 'Parameters as one JSON object'], ['--output <file>', 'Where to write a file']],
    examples: ['mailora api', "mailora api messages.search q=invoice limit:=5"],
  },
  {
    name: 'mcp', group: 'Developers', summary: 'MCP server for an AI assistant on this computer',
    options: [['--read-only', 'Nothing can be changed'], ['--reveal-secrets', 'The assistant may read the secrets'], ['--folder <folder>', 'Folder it can use for files']],
  },
  { name: 'login', group: 'This computer', summary: 'Sign in with your account, or save an API key', options: [['--key', 'Paste a key without opening the interactive space']] },
  { name: 'logout', group: 'This computer', summary: 'Sign out and forget the key on this computer' },
  { name: 'status', group: 'This computer', summary: 'Account or key in use, and what it opens' },
  { name: 'doctor', group: 'This computer', summary: 'Find what is wrong: key, network, version, clock' },
  { name: 'update', group: 'This computer', summary: 'Install the latest version now', options: [['--check', 'Only tell which it is']] },
  { name: 'completion', group: 'This computer', summary: 'Tab completion for your shell', args: '<bash|zsh|fish|powershell>' },
];
