import type { INodeProperties } from 'n8n-workflow';
import { asData } from '../shared/api';
import { listFields, type Resource } from '../shared/call';

const details: INodeProperties[] = [
  { displayName: 'Birthday', name: 'birthday', type: 'string', default: '', placeholder: 'e.g. 1990-12-25 or --12-25' },
  { displayName: 'Company', name: 'company', type: 'string', default: '' },
  { displayName: 'Favorite', name: 'favorite', type: 'boolean', default: false, description: 'Whether the contact is a favorite' },
  { displayName: 'Job Title', name: 'jobTitle', type: 'string', default: '' },
  { displayName: 'Name', name: 'name', type: 'string', default: '' },
  { displayName: 'Notes', name: 'notes', type: 'string', typeOptions: { rows: 3 }, default: '' },
  { displayName: 'Phone', name: 'phone', type: 'string', default: '' },
];

export const contact: Resource = {
  name: 'Contact',
  value: 'contact',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create a contact',
      description: 'Add a contact to the address book',
      run: async (call) => asData(await call.mailora.contacts.create({ email: call.text('email'), ...call.fields('contactFields') })),
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete a contact',
      description: 'Delete a contact',
      run: async (call) => {
        await call.mailora.contacts.delete({ contactId: call.text('contactId') });
        return { deleted: true };
      },
    },
    {
      name: 'Get',
      value: 'get',
      action: 'Get a contact',
      description: 'Get a contact by ID',
      run: async (call) => asData(await call.mailora.contacts.get({ contactId: call.text('contactId') })),
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many contacts',
      description: 'List contacts, or search by name, address, phone or company',
      run: async (call) => {
        const q = call.optional('contactSearch');
        return call.paged((page) => call.mailora.contacts.list({ ...(q ? { q } : {}), ...page }));
      },
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update a contact',
      description: 'Change some fields of a contact',
      run: async (call) => asData(await call.mailora.contacts.update({ contactId: call.text('contactId'), ...call.fields('updateFields') })),
    },
  ],
  fields: [
    { displayName: 'Contact ID', name: 'contactId', type: 'string', default: '', required: true, for: ['delete', 'get', 'update'] },
    { displayName: 'Email', name: 'email', type: 'string', placeholder: 'name@email.com', default: '', required: true, for: ['create'] },
    { displayName: 'Search', name: 'contactSearch', type: 'string', default: '', description: 'Leave empty for the whole address book', for: ['getAll'] },
    ...listFields('getAll'),
    { displayName: 'Additional Fields', name: 'contactFields', type: 'collection', placeholder: 'Add Field', default: {}, options: details, for: ['create'] },
    {
      displayName: 'Update Fields',
      name: 'updateFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [...details.slice(0, 2), { displayName: 'Email', name: 'email', type: 'string', placeholder: 'name@email.com', default: '' }, ...details.slice(2)],
      for: ['update'],
    },
  ],
};
