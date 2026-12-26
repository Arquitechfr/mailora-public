import { createPassword, describeItem, maskItem, oneTimeCode, VaultError, type PassItemType, type VaultItem } from '@mailora/sdk/vaults';
import { asData } from '../shared/api';
import { listFields, picker, type Call, type Resource } from '../shared/call';
import { itemFields, itemInput, itemTypeOptions } from '../shared/passFields';

const vaultOf = async (call: Call) => (await call.vaults()).pass(call.optional('passVaultId'));

/** n8n keeps what a node returns in the history of its executions: secrets only leave when asked. */
const view = (call: Call, item: VaultItem) => asData({ ...(call.get<boolean>('revealSecrets', false) ? item : maskItem(item)), summary: describeItem(item) });

export const passItem: Resource = {
  name: 'Pass Item',
  value: 'passItem',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create a pass item',
      description: 'Encrypt and save a login, a card, a note or another item',
      run: async (call) => {
        const type = call.get<PassItemType>('itemType');
        const input = itemInput(call, type);
        return view(call, (await (await vaultOf(call)).create(type, { ...input, name: call.text('itemName') })) as VaultItem);
      },
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete a pass item',
      description: 'Move an item to the trash',
      run: async (call) => {
        const vault = await vaultOf(call);
        const { id } = await vault.find(call.text('item'));
        await vault.trash(id);
        return { id, deleted: true };
      },
    },
    {
      name: 'Generate Password',
      value: 'generatePassword',
      action: 'Generate a password',
      description: 'Create a strong random password, without saving it',
      run: async (call) => ({ password: createPassword({ length: call.get<number>('length'), symbols: call.get<boolean>('symbols') }) }),
    },
    {
      name: 'Get',
      value: 'get',
      action: 'Get a pass item',
      description: 'Decrypt an item',
      run: async (call) => view(call, await (await vaultOf(call)).find(call.text('item'))),
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many pass items',
      description: 'List the items of a vault, or search in them',
      run: async (call) => {
        const vault = await vaultOf(call);
        const { search, site, type } = call.fields('itemFilters') as { search?: string; site?: string; type?: string };
        let items: VaultItem[] = search ? await vault.search(search) : await vault.list();
        if (site) {
          const matching = new Set((await vault.forSite(site)).map(({ id }) => id));
          items = items.filter(({ id }) => matching.has(id));
        }
        const found = items.filter((item) => !type || item.type === type).sort((a, b) => a.name.localeCompare(b.name));
        return call.limited(found.map((item) => view(call, item)));
      },
    },
    {
      name: 'Get One-Time Code',
      value: 'getCode',
      action: 'Get the one time code of a pass item',
      description: 'Get the current two-factor code of an item',
      run: async (call) => {
        const item = await (await vaultOf(call)).find(call.text('item'));
        const code = oneTimeCode(item);
        if (!code) throw new VaultError('not_found', `“${item.name}” has no one-time code.`);
        return { id: item.id, name: item.name, ...code };
      },
    },
    {
      name: 'Restore',
      value: 'restore',
      action: 'Restore a pass item',
      description: 'Take an item out of the trash, by its ID',
      run: async (call) => view(call, await (await vaultOf(call)).restore(call.text('item'))),
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update a pass item',
      description: 'Change some fields of an item',
      run: async (call) => {
        const vault = await vaultOf(call);
        const type = call.get<PassItemType>('itemType');
        const item = await vault.find(call.text('item'));
        if (item.type !== type) throw new VaultError('not_found', `“${item.name}” has the type ${item.type}: choose it in Type.`);
        return view(call, (await vault.update(item.id, itemInput(call, type))) as VaultItem);
      },
    },
  ],
  fields: [
    { ...picker('Vault Name or ID', 'passVaultId', 'getPassVaults', { description: 'Leave empty when the API key opens a single vault' }), for: ['create', 'delete', 'get', 'getAll', 'getCode', 'restore', 'update'] },
    { displayName: 'Item Name or ID', name: 'item', type: 'string', default: '', required: true, placeholder: 'e.g. Staging server', for: ['delete', 'get', 'getCode', 'restore', 'update'] },
    { displayName: 'Type', name: 'itemType', type: 'options', noDataExpression: true, options: itemTypeOptions, default: 'login', for: ['create', 'update'] },
    { displayName: 'Name', name: 'itemName', type: 'string', default: '', required: true, for: ['create'] },
    ...itemFields,
    { displayName: 'Length', name: 'length', type: 'number', typeOptions: { minValue: 8, maxValue: 128 }, default: 24, for: ['generatePassword'] },
    { displayName: 'Symbols', name: 'symbols', type: 'boolean', default: true, description: 'Whether to use symbols in addition to letters and digits', for: ['generatePassword'] },
    ...listFields('getAll'),
    {
      displayName: 'Filters',
      name: 'itemFilters',
      type: 'collection',
      placeholder: 'Add Filter',
      default: {},
      options: [
        { displayName: 'Search', name: 'search', type: 'string', default: '', description: 'Text of the name, username, website or tags. Notes and passwords are never searched.' },
        { displayName: 'Type', name: 'type', type: 'options', options: itemTypeOptions, default: 'login' },
        { displayName: 'Website', name: 'site', type: 'string', default: '', placeholder: 'e.g. example.com', description: 'Logins saved for this website' },
      ],
      for: ['getAll'],
    },
    {
      displayName: 'Reveal Secrets',
      name: 'revealSecrets',
      type: 'boolean',
      default: false,
      description: 'Whether to return passwords, card numbers, hidden fields and notes. n8n then keeps them in the history of its executions.',
      for: ['get', 'getAll'],
    },
  ],
};

export const vault: Resource = {
  name: 'Vault',
  value: 'vault',
  operations: [
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many vaults',
      description: 'List the Pass vaults and Drive spaces this API key opens',
      run: async (call) => call.limited((await call.vaults()).list()),
    },
  ],
  fields: listFields('getAll'),
};
