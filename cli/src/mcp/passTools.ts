import {
  createPassword,
  describeItem,
  maskItem,
  oneTimeCode,
  PASS_ITEM_TYPES,
  VaultError,
  type ItemInput,
  type PassItemType,
  type VaultItem,
} from '@mailora/sdk/vaults';
import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { UsageError } from '../io.js';
import { findItem, passVaults, typedFields } from '../items.js';
import { addTool, json, type ToolContext } from './result.js';

const vault = z.string().optional().describe('Name or id of the Pass vault. Leave out to use every vault, or the only one.');
const item = z.string().min(1).describe('Id or exact name of the item.');
const content = {
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
  fields: z
    .record(z.string(), z.union([z.string(), z.number(), z.array(z.string())]))
    .optional()
    .describe('Fields of the type. login: username, password, urls, totp. card: holder, number, expMonth, expYear, cvv, pin, brand. identity: firstName, lastName, email, phone… totp: secret, issuer, account. ssh: privateKey, publicKey, fingerprint. wifi: ssid, password, security.'),
  custom: z.array(z.object({ label: z.string(), value: z.string(), hidden: z.boolean().default(false) })).optional().describe('Custom fields. They replace the ones of the item.'),
  generatePassword: z.boolean().optional().describe('Create a strong password on this computer. Prefer it to inventing one: the password never goes through the conversation.'),
};

type Content = Partial<{ [K in keyof typeof content]: z.infer<(typeof content)[K]> }>;

function inputOf(type: PassItemType, { notes, tags, fields, custom, generatePassword }: Content): ItemInput<PassItemType> {
  const pairs = Object.entries(fields ?? {}).flatMap(([name, value]) => (Array.isArray(value) ? value : [value]).map((one): [string, string] => [name, String(one)]));
  if (generatePassword) pairs.push(['password', createPassword({ length: 24 })]);
  return { fields: typedFields(type, pairs), ...(notes === undefined ? {} : { notes }), ...(tags ? { tags } : {}), ...(custom ? { custom: custom.map((field) => ({ ...field, hidden: field.hidden ?? false })) } : {}) };
}

export function registerPassTools(server: McpServer, context: ToolContext): void {
  const view = (vaultName: string, value: VaultItem) => ({ vault: vaultName, ...(context.reveal ? value : maskItem(value)) });
  const hidden = context.reveal ? '' : ' Secrets read "[hidden]": the user kept them out of this conversation. Tell them to open Pass, or to run “mailora pass get” themselves.';

  addTool(server, context, {
    name: 'pass_search',
    title: 'Search Pass',
    description: 'Finds items of Mailora Pass by name, username, website or tag. Without text, lists everything. Never returns a secret.',
    input: { text: z.string().optional(), type: z.enum([...PASS_ITEM_TYPES, 'passkey']).optional(), vault, limit: z.number().int().min(1).max(200).default(50) },
  }, async (input) => {
    const vaults = await context.vaults();
    const found = [];
    for (const from of passVaults(vaults, input.vault)) {
      for (const one of await (input.text?.trim() ? from.search(input.text) : from.list())) {
        if (!input.type || one.type === input.type) found.push({ id: one.id, type: one.type, name: one.name, about: describeItem(one), tags: one.tags, vault: from.name });
      }
    }
    return json({ total: found.length, items: found.slice(0, input.limit) });
  });

  addTool(server, context, {
    name: 'pass_get_item',
    title: 'Read a Pass item',
    description: `Reads one item of Mailora Pass.${hidden}`,
    input: { item, vault },
  }, async (input) => {
    const found = await findItem(await context.vaults(), input.item, input.vault);
    return json(view(found.vault.name, found.item));
  });

  // A one-time code signs in: it is a secret, even for thirty seconds.
  if (context.reveal) {
    addTool(server, context, {
      name: 'pass_one_time_code',
      title: 'One-time code',
      description: 'Current one-time code (2FA) of an item, with the seconds left.',
      input: { item, vault },
    }, async (input) => {
      const found = await findItem(await context.vaults(), input.item, input.vault);
      const code = oneTimeCode(found.item);
      if (!code) throw new VaultError('not_found', `“${found.item.name}” has no one-time code.`);
      return json({ ...code });
    });
  }

  addTool(server, context, {
    name: 'pass_create_item',
    title: 'Create a Pass item',
    description: 'Saves a new item in Mailora Pass, encrypted on this computer.',
    input: { type: z.enum(PASS_ITEM_TYPES), name: z.string().min(1).max(300), vault, ...content },
    writes: 'adds',
  }, async (input) => {
    const target = (await context.vaults()).pass(input.vault);
    return json(view(target.name, await target.create(input.type, { name: input.name, ...inputOf(input.type, input) })));
  });

  addTool(server, context, {
    name: 'pass_update_item',
    title: 'Change a Pass item',
    description: 'Changes the given fields of an item and leaves the others. Pass keeps the previous version in its history.',
    input: { item, vault, name: z.string().min(1).max(300).optional(), ...content },
    writes: 'changes',
  }, async (input) => {
    const found = await findItem(await context.vaults(), input.item, input.vault);
    const type = PASS_ITEM_TYPES.find((known) => known === found.item.type);
    if (!type) throw new UsageError('A passkey cannot be changed from here.');
    const changes = inputOf(type, input);
    // The assistant saw "[hidden]", and may hand it back as if it were the value.
    if (!context.reveal && JSON.stringify(changes).includes('"[hidden]"')) throw new UsageError('“[hidden]” is not a value. Leave out the fields that do not change.');
    const updated = await found.vault.update(found.item.id, { ...changes, ...(input.name === undefined ? {} : { name: input.name }) });
    return json(view(found.vault.name, updated));
  });

  addTool(server, context, {
    name: 'pass_trash_item',
    title: 'Move a Pass item to the trash',
    description: 'Moves an item to the trash of Pass, where the user can take it back.',
    input: { item, vault },
    writes: 'changes',
  }, async (input) => {
    const found = await findItem(await context.vaults(), input.item, input.vault);
    await found.vault.trash(found.item.id);
    return json({ trashed: true, id: found.item.id, name: found.item.name, vault: found.vault.name });
  });

  addTool(server, context, {
    name: 'pass_restore_item',
    title: 'Restore a Pass item',
    description: 'Takes an item out of the trash of Pass, by its id.',
    input: { id: z.string().min(1), vault },
    writes: 'adds',
  }, async (input) => {
    for (const from of passVaults(await context.vaults(), input.vault)) {
      if ((await from.list({ trashed: true })).some((one) => one.id === input.id)) return json(view(from.name, await from.restore(input.id)));
    }
    throw new VaultError('not_found', `No item ${input.id} in the trash.`);
  });
}
