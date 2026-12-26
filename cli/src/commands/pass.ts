import {
  describeItem,
  maskItem,
  oneTimeCode,
  PASS_ITEM_TYPES,
  VaultError,
  type ItemInput,
  type PassItemType,
  type VaultItem,
  type Vaults,
} from '@mailora/sdk/vaults';
import { expectArgs, readArgs, splitPair } from '../args.js';
import { withVaults } from '../credentials.js';
import { line, note, printJson, readStdin, table, UsageError, type Io } from '../io.js';
import { fieldValue, findItem, passVaults, typedFields, type Located } from '../items.js';
import { newPassword } from './account.js';

const isPassType = (type: string): type is PassItemType => (PASS_ITEM_TYPES as readonly string[]).includes(type);

function passType(type: string): PassItemType {
  if (!isPassType(type)) throw new UsageError(`Unknown type “${type}”. Types: ${PASS_ITEM_TYPES.join(', ')}.`);
  return type;
}

/** Item as printed: secrets stay hidden unless asked. */
const view = ({ vault, item }: Located, reveal = false) => ({ vault: vault.name, ...(reveal ? item : maskItem(item)) });

async function trashed(vaults: Vaults, vaultName?: string): Promise<Located[]> {
  const found: Located[] = [];
  for (const vault of passVaults(vaults, vaultName)) for (const item of await vault.list({ trashed: true })) found.push({ vault, item });
  return found;
}

async function list(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { type: { type: 'string', short: 't' }, trash: { type: 'boolean' } });
  if (positionals.length > 1) expectArgs(positionals, 'text');
  const [text] = positionals;
  if (text && values.trash) throw new UsageError('--trash lists everything, without a text to search.');
  const type = values.type === undefined ? undefined : values.type === 'passkey' ? 'passkey' : passType(values.type);
  await withVaults(io, async (vaults) => {
    let found: Located[] = [];
    if (values.trash) found = await trashed(vaults, values.vault);
    else for (const vault of passVaults(vaults, values.vault)) for (const item of await (text ? vault.search(text) : vault.list())) found.push({ vault, item });
    found = found.filter(({ item }) => !type || item.type === type).sort((a, b) => a.item.name.localeCompare(b.item.name));
    if (values.json) return printJson(io, found.map((entry) => view(entry)));
    if (found.length === 0) return note(io, 'Nothing found.');
    table(io, found.map(({ vault, item }) => [item.id, item.type, item.name, vault.name, describeItem(item)]));
  });
}

function printItem(io: Io, { vault, item }: Located, reveal: boolean): void {
  const shown = reveal ? item : maskItem(item);
  const rows: [string, unknown][] = [
    ['id', item.id],
    ['type', item.type],
    ['vault', vault.name],
    ...Object.entries(shown.fields),
    ...shown.custom.map((field): [string, unknown] => [field.label, field.value]),
    ['tags', item.tags.join(', ')],
  ];
  line(io, item.name);
  table(io, rows.filter(([, value]) => value !== '' && value !== null && !(Array.isArray(value) && value.length === 0)).map(([name, value]) => [`  ${name}`, Array.isArray(value) ? value.join(', ') : String(value)]));
  if (shown.notes) line(io, `\n${shown.notes}`);
  if (!reveal) note(io, 'Secrets are hidden. Use --field <name> for one value, or --reveal.');
}

async function get(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { field: { type: 'string', short: 'f' }, reveal: { type: 'boolean' } });
  const [name] = expectArgs(positionals, 'item');
  await withVaults(io, async (vaults) => {
    const located = await findItem(vaults, name!, values.vault);
    if (values.field) return line(io, fieldValue(located.item, values.field));
    if (values.json) return printJson(io, view(located, values.reveal));
    printItem(io, located, values.reveal ?? false);
  });
}

async function otp(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [name] = expectArgs(positionals, 'item');
  await withVaults(io, async (vaults) => {
    const { item } = await findItem(vaults, name!, values.vault);
    const code = oneTimeCode(item);
    if (!code) throw new VaultError('not_found', `“${item.name}” has no one-time code.`);
    if (values.json) return printJson(io, code);
    line(io, code.code);
    if (io.stdout.isTTY) note(io, `Valid for ${code.remaining} s.`);
  });
}

