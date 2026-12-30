import type { ContactsListResponse } from '@mailora/sdk';
import { expectArgs, readArgs, readCount } from '../args.js';
import { connect } from '../credentials.js';
import { confirm, line, note, printableText, printJson, table, textOrStdin, UsageError, type Io } from '../io.js';

export type Contact = ContactsListResponse['data'][number];

async function list(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { limit: { type: 'string', short: 'n' }, page: { type: 'string' } });
  const page = readCount(values.page, '--page', 1, 10_000);
  const q = positionals.join(' ');
  const result = await (await connect(io)).contacts.list({ page, limit: readCount(values.limit, '--limit', 50, 100), ...(q ? { q } : {}) });
  if (values.json) return printJson(io, result);
  if (result.data.length === 0) return note(io, 'No contact.');
  table(io, result.data.map((contact) => [`${contact.favorite ? '★ ' : ''}${contact.name}`, contact.email, contact.phone ?? '', contact.company ?? '', contact.id]));
  if (result.hasMore) note(io, `More contacts: --page ${page + 1}`);
}

async function get(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [contactId] = expectArgs(positionals, 'id') as [string];
  const contact = await (await connect(io)).contacts.get({ contactId });
  if (values.json) return printJson(io, contact);
  line(io, contactText(contact));
}

const LABELS = { name: 'Name', email: 'E-mail', phone: 'Phone', company: 'Company', notes: 'Notes' };

export function contactText(contact: Contact, labels = LABELS): string {
  const rows: [string, string | null][] = [
    [labels.name, contact.name],
    [labels.email, (contact.emails.length > 0 ? contact.emails.map(({ value }) => value) : [contact.email]).join(', ')],
    [labels.phone, contact.phones.map(({ value }) => value).join(', ') || contact.phone],
    [labels.company, [contact.company, contact.jobTitle].filter(Boolean).join(', ')],
    [labels.notes, contact.notes],
  ];
  const width = Math.max(...rows.map(([label]) => label.length)) + 2;
  return rows.filter(([, value]) => value).map(([label, value]) => `${label.padEnd(width)}${printableText(value!)}`).join('\n');
}

const FIELDS = {
  name: { type: 'string' }, phone: { type: 'string' }, company: { type: 'string' }, job: { type: 'string' },
  birthday: { type: 'string' }, notes: { type: 'string' }, favorite: { type: 'boolean' },
} as const;

async function fieldsOf(io: Io, values: { name?: string; phone?: string; company?: string; job?: string; birthday?: string; notes?: string; favorite?: boolean }) {
  const { name, phone, company, job: jobTitle, birthday, favorite } = values;
  const notes = values.notes === undefined ? undefined : await textOrStdin(io, values.notes);
  return Object.fromEntries(Object.entries({ name, phone, company, jobTitle, birthday, notes, favorite }).filter(([, value]) => value !== undefined));
}

function done(io: Io, json: boolean | undefined, contact: Contact, verb: string): void {
  if (json) return printJson(io, contact);
  line(io, contact.id);
  note(io, `${verb} ${contact.name || contact.email}.`);
}

async function create(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, FIELDS);
  const [email] = expectArgs(positionals, 'email') as [string];
  done(io, values.json, await (await connect(io)).contacts.create({ email, ...(await fieldsOf(io, values)) }), 'Created');
}

async function update(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...FIELDS, email: { type: 'string' } });
  const [contactId] = expectArgs(positionals, 'id') as [string];
  const changes = { ...(values.email ? { email: values.email } : {}), ...(await fieldsOf(io, values)) };
  if (Object.keys(changes).length === 0) throw new UsageError('Nothing to change: add --name, --phone…');
  done(io, values.json, await (await connect(io)).contacts.update({ contactId, ...changes }), 'Updated');
}

async function remove(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { yes: { type: 'boolean', short: 'y' } });
  const [contactId] = expectArgs(positionals, 'id') as [string];
  await confirm(io, 'Delete this contact?', values.yes);
  await (await connect(io)).contacts.delete({ contactId });
  note(io, 'Deleted.');
}

export const contactCommands = { list, get, create, update, delete: remove };
