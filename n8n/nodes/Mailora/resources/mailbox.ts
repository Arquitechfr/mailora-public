import { asData } from '../shared/api';
import { attachmentsOf } from '../shared/attachments';
import { Call, listFields, mailboxField, type Resource } from '../shared/call';
import { copies } from '../shared/mail';

export const mailbox: Resource = {
  name: 'Mailbox',
  value: 'mailbox',
  operations: [
    {
      name: 'Get Automatic Reply',
      value: 'getAutoReply',
      action: 'Get the automatic reply of a mailbox',
      description: 'Get the out-of-office reply and its dates',
      run: async (call) => asData(await call.mailora.autoReply.get({ accountId: call.text('accountId') })),
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many mailboxes',
      description: 'List the mailboxes this API key may use',
      run: async (call) => call.limited((await call.mailora.accounts.list()).data),
    },
    {
      name: 'Set Automatic Reply',
      value: 'setAutoReply',
      action: 'Set the automatic reply of a mailbox',
      description: 'Turn the out-of-office reply on or off',
      run: async (call) => {
        const { from, until, ...texts } = call.fields('autoReplyFields') as Record<string, string>;
        return asData(
          await call.mailora.autoReply.set({
            accountId: call.text('accountId'),
            enabled: call.get<boolean>('enabled'),
            ...texts,
            ...(from === undefined ? {} : { from: from ? call.instant(from) : null }),
            ...(until === undefined ? {} : { until: until ? call.instant(until) : null }),
          }),
        );
      },
    },
  ],
  fields: [
    ...listFields('getAll'),
    mailboxField('getAutoReply', 'setAutoReply'),
    { displayName: 'Enabled', name: 'enabled', type: 'boolean', default: true, description: 'Whether Mailora answers automatically', for: ['setAutoReply'] },
    {
      displayName: 'Update Fields',
      name: 'autoReplyFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      description: 'What you leave out keeps its current value',
      options: [
        { displayName: 'Content', name: 'content', type: 'string', typeOptions: { rows: 4 }, default: '' },
        { displayName: 'From', name: 'from', type: 'dateTime', default: '', description: 'First day. Empty: at once.' },
        { displayName: 'Subject', name: 'subject', type: 'string', default: '' },
        { displayName: 'Until', name: 'until', type: 'dateTime', default: '', description: 'Last day. Empty: until you turn it off.' },
      ],
      for: ['setAutoReply'],
    },
  ],
};

export const folder: Resource = {
  name: 'Folder',
  value: 'folder',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create a folder',
      description: 'Create a mail folder',
      run: async (call) => {
        const [accountId, path] = [call.text('accountId'), call.text('path')];
        await call.mailora.folders.create({ accountId, path });
        return { accountId, path };
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many folders',
      description: 'List the folders of a mailbox with their unread count',
      run: async (call) => call.limited((await call.mailora.folders.list({ accountId: call.text('accountId') })).data),
    },
  ],
  fields: [
    mailboxField('create', 'getAll'),
    ...listFields('getAll'),
    { displayName: 'Path', name: 'path', type: 'string', default: '', required: true, placeholder: 'e.g. Clients/2026', for: ['create'] },
  ],
};

async function draftBody(call: Call) {
  const { attachments, html, inReplyTo, subject, text, to, ...addresses } = call.fields('draftFields') as Record<string, string>;
  const recipients = Call.list(to);
  return {
    ...(recipients.length > 0 ? { to: recipients } : {}),
    ...copies(addresses),
    ...(subject ? { subject } : {}),
    ...(text ? { text } : {}),
    ...(html ? { html } : {}),
    ...(inReplyTo ? { inReplyTo } : {}),
    ...(await attachmentsOf(call, attachments)),
  };
}

export const draft: Resource = {
  name: 'Draft',
  value: 'draft',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create a draft',
      description: 'Save a draft to review and send from Mailora',
      run: async (call) => asData(await call.mailora.drafts.create({ accountId: call.text('accountId'), ...(await draftBody(call)) })),
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete a draft',
      description: 'Delete a draft',
      run: async (call) => {
        await call.mailora.drafts.delete({ messageId: call.text('draftId') });
        return { deleted: true };
      },
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update a draft',
      description: 'Replace the whole content of a draft',
      run: async (call) => asData(await call.mailora.drafts.update({ messageId: call.text('draftId'), ...(await draftBody(call)) })),
    },
  ],
  fields: [
    mailboxField('create'),
    { displayName: 'Draft ID', name: 'draftId', type: 'string', default: '', required: true, description: 'Message ID of the draft, found by listing the Drafts folder', for: ['delete', 'update'] },
    {
      displayName: 'Content',
      name: 'draftFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [
        { displayName: 'Attachments', name: 'attachments', type: 'string', default: '', placeholder: 'e.g. data', description: 'Names of the input binary fields to attach, separated by commas' },
        { displayName: 'BCC', name: 'bcc', type: 'string', default: '', description: 'Addresses, separated by commas' },
        { displayName: 'CC', name: 'cc', type: 'string', default: '', description: 'Addresses, separated by commas' },
        { displayName: 'HTML', name: 'html', type: 'string', typeOptions: { rows: 4 }, default: '' },
        { displayName: 'In Reply To', name: 'inReplyTo', type: 'string', default: '', description: 'Message-ID header of the email being answered' },
        { displayName: 'Subject', name: 'subject', type: 'string', default: '' },
        { displayName: 'Text', name: 'text', type: 'string', typeOptions: { rows: 4 }, default: '' },
        { displayName: 'To', name: 'to', type: 'string', default: '', description: 'Addresses, separated by commas' },
      ],
      for: ['create', 'update'],
    },
  ],
};
