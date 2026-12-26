import type { FileContent } from '@mailora/sdk/vaults';
import { asData } from '../shared/api';
import { listFields, picker, type Call, type Resource } from '../shared/call';

const spaceOf = async (call: Call) => (await call.vaults()).drive(call.optional('driveId'));

export const drive: Resource = {
  name: 'Drive File',
  value: 'drive',
  operations: [
    {
      name: 'Create Folder',
      value: 'createFolder',
      action: 'Create a drive folder',
      description: 'Create a folder and the missing ones above it',
      run: async (call) => asData((await (await spaceOf(call)).mkdir(call.text('path'))) ?? { path: '/' }),
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete a drive file or folder',
      description: 'Move a file or a folder to the trash',
      run: async (call) => {
        const path = call.text('path');
        await (await spaceOf(call)).trash(path);
        return { path, deleted: true };
      },
    },
    {
      name: 'Download',
      value: 'download',
      action: 'Download a drive file',
      description: 'Decrypt a file into a binary field',
      run: async (call) => {
        const space = await spaceOf(call);
        const path = call.text('path');
        const content = await space.read(path);
        const entry = (await space.stat(path))!;
        const binary = await call.node.helpers.prepareBinaryData(Buffer.from(content), entry.name, entry.mimeType || undefined);
        return { json: asData(entry), binary: { [call.text('binaryPropertyName')]: binary } };
      },
    },
    {
      name: 'Get',
      value: 'get',
      action: 'Get the details of a drive file',
      description: 'Get the name, size and date of a file or a folder',
      run: async (call) => {
        const entry = await (await spaceOf(call)).stat(call.text('path'));
        return entry ? { exists: true, ...entry } : { exists: false, path: call.text('path') };
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many drive files',
      description: 'List the content of a folder',
      run: async (call) => call.limited(await (await spaceOf(call)).entriesIn(call.text('folderPath') || '/', { recursive: call.get<boolean>('recursive') })),
    },
    {
      name: 'Move',
      value: 'move',
      action: 'Move a drive file or folder',
      description: 'Move or rename a file or a folder',
      run: async (call) => asData(await (await spaceOf(call)).move(call.text('path'), call.text('newPath'))),
    },
    {
      name: 'Upload',
      value: 'upload',
      action: 'Upload a drive file',
      description: 'Encrypt and save a file. On an existing file, adds a version.',
      run: async (call) => {
        const space = await spaceOf(call);
        if (call.get<string>('source') === 'text') return asData(await space.write(call.text('path'), call.get<string>('fileContent')));
        const { helpers } = call.node;
        const field = call.text('inputPropertyName');
        const { fileName, mimeType } = helpers.assertBinaryData(call.index, field);
        const content: FileContent = new Uint8Array(await helpers.getBinaryDataBuffer(call.index, field));
        const path = call.text('path');
        return asData(await space.write(path.endsWith('/') ? `${path}${fileName ?? 'file'}` : path, content, { mimeType }));
      },
    },
  ],
  fields: [
    { ...picker('Drive Space Name or ID', 'driveId', 'getDriveSpaces', { description: 'Leave empty when the API key opens a single space' }), for: ['createFolder', 'delete', 'download', 'get', 'getAll', 'move', 'upload'] },
    { displayName: 'Path', name: 'path', type: 'string', default: '', required: true, placeholder: 'e.g. /Invoices/2026.pdf', description: 'From the root of the space. For an upload, end with / to keep the name of the file.', for: ['createFolder', 'delete', 'download', 'get', 'move', 'upload'] },
    { displayName: 'New Path', name: 'newPath', type: 'string', default: '', required: true, description: 'New path, or an existing folder to move into', for: ['move'] },
    { displayName: 'Folder', name: 'folderPath', type: 'string', default: '/', for: ['getAll'] },
    { displayName: 'Include Subfolders', name: 'recursive', type: 'boolean', default: false, description: 'Whether to also list what the subfolders contain', for: ['getAll'] },
    ...listFields('getAll'),
    { displayName: 'Put Output File in Field', name: 'binaryPropertyName', type: 'string', default: 'data', required: true, hint: 'The name of the output binary field to put the file in', for: ['download'] },
    { displayName: 'Content', name: 'source', type: 'options', noDataExpression: true, options: [{ name: 'Binary File', value: 'binary' }, { name: 'Text', value: 'text' }], default: 'binary', for: ['upload'] },
    { displayName: 'Input Binary Field', name: 'inputPropertyName', type: 'string', default: 'data', required: true, hint: 'The name of the input binary field containing the file to upload', for: ['upload'], when: { source: ['binary'] } },
    { displayName: 'Text', name: 'fileContent', type: 'string', typeOptions: { rows: 5 }, default: '', for: ['upload'], when: { source: ['text'] } },
  ],
};
