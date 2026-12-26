import type { IDataObject } from 'n8n-workflow';
import { asData } from '../shared/api';
import { attachmentsOf } from '../shared/attachments';
import { Call, listFields, mailboxField, picker, type Resource } from '../shared/call';
import { content, copies, sendOptions } from '../shared/mail';

type Action = Parameters<Call['mailora']['messages']['batch']>[0]['action'];

export const message: Resource = {
  name: 'Message',
  value: 'message',
  operations: [
    {
      name: 'Download Attachment',
      value: 'downloadAttachment',
      action: 'Download an attachment',
      description: 'Get an attachment as a binary file',
      run: async (call) => {
        const [messageId, part] = [call.text('messageId'), call.text('part')];
        const { attachments } = await call.mailora.messages.get({ messageId, maxChars: 1000 });
        const known = attachments.find((attachment) => attachment.part === part);
        const file = (await call.mailora.attachments.download({ messageId, part })) as Blob;
        const buffer = Buffer.from(await file.arrayBuffer());
        const binary = await call.node.helpers.prepareBinaryData(buffer, known?.filename ?? `attachment-${part}`, known?.contentType);
        return { json: { messageId, part, fileName: binary.fileName, size: buffer.length }, binary: { [call.text('binaryPropertyName')]: binary } };
      },
    },
    {
      name: 'Forward',
      value: 'forward',
      action: 'Forward a message',
      description: 'Forward a message, without its attachments',
      run: async (call) => {
        const { cc } = copies(call.fields('forwardFields'));
        const body = { messageId: call.text('messageId'), to: call.list('to'), text: call.text('forwardText'), ...(cc ? { cc } : {}) };
        return asData(await call.mailora.messages.forward({ ...body, 'Idempotency-Key': call.idempotencyKey(body) }));
      },
    },
    {
      name: 'Get',
      value: 'get',
      action: 'Get a message',
      description: 'Get the content of a message, without marking it as read',
      run: async (call) => asData(await call.mailora.messages.get({ messageId: call.text('messageId'), format: call.get<'text' | 'html'>('format') })),
    },
    {
      name: 'Get Conversation',
      value: 'getThread',
      action: 'Get the conversation of a message',
      description: 'Get every message of the same conversation',
      run: async (call) => (await call.mailora.messages.thread({ messageId: call.text('messageId') })).data.map(asData),
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many messages',
      description: 'List the messages of a folder, newest first',
      run: async (call) => {
        const query = { accountId: call.text('accountId'), folder: call.text('folder') || 'INBOX', ...(call.get<boolean>('unread') ? { unread: true } : {}) };
        return call.paged((page) => call.mailora.messages.list({ ...query, ...page }));
      },
    },
    {
      name: 'Reply',
      value: 'reply',
      action: 'Reply to a message',
      description: 'Reply in the same conversation, with the original quoted',
      run: async (call) => {
        const { attachments: files, replyAll } = call.fields('replyFields');
        const body = { messageId: call.text('messageId'), ...content(call), ...(replyAll ? { replyAll: true } : {}), ...(await attachmentsOf(call, files)) };
        return asData(await call.mailora.messages.reply({ ...body, 'Idempotency-Key': call.idempotencyKey(body) }));
      },
    },
    {
      name: 'Schedule',
      value: 'schedule',
      action: 'Schedule a message',
      description: 'Send an email later',
      run: async (call) => {
        const body = { accountId: call.text('accountId'), to: call.list('to'), subject: call.text('subject'), ...content(call), ...(await sendOptions(call)), sendAt: call.instant(call.get('sendAt')) };
        return asData(await call.mailora.messages.schedule({ ...body, 'Idempotency-Key': call.idempotencyKey(body) }));
      },
    },
    {
      name: 'Search',
      value: 'search',
      action: 'Search messages',
      description: 'Search in subjects and addresses, in one mailbox or in all of them',
      run: async (call) => {
        const { accountId, folder } = call.fields('searchFields') as { accountId?: string; folder?: string };
        const query = { q: call.text('q'), ...(accountId ? { accountId } : {}), ...(folder ? { folder } : {}) };
        return call.paged((page) => call.mailora.messages.search({ ...query, ...page }));
      },
    },
    {
      name: 'Send',
      value: 'send',
      action: 'Send a message',
      description: 'Send an email now',
      run: async (call) => {
        const body = { accountId: call.text('accountId'), to: call.list('to'), subject: call.text('subject'), ...content(call), ...(await sendOptions(call)) };
        return asData(await call.mailora.messages.send({ ...body, 'Idempotency-Key': call.idempotencyKey(body) }));
      },
    },
    {
      name: 'Set Tags',
      value: 'setTags',
      action: 'Set the tags of a message',
      description: 'Replace the tags of a message',
      run: async (call) => {
        const [messageId, tags] = [call.text('messageId'), call.get<string[]>('tags', [])];
        await call.mailora.messages.setTags({ messageId, tags });
        return { messageId, tags };
      },
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update messages',
      description: 'Mark as read, flag, archive, move or delete up to 100 messages',
      run: async (call) => {
        const action = call.get<Action>('messageAction');
        const destination = action === 'move' ? { destination: call.text('destination') } : {};
        return asData(await call.mailora.messages.batch({ ids: call.list('messageIds'), action, ...destination })) as IDataObject;
      },
    },
  ],
  fields: [
    mailboxField('getAll', 'send', 'schedule'),
    { ...picker('Folder Name or ID', 'folder', 'getFolders', { default: 'INBOX', typeOptions: { loadOptionsDependsOn: ['accountId'] } }), for: ['getAll'] },
    { displayName: 'Only Unread', name: 'unread', type: 'boolean', default: false, description: 'Whether to return only the messages not read yet', for: ['getAll'] },
    {
      displayName: 'Search',
      name: 'q',
      type: 'string',
      default: '',
      required: true,
      placeholder: 'e.g. from:ada invoice has:attachment',
      description: 'Words of the subject or addresses. Operators: from:, to:, subject:, is:unread, is:read, is:flagged, has:attachment, before:YYYY-MM-DD, since:YYYY-MM-DD.',
      for: ['search'],
    },
    ...listFields('getAll', 'search'),
    {
      displayName: 'Options',
      name: 'searchFields',
      type: 'collection',
      placeholder: 'Add option',
      default: {},
      options: [
        { displayName: 'Folder', name: 'folder', type: 'string', default: '', placeholder: 'e.g. INBOX', description: 'Only the folder with this path' },
        picker('Mailbox Name or ID', 'accountId', 'getMailboxes', { description: 'Only this mailbox' }),
      ],
      for: ['search'],
    },
    {
      displayName: 'Message ID',
      name: 'messageId',
      type: 'string',
      default: '',
      required: true,
      description: 'ID given by the trigger, a search or a list',
      for: ['get', 'getThread', 'reply', 'forward', 'setTags', 'downloadAttachment'],
    },
    {
      displayName: 'Format',
      name: 'format',
      type: 'options',
      options: [{ name: 'HTML and Text', value: 'html' }, { name: 'Text', value: 'text' }],
      default: 'text',
      for: ['get'],
    },
    { displayName: 'Attachment Part', name: 'part', type: 'string', default: '', required: true, placeholder: 'e.g. 2', description: 'Value of "part" in the attachments of the message', for: ['downloadAttachment'] },
    { displayName: 'Put Output File in Field', name: 'binaryPropertyName', type: 'string', default: 'data', required: true, hint: 'The name of the output binary field to put the file in', for: ['downloadAttachment'] },
    { displayName: 'To', name: 'to', type: 'string', default: '', required: true, placeholder: 'e.g. ada@example.com, grace@example.com', description: 'Addresses, separated by commas', for: ['send', 'schedule', 'forward'] },
    { displayName: 'Subject', name: 'subject', type: 'string', default: '', for: ['send', 'schedule'] },
    { displayName: 'Text', name: 'text', type: 'string', typeOptions: { rows: 5 }, default: '', required: true, description: 'Content in plain text, always sent', for: ['send', 'schedule', 'reply'] },
    { displayName: 'Text', name: 'forwardText', type: 'string', typeOptions: { rows: 5 }, default: '', description: 'Written above the forwarded message', for: ['forward'] },
    { displayName: 'HTML', name: 'html', type: 'string', typeOptions: { rows: 5 }, default: '', description: 'Same content with formatting. The plain text is kept for readers without HTML.', for: ['send', 'schedule', 'reply'] },
    { displayName: 'Send At', name: 'sendAt', type: 'dateTime', default: '', required: true, description: 'Read in the time zone of the workflow', for: ['schedule'] },
    {
      displayName: 'Additional Fields',
      name: 'sendFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [
        { displayName: 'Attachments', name: 'attachments', type: 'string', default: '', placeholder: 'e.g. data', description: 'Names of the input binary fields to attach, separated by commas' },
        { displayName: 'BCC', name: 'bcc', type: 'string', default: '', description: 'Addresses, separated by commas' },
        { displayName: 'CC', name: 'cc', type: 'string', default: '', description: 'Addresses, separated by commas' },
        { displayName: 'From', name: 'from', type: 'string', default: '', description: 'One of the aliases of the mailbox. Default: its main address.' },
        { displayName: 'In Reply To', name: 'inReplyTo', type: 'string', default: '', description: 'Message-ID header of the email being answered. Prefer the Reply operation.' },
        { displayName: 'Reply To', name: 'replyTo', type: 'string', default: '', description: 'Address that receives the answers' },
      ],
      for: ['send', 'schedule'],
    },
    {
      displayName: 'Additional Fields',
      name: 'replyFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [
        { displayName: 'Attachments', name: 'attachments', type: 'string', default: '', placeholder: 'e.g. data', description: 'Names of the input binary fields to attach, separated by commas' },
        { displayName: 'Reply to All', name: 'replyAll', type: 'boolean', default: false, description: 'Whether to also answer the other recipients' },
      ],
      for: ['reply'],
    },
    {
      displayName: 'Additional Fields',
      name: 'forwardFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [{ displayName: 'CC', name: 'cc', type: 'string', default: '', description: 'Addresses, separated by commas' }],
      for: ['forward'],
    },
    { displayName: 'Tag Names or IDs', name: 'tags', type: 'multiOptions', typeOptions: { loadOptionsMethod: 'getTags' }, default: [], description: 'Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>', for: ['setTags'] },
    { displayName: 'Message IDs', name: 'messageIds', type: 'string', default: '', required: true, description: 'Up to 100 IDs, separated by commas', for: ['update'] },
    {
      displayName: 'Action',
      name: 'messageAction',
      type: 'options',
      options: [
        { name: 'Add Flag', value: 'flag' },
        { name: 'Archive', value: 'archive' },
        { name: 'Mark as Junk', value: 'junk' },
        { name: 'Mark as Read', value: 'markRead' },
        { name: 'Mark as Unread', value: 'markUnread' },
        { name: 'Move to Folder', value: 'move' },
        { name: 'Move to Trash', value: 'trash' },
        { name: 'Remove Flag', value: 'unflag' },
      ],
      default: 'markRead',
      for: ['update'],
    },
    { displayName: 'Destination Folder', name: 'destination', type: 'string', default: '', required: true, placeholder: 'e.g. Clients/2026', description: 'Path of the folder. Moving changes the ID of a message.', for: ['update'], when: { messageAction: ['move'] } },
  ],
};