const CONTENT = {
  field: { type: 'string', short: 'f', multiple: true },
  custom: { type: 'string', multiple: true },
  hidden: { type: 'string', multiple: true },
  tag: { type: 'string', multiple: true },
  notes: { type: 'string' },
  generate: { type: 'boolean', short: 'g' },
  length: { type: 'string', short: 'l' },
} as const;

interface ContentValues {
  field?: string[];
  custom?: string[];
  hidden?: string[];
  tag?: string[];
  notes?: string;
  generate?: boolean;
  length?: string;
}

/** Content options of `create` and `update`. A value of `-` is read from the standard input, out of the shell history. */
async function contentOf(io: Io, type: PassItemType, values: ContentValues, current: VaultItem['custom'] = []): Promise<ItemInput<PassItemType>> {
  let fromInput: string | null = null;
  const text = async (value: string) => {
    if (value !== '-') return value;
    if (fromInput !== null) throw new UsageError('Only one value can come from the standard input.');
    return (fromInput = await readStdin(io));
  };
  const pairs: [string, string][] = [];
  for (const pair of values.field ?? []) {
    const [name, value] = splitPair(pair, '--field');
    pairs.push([name, await text(value)]);
  }
  if (values.length !== undefined && !values.generate) throw new UsageError('--length goes with --generate.');
  if (values.generate) pairs.push(['password', newPassword(values.length)]);
  const custom = [...current];
  for (const [option, hidden] of [['custom', false], ['hidden', true]] as const) {
    for (const pair of values[option] ?? []) {
      const [label, raw] = splitPair(pair, `--${option}`);
      const field = { label, value: await text(raw), hidden };
      const at = custom.findIndex((known) => known.label.toLowerCase() === label.toLowerCase());
      if (at < 0) custom.push(field);
      else custom[at] = field;
    }
  }
  return {
    fields: typedFields(type, pairs),
    ...(values.custom || values.hidden ? { custom } : {}),
    ...(values.tag ? { tags: values.tag.filter(Boolean) } : {}),
    ...(values.notes === undefined ? {} : { notes: await text(values.notes) }),
  };
}

function done(io: Io, json: boolean | undefined, located: Located, verb: string): void {
  if (json) return printJson(io, view(located));
  line(io, located.item.id);
  note(io, `${verb} “${located.item.name}” in “${located.vault.name}”.`);
}

async function create(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, CONTENT);
  const [typeName, name] = expectArgs(positionals, 'type', 'name');
  const type = passType(typeName!);
  const content = await contentOf(io, type, values);
  await withVaults(io, async (vaults) => {
    const vault = vaults.pass(values.vault);
    done(io, values.json, { vault, item: await vault.create(type, { name: name!, ...content }) }, 'Created');
  });
}

async function update(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...CONTENT, name: { type: 'string' } });
  const [wanted] = expectArgs(positionals, 'item');
  await withVaults(io, async (vaults) => {
    const { vault, item } = await findItem(vaults, wanted!, values.vault);
    if (!isPassType(item.type)) throw new UsageError(`A ${item.type} cannot be changed from here.`);
    if (values.name !== undefined && !values.name.trim()) throw new UsageError('An item needs a name.');
    const content = await contentOf(io, item.type, values, item.custom);
    const updated = await vault.update(item.id, { ...content, ...(values.name === undefined ? {} : { name: values.name }) });
    done(io, values.json, { vault, item: updated }, 'Updated');
  });
}

async function trash(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [name] = expectArgs(positionals, 'item');
  await withVaults(io, async (vaults) => {
    const { vault, item } = await findItem(vaults, name!, values.vault);
    await vault.trash(item.id);
    done(io, values.json, { vault, item: await vault.get(item.id) }, 'Moved to the trash:');
  });
}

async function restore(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  const [name] = expectArgs(positionals, 'item');
  await withVaults(io, async (vaults) => {
    const all = await trashed(vaults, values.vault);
    const byId = all.filter(({ item }) => item.id === name);
    const found = byId.length > 0 ? byId : all.filter(({ item }) => item.name.toLowerCase() === name!.trim().toLowerCase());
    if (found.length === 0) throw new VaultError('not_found', `No item “${name}” in the trash.`);
    if (found.length > 1) throw new VaultError('ambiguous', `Several items are named “${name}” in the trash: use the id.`);
    const { vault, item } = found[0]!;
    done(io, values.json, { vault, item: await vault.restore(item.id) }, 'Restored');
  });
}

export const passCommands = { list, get, otp, create, update, trash, restore };
