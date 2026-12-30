import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { Mailora, MessagesListResponse } from '@mailora/sdk';
import { pickAccount } from '../accounts.js';
import { expectArgs, readArgs, readCount } from '../args.js';
import { connect } from '../credentials.js';
import { isoOrDay, localText, readWhen } from '../dates.js';
import { localName, localStat } from '../files.js';
import { line, note, printable, printableText, printJson, sizeText, table, textOrStdin, UsageError, type Io } from '../io.js';

export type Message = MessagesListResponse['data'][number];
type Address = Message['from'];

const ACCOUNT = { account: { type: 'string', short: 'a' } } as const;
const PAGE = { limit: { type: 'string', short: 'n' }, page: { type: 'string' } } as const;

export const nameOf = ({ name, address }: Address): string => name || address;
const fullAddress = ({ name, address }: Address): string => (name ? `${name} <${address}>` : address);

function printMessages(io: Io, messages: Message[], hasMore: boolean, page: number): void {
  if (messages.length === 0) return note(io, 'No message.');
  const cut = (text: string, size: number) => (text.length > size ? `${text.slice(0, size - 1)}…` : text);
  table(io, messages.map((message) => [
    `${message.seen ? ' ' : '●'}${message.flagged ? '★' : ' '}${message.hasAttachments ? '+' : ' '}`,
    localText(message.date),
    cut(nameOf(message.from), 24),
    cut(message.subject || '(no subject)', 60),
    message.id,
  ]));
  if (hasMore) note(io, `More messages: --page ${page + 1}`);
}

async function list(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...ACCOUNT, ...PAGE, folder: { type: 'string', short: 'f' }, unread: { type: 'boolean', short: 'u' } });
  expectArgs(positionals);
  const api = await connect(io);
  const { id } = await pickAccount(api, values.account);
  const page = readCount(values.page, '--page', 1, 10_000);
  const result = await api.messages.list({
    accountId: id, page, limit: readCount(values.limit, '--limit', 20, 100),
    ...(values.folder ? { folder: values.folder } : {}), ...(values.unread ? { unread: true } : {}),
  });
  if (values.json) return printJson(io, result);
  printMessages(io, result.data, result.hasMore, page);
}

async function search(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...ACCOUNT, ...PAGE, folder: { type: 'string', short: 'f' } });
  if (positionals.length === 0) expectArgs(positionals, 'text');
  const api = await connect(io);
  const page = readCount(values.page, '--page', 1, 10_000);
  const result = await api.messages.search({
    q: positionals.join(' '), page, limit: readCount(values.limit, '--limit', 20, 100),
    ...(values.account ? { accountId: (await pickAccount(api, values.account)).id } : {}), ...(values.folder ? { folder: values.folder } : {}),
  });
  if (values.json) return printJson(io, result);
  printMessages(io, result.data, result.hasMore, page);
}

async function read(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { html: { type: 'boolean' }, 'mark-read': { type: 'boolean' } });
  const [messageId] = expectArgs(positionals, 'id') as [string];
  const api = await connect(io);
  const message = await api.messages.get({ messageId, format: values.html ? 'html' : 'text' });
  if (values['mark-read'] && !message.seen) await api.messages.batch({ ids: [messageId], action: 'markRead' });
  if (values.json) return printJson(io, message);
  if (values.html) return line(io, printableText(message.html ?? message.text));
  const rows = [['From', fullAddress(message.from)], ['To', message.to.map(fullAddress).join(', ')], ['Cc', message.cc.map(fullAddress).join(', ')], ['Date', localText(message.date)], ['Subject', message.subject]];
  table(io, rows.filter(([, value]) => value) as string[][]);
  line(io, `\n${printableText(message.text)}`);
  if (message.truncated) note(io, 'The end of this long message is on mailora.me.');
  const files = message.attachments.filter((file) => !file.inline);
  if (files.length > 0) {
    line(io, '\nAttachments');
    table(io, files.map((file) => [`  ${file.part}`, file.filename, sizeText(file.size)]));
    note(io, `“mailora mail save ${messageId}” downloads them.`);
  }
}

