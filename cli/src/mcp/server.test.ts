import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { InMemoryTransport, type JSONRPCMessage } from '@modelcontextprotocol/server';
import type { Vaults } from '@mailora/sdk/vaults';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { insideFolder } from './driveTools.js';
import type { ToolContext } from './result.js';
import { createServer, sharedVaults } from './server.js';

const LOGIN = {
  id: 'i1', type: 'login', name: 'Staging', notes: 'recovery 1234', tags: [], custom: [{ label: 'Token', value: 'tok-42', hidden: true }],
  fields: { username: 'ada', password: 'p4ss', urls: ['https://a.example.com'], totp: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', passwordUpdatedAt: null },
  favorite: false, parentId: null, deletedAt: null, createdAt: '', updatedAt: '',
};
const FILE = { id: 'f1', type: 'file', name: '../evil.txt', path: '/../evil.txt', size: 5, mimeType: 'text/plain', updatedAt: '' };

function fakeVaults() {
  const pass = { id: 'v1', name: 'Work', find: vi.fn(async () => LOGIN), list: vi.fn(async () => [LOGIN]), search: vi.fn(async () => [LOGIN]), update: vi.fn(async () => LOGIN), create: vi.fn(async (_type: string, _input: { fields: { password: string } }) => LOGIN) };
  const drive = { name: 'Drive', stat: async () => FILE, read: async () => new TextEncoder().encode('hello'), async *stream() { yield new TextEncoder().encode('hello'); } };
  const vaults = { list: () => [{ id: 'v1', app: 'pass', name: 'Work', description: '' }], lockedIds: [], pass: () => pass, drive: () => drive, close: () => undefined };
  return { pass, vaults: vaults as unknown as Vaults };
}

/** Speaks to the server as an assistant does. */
async function connect(options: Partial<ToolContext>) {
  const { pass, vaults } = fakeVaults();
  const server = createServer({ vaults: async () => vaults, reveal: false, readOnly: false, folder: null, ...options });
  const [client, transport] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<number, (message: JSONRPCMessage) => void>();
  client.onmessage = (message) => 'id' in message && waiting.get(message.id as number)?.(message);
  await server.connect(transport);
  await client.start();
  let id = 0;
  const request = (method: string, params: object) =>
    new Promise<Record<string, never>>((resolve) => {
      waiting.set(++id, (message) => resolve((message as unknown as { result: Record<string, never> }).result));
      void client.send({ jsonrpc: '2.0', id, method, params } as JSONRPCMessage);
    });
  await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  await client.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const tools = (await request('tools/list', {})).tools as unknown as { name: string; annotations: { readOnlyHint: boolean } }[];
  return { pass, tools, names: tools.map((tool) => tool.name), call: (name: string, args: object = {}) => request('tools/call', { name, arguments: args }) };
}

describe('local MCP server', () => {
  let folder: string;
  beforeEach(async () => void (folder = await realpath(await mkdtemp(join(tmpdir(), 'mailora-mcp-')))));
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it('keeps secrets out of the conversation unless the user asked', async () => {
    const { names, call } = await connect({});
    const answers = JSON.stringify([await call('pass_get_item', { item: 'Staging' }), await call('pass_search'), await call('list_vaults')]);
    expect(answers).toContain('ada');
    for (const secret of ['p4ss', 'tok-42', 'recovery 1234', 'GEZDGNBV']) expect(answers).not.toContain(secret);
    expect(names).not.toContain('pass_one_time_code');

    const revealed = await connect({ reveal: true });
    expect(JSON.stringify(await revealed.call('pass_get_item', { item: 'Staging' }))).toContain('p4ss');
    expect(revealed.names).toContain('pass_one_time_code');
  });

  it('creates a password without showing it, and never saves the mask', async () => {
    const { pass, call } = await connect({});
    const created = await call('pass_create_item', { type: 'login', name: 'New', fields: { username: 'ada' }, generatePassword: true });
    const { password } = pass.create.mock.calls[0]![1].fields;
    expect(password).toHaveLength(24);
    expect(JSON.stringify(created)).not.toContain(password);
    expect(await call('pass_update_item', { item: 'Staging', fields: { password: '[hidden]' } })).toMatchObject({ isError: true });
    expect(await call('pass_create_item', { type: 'login', name: 'x', fields: { pasword: 'a' } })).toMatchObject({ isError: true });
    expect(pass.update).not.toHaveBeenCalled();
  });

  it('offers only readings with --read-only, and local files only with --folder', async () => {
    const readOnly = await connect({ readOnly: true, folder });
    expect(readOnly.tools.every((tool) => tool.annotations.readOnlyHint)).toBe(true);
    expect(readOnly.names).toContain('drive_download');
    expect((await connect({})).names.filter((name) => /load$/.test(name))).toEqual([]);
  });

  it('writes a download inside the shared folder, whatever its name', async () => {
    const { call } = await connect({ folder });
    await call('drive_download', { path: 'f1' });
    expect(await readFile(join(folder, '.._evil.txt'), 'utf8')).toBe('hello');
    expect(await call('drive_download', { path: 'f1' })).toMatchObject({ isError: true });
    expect(await call('drive_download', { path: 'f1', to: '../out.txt' })).toMatchObject({ isError: true });
  });

  it('refuses every way out of the shared folder', async () => {
    await mkdir(join(folder, 'in'));
    await writeFile(join(folder, 'in', 'a.txt'), '');
    await symlink('/etc', join(folder, 'out'));
    expect(await insideFolder(folder, 'in/a.txt')).toBe(join(folder, 'in', 'a.txt'));
    expect(await insideFolder(folder, 'in/new/b.txt')).toBe(join(folder, 'in', 'new', 'b.txt'));
    for (const path of ['..', '../x', '/etc/passwd', 'out/passwd', 'out/new/x', 'in/../../x']) await expect(insideFolder(folder, path)).rejects.toThrow(/Only files of/);
  });

  it('tries to open the vaults again after a failure', async () => {
    const open = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('ready');
    const shared = sharedVaults(open);
    await expect(shared()).rejects.toThrow('offline');
    expect(await shared()).toBe('ready');
    expect(await shared()).toBe('ready');
    expect(open).toHaveBeenCalledTimes(2);
  });
});
