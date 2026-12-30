import type { Mailora } from '@mailora/sdk';
import { pickAccount } from '../accounts.js';
import { expectArgs, readArgs, readCount } from '../args.js';
import { connect } from '../credentials.js';
import { localText, readWhen } from '../dates.js';
import { confirm, line, note, printableText, printJson, table, textOrStdin, UsageError, type Io } from '../io.js';

const ACCOUNT = { account: { type: 'string', short: 'a' } } as const;

async function bookingPages(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const { data } = await (await connect(io)).bookingPages.list();
  if (values.json) return printJson(io, data);
  if (data.length === 0) return note(io, 'No booking page.');
  table(io, data.map((page) => [page.enabled ? 'open' : 'closed', page.title, `${page.durationMinutes} min`, page.url, page.id]));
}

async function bookings(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const { data } = await (await connect(io)).bookings.list();
  if (values.json) return printJson(io, data);
  if (data.length === 0) return note(io, 'No upcoming appointment.');
  table(io, data.map((booking) => [localText(booking.start), booking.title, booking.name, booking.email]));
}

const openPage = (enabled: boolean) => async (io: Io, argv: string[]): Promise<void> => {
  const { values, positionals } = readArgs(argv, {});
  const [pageId] = expectArgs(positionals, 'id') as [string];
  const page = await (await connect(io)).bookingPages.update({ pageId, enabled });
  if (values.json) return printJson(io, page);
  note(io, `“${page.title}” is ${enabled ? 'open' : 'closed'}.`);
};

export const bookingCommands = { list: bookings, pages: bookingPages, open: openPage(true), close: openPage(false) };

/** Alias by its address or id. */
async function findAlias(api: Mailora, accountId: string, wanted: string) {
  const { data } = await api.aliases.list({ accountId });
  const found = data.find((alias) => alias.id === wanted || alias.address.toLowerCase() === wanted.trim().toLowerCase());
  if (!found) throw new UsageError(`No alias “${wanted}”.`);
  return found;
}

async function aliases(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, ACCOUNT);
  expectArgs(positionals);
  const api = await connect(io);
  const { data } = await api.aliases.list({ accountId: (await pickAccount(api, values.account)).id });
  if (values.json) return printJson(io, data);
  if (data.length === 0) return note(io, 'No alias.');
  table(io, data.map((alias) => [alias.enabled ? 'on' : 'off', alias.address, alias.received ? `${alias.received.count} received` : '', alias.note ?? '']));
}

async function createAlias(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...ACCOUNT, note: { type: 'string' }, private: { type: 'boolean' }, days: { type: 'string' } });
  const [localPart] = expectArgs(positionals, 'name') as [string];
  const api = await connect(io);
  const alias = await api.aliases.create({
    accountId: (await pickAccount(api, values.account)).id, localPart, ...(values.note ? { note: values.note } : {}),
    ...(values.private ? { private: true } : {}), ...(values.days ? { expiresInDays: readCount(values.days, '--days', 1, 365) } : {}),
  });
  if (values.json) return printJson(io, alias);
  line(io, alias.address);
}

const switchAlias = (enabled: boolean) => async (io: Io, argv: string[]): Promise<void> => {
  const { values, positionals } = readArgs(argv, ACCOUNT);
  const [wanted] = expectArgs(positionals, 'address') as [string];
  const api = await connect(io);
  const { id: accountId } = await pickAccount(api, values.account);
  const alias = await api.aliases.update({ accountId, aliasId: Number((await findAlias(api, accountId, wanted)).id), enabled });
  if (values.json) return printJson(io, alias);
  note(io, `${alias.address} is ${enabled ? 'on' : 'off'}.`);
};

async function deleteAlias(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...ACCOUNT, yes: { type: 'boolean', short: 'y' } });
  const [wanted] = expectArgs(positionals, 'address') as [string];
  const api = await connect(io);
  const { id: accountId } = await pickAccount(api, values.account);
  const alias = await findAlias(api, accountId, wanted);
  await confirm(io, `Delete ${alias.address}? Mail sent to it will be refused.`, values.yes);
  await api.aliases.delete({ accountId, aliasId: Number(alias.id) });
  note(io, 'Deleted.');
}

export const aliasCommands = { list: aliases, create: createAlias, enable: switchAlias(true), disable: switchAlias(false), delete: deleteAlias };

export async function autoReply(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...ACCOUNT, subject: { type: 'string', short: 's' }, text: { type: 'string', short: 't' }, from: { type: 'string' }, until: { type: 'string' } });
  const [state = 'status'] = positionals;
  if (positionals.length > 1 || !['status', 'on', 'off'].includes(state)) throw new UsageError('mailora auto-reply [status|on|off]');
  const api = await connect(io);
  const { id: accountId, email } = await pickAccount(api, values.account);
  const from = values.from ? readWhen(values.from, '--from').date.toISOString() : null;
  const end = values.until ? readWhen(values.until, '--until') : null;
  // “Until Friday” includes Friday.
  if (end && !end.timed) end.date.setHours(23, 59);
  const reply = state === 'status' ? await api.autoReply.get({ accountId }) : await api.autoReply.set({
    accountId, enabled: state === 'on', ...(values.subject ? { subject: values.subject } : {}),
    ...(values.text ? { content: await textOrStdin(io, values.text) } : {}), 
    // Dates of an earlier absence would silence this one.
    ...(state === 'on' ? { from, until: end?.date.toISOString() ?? null } : {}),
  });
  if (values.json) return printJson(io, reply);
  line(io, `${email}: automatic reply ${reply.enabled ? 'on' : 'off'}${reply.from ? `, from ${localText(reply.from)}` : ''}${reply.until ? `, until ${localText(reply.until)}` : ''}`);
  if (state === 'on' && !reply.enabled) note(io, 'Saved, but left off: this key asks for your review. Turn it on in Mailora.');
  if (reply.enabled) line(io, `\n${printableText(`${reply.subject}\n\n${reply.content}`)}`);
}