async function save(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { to: { type: 'string', short: 'o' }, part: { type: 'string', multiple: true } });
  const [messageId] = expectArgs(positionals, 'id') as [string];
  const api = await connect(io);
  const { attachments } = await api.messages.get({ messageId, maxChars: 1000 });
  const wanted = attachments.filter((file) => (values.part ? values.part.includes(file.part) : !file.inline));
  if (wanted.length === 0) throw new UsageError('No such attachment in this message.');
  const saved = await saveAttachments(api, messageId, wanted, values.to ?? '.', ({ file, size }) => values.json || note(io, `${printable(file)}  ${sizeText(size)}`));
  if (values.json) printJson(io, saved);
}

export interface SavedAttachment {
  part: string;
  file: string;
  size: number;
}

/** Downloads attachments into a folder. */
export async function saveAttachments(api: Mailora, messageId: string, files: { part: string; filename: string }[], folder: string, onFile?: (saved: SavedAttachment) => void): Promise<SavedAttachment[]> {
  await mkdir(folder, { recursive: true });
  const saved: SavedAttachment[] = [];
  for (const { part, filename } of files) {
    const bytes = new Uint8Array(await ((await api.attachments.download({ messageId, part })) as unknown as Blob).arrayBuffer());
    const file = await freeName(folder, localName(filename));
    await writeFile(file, bytes, { flag: 'wx' });
    const result = { part, file, size: bytes.length };
    saved.push(result);
    onFile?.(result);
  }
  return saved;
}

/** `report.pdf`, then `report (2).pdf`: an attachment never replaces a file. */
async function freeName(folder: string, name: string): Promise<string> {
  const dot = name.lastIndexOf('.');
  const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let copy = 1; ; copy += 1) {
    const file = join(folder, copy === 1 ? name : `${base} (${copy})${extension}`);
    if (!(await localStat(file))) return file;
  }
}

const attached = (files: string[] = []) =>
  Promise.all(files.map(async (file) => {
    const content = await readFile(file).catch((error: NodeJS.ErrnoException) => {
      throw new UsageError(`Cannot read ${file} (${error.code}).`);
    });
    return { filename: basename(file), content: content.toString('base64') };
  }));

/** `--to a@b.c,d@e.f` or `--to` several times. */
const addresses = (values: string[] = []): string[] => values.flatMap((value) => value.split(',')).map((value) => value.trim()).filter(Boolean);

function announce(io: Io, json: boolean | undefined, result: { status: string; rejected?: string[]; sendAt?: string | null }): void {
  if (json) return printJson(io, result);
  if (result.status === 'draft') note(io, 'Saved as a draft: this key asks for your review before sending. Open Mailora to send it.');
  else if (result.status === 'scheduled') note(io, `Will be sent on ${localText(result.sendAt)}.`);
  else note(io, 'Sent.');
  if (result.rejected?.length) note(io, `Refused by the server: ${result.rejected.join(', ')}`);
}

const BODY = { text: { type: 'string', short: 't' }, html: { type: 'string' }, attach: { type: 'string', multiple: true } } as const;

async function bodyOf(io: Io, values: { text?: string; html?: string; attach?: string[] }) {
  if (values.text === undefined && io.stdin.isTTY) throw new UsageError('Missing --text <text>, or --text - to read it from the standard input.');
  const files = await attached(values.attach);
  return {
    text: await textOrStdin(io, values.text ?? '-'),
    ...(values.html ? { html: await readFile(values.html, 'utf8') } : {}),
    ...(files.length > 0 ? { attachments: files } : {}),
  };
}

