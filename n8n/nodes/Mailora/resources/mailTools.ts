import { asData } from '../shared/api';
import { listFields, mailboxField, type Resource } from '../shared/call';

export const scheduled: Resource = {
  name: 'Scheduled Message',
  value: 'scheduled',
  operations: [
    {
      name: 'Cancel',
      value: 'cancel',
      action: 'Cancel a scheduled message',
      description: 'Cancel an email before it leaves',
      run: async (call) => {
        await call.mailora.scheduled.cancel({ scheduledId: call.text('scheduledId') });
        return { cancelled: true };
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many scheduled messages',
      description: 'List the emails waiting for their date',
      run: async (call) => call.limited((await call.mailora.scheduled.list()).data),
    },
  ],
  fields: [
    { displayName: 'Scheduled Message ID', name: 'scheduledId', type: 'string', default: '', required: true, for: ['cancel'] },
    ...listFields('getAll'),
  ],
};

export const tag: Resource = {
  name: 'Tag',
  value: 'tag',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create a tag',
      description: 'Create a tag for messages',
      run: async (call) => asData(await call.mailora.tags.create({ name: call.text('tagName'), color: call.text('color') })),
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many tags',
      description: 'List your tags',
      run: async (call) => call.limited((await call.mailora.tags.list()).data),
    },
  ],
  fields: [
    { displayName: 'Name', name: 'tagName', type: 'string', default: '', required: true, for: ['create'] },
    { displayName: 'Color', name: 'color', type: 'color', default: '#3b82f6', for: ['create'] },
    ...listFields('getAll'),
  ],
};

export const alias: Resource = {
  name: 'Alias',
  value: 'alias',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create an alias',
      description: 'Create another address for a mailbox',
      run: async (call) => {
        const { name, note, private: hidden, expiresInDays } = call.fields('aliasFields') as { name?: string; note?: string; private?: boolean; expiresInDays?: number };
        return asData(
          await call.mailora.aliases.create({
            accountId: call.text('accountId'),
            localPart: call.text('localPart'),
            ...(name ? { name } : {}),
            ...(note ? { note } : {}),
            ...(hidden ? { private: true } : {}),
            ...(expiresInDays ? { expiresInDays } : {}),
          }),
        );
      },
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete an alias',
      description: 'Delete an alias, which stops receiving at once',
      run: async (call) => {
        await call.mailora.aliases.delete({ accountId: call.text('accountId'), aliasId: Number(call.get('aliasId')) });
        return { deleted: true };
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many aliases',
      description: 'List the aliases of a mailbox',
      run: async (call) => call.limited((await call.mailora.aliases.list({ accountId: call.text('accountId') })).data),
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update an alias',
      description: 'Pause or resume an alias',
      run: async (call) =>
        asData(await call.mailora.aliases.update({ accountId: call.text('accountId'), aliasId: Number(call.get('aliasId')), enabled: call.get<boolean>('aliasEnabled') })),
    },
  ],
  fields: [
    mailboxField('create', 'delete', 'getAll', 'update'),
    { displayName: 'Address', name: 'localPart', type: 'string', default: '', required: true, placeholder: 'e.g. ada.shop', description: 'Part before @mailora.me', for: ['create'] },
    { displayName: 'Alias ID', name: 'aliasId', type: 'string', default: '', required: true, for: ['delete', 'update'] },
    { displayName: 'Enabled', name: 'aliasEnabled', type: 'boolean', default: true, description: 'Whether the alias receives and sends', for: ['update'] },
    {
      displayName: 'Additional Fields',
      name: 'aliasFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [
        { displayName: 'Expires In (Days)', name: 'expiresInDays', type: 'number', typeOptions: { minValue: 1, maxValue: 365 }, default: 30 },
        { displayName: 'Note', name: 'note', type: 'string', default: '', description: 'Reminder for yourself, never sent' },
        { displayName: 'Private', name: 'private', type: 'boolean', default: false, description: 'Whether to leave out your name and signature when sending from it' },
        { displayName: 'Sender Name', name: 'name', type: 'string', default: '' },
      ],
      for: ['create'],
    },
    ...listFields('getAll'),
  ],
};