async function send(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {
    ...ACCOUNT, ...BODY,
    to: { type: 'string', multiple: true }, cc: { type: 'string', multiple: true }, bcc: { type: 'string', multiple: true },
    subject: { type: 'string', short: 's' }, from: { type: 'string' }, at: { type: 'string' }, draft: { type: 'boolean' },
  });
  expectArgs(positionals);
  const to = addresses(values.to);
  if (to.length === 0) throw new UsageError('Missing --to <address>.');
  if (values.subject === undefined) throw new UsageError('Missing --subject <text>.');
  if (values.at && values.draft) throw new UsageError('Choose --at or --draft.');
  const at = values.at ? readWhen(values.at, '--at') : null;
  if (at && !at.timed) throw new UsageError('--at needs a time: "2026-12-31 14:00".');
  const [cc, bcc] = [addresses(values.cc), addresses(values.bcc)];
  const message = { to, ...(cc.length ? { cc } : {}), ...(bcc.length ? { bcc } : {}), subject: values.subject, ...(await bodyOf(io, values)) };
  const api = await connect(io);
  const { id: accountId } = await pickAccount(api, values.account);
  if (values.draft) {
    const draft = await api.drafts.create({ accountId, ...message });
    return values.json ? printJson(io, draft) : note(io, 'Draft saved.');
  }
  const from = values.from ? { from: values.from } : {};
  if (at) return announce(io, values.json, await api.messages.schedule({ accountId, ...message, ...from, sendAt: isoOrDay(at) }));
  announce(io, values.json, await api.messages.send({ accountId, ...message, ...from }));
}

async function reply(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...BODY, all: { type: 'boolean' } });
  const [messageId] = expectArgs(positionals, 'id') as [string];
  const body = await bodyOf(io, values);
  announce(io, values.json, await (await connect(io)).messages.reply({ messageId, ...body, ...(values.all ? { replyAll: true } : {}) }));
}

async function forward(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { to: { type: 'string', multiple: true }, cc: { type: 'string', multiple: true }, text: { type: 'string', short: 't' } });
  const [messageId] = expectArgs(positionals, 'id') as [string];
  const to = addresses(values.to);
  if (to.length === 0) throw new UsageError('Missing --to <address>.');
  const cc = addresses(values.cc);
  const text = values.text === undefined ? {} : { text: await textOrStdin(io, values.text) };
  announce(io, values.json, await (await connect(io)).messages.forward({ messageId, to, ...(cc.length ? { cc } : {}), ...text }));
}

const ACTIONS = { read: 'markRead', unread: 'markUnread', star: 'flag', unstar: 'unflag', archive: 'archive', trash: 'trash', junk: 'junk' } as const;

async function mark(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [as, ...ids] = positionals;
  if (!as || !Object.hasOwn(ACTIONS, as) || ids.length === 0) throw new UsageError(`mailora mail mark <${Object.keys(ACTIONS).join('|')}> <id>…`);
  await batch(io, ids, { action: ACTIONS[as as keyof typeof ACTIONS] }, values.json);
}

async function move(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { to: { type: 'string' } });
  if (!values.to || positionals.length === 0) throw new UsageError('mailora mail move <id>… --to <folder>');
  await batch(io, positionals, { action: 'move', destination: values.to }, values.json);
}

async function batch(io: Io, ids: string[], change: { action: (typeof ACTIONS)[keyof typeof ACTIONS] | 'move'; destination?: string }, json?: boolean): Promise<void> {
  const result = await (await connect(io)).messages.batch({ ids, ...change });
  if (json) return printJson(io, result);
  note(io, `${result.affected} message(s) changed.`);
  if (result.failed.length > 0) throw new Error(`Not changed: ${result.failed.join(', ')}`);
}

async function folders(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, ACCOUNT);
  expectArgs(positionals);
  const api = await connect(io);
  const { data } = await api.folders.list({ accountId: (await pickAccount(api, values.account)).id });
  if (values.json) return printJson(io, data);
  table(io, data.map((folder) => [folder.path, String(folder.unread ?? ''), String(folder.total ?? '')]));
}

async function accounts(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const { data } = await (await connect(io)).accounts.list();
  if (values.json) return printJson(io, data);
  table(io, data.map((account) => [account.email, account.displayName ?? '', account.primary ? 'main' : account.shared ? 'shared' : '', account.id]));
}

async function scheduled(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { cancel: { type: 'string' } });
  expectArgs(positionals);
  const api = await connect(io);
  if (values.cancel) {
    await api.scheduled.cancel({ scheduledId: values.cancel });
    return note(io, 'Cancelled: this message will not be sent.');
  }
  const { data } = await api.scheduled.list();
  if (values.json) return printJson(io, data);
  if (data.length === 0) return note(io, 'Nothing is scheduled.');
  table(io, data.map((message) => [localText(message.sendAt), message.to.join(', '), message.subject, message.id]));
}

export const mailCommands = { list, search, read, save, send, reply, forward, mark, move, folders, accounts, scheduled };
