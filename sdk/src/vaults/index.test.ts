import { describe, expect, it, vi } from 'vitest';
import { Mailora } from '../index.js';
import { createPassword, describeItem, MASK, maskItem, oneTimeCode, openVaults, splitApiKey, VaultError, type VaultItem } from './index.js';

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const SECRET = Buffer.from(new Uint8Array(48).fill(7)).toString('base64url');

describe('vault API keys', () => {
  it('splits the key at the first dot, and leaves an OAuth token whole', () => {
    expect(splitApiKey(` mlr_live_abc.${SECRET}\n`)).toEqual({ token: 'mlr_live_abc', secret: SECRET });
    expect(splitApiKey('mlr_live_abc')).toEqual({ token: 'mlr_live_abc', secret: null });
    expect(splitApiKey('header.payload.signature')).toEqual({ token: 'header.payload.signature', secret: null });
  });

  it('never sends the secret part, even with the mail client', async () => {
    const sent: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      sent.push(request.url, JSON.stringify([...request.headers]), await request.text());
      return json({ data: [] });
    }) as unknown as typeof fetch;
    const apiKey = `mlr_live_abc.${SECRET}`;
    await new Mailora({ apiKey, fetch: fetchMock }).accounts.list();
    await openVaults({ apiKey, fetch: fetchMock });
    expect(sent.join('\n')).toContain('Bearer mlr_live_abc');
    expect(sent.join('\n')).not.toContain(SECRET);
  });

  it('explains a key without vaults, or cut', async () => {
    const code = (apiKey: string) => openVaults({ apiKey }).then(() => null, (error: VaultError) => error.code);
    expect(await code('mlr_live_abc')).toBe('secret_missing');
    expect(await code(undefined as unknown as string)).toBe('secret_missing');
    expect(await code(`mlr_live_abc.${SECRET.slice(0, 20)}`)).toBe('secret_invalid');
  });
});

describe('Pass helpers', () => {
  it('computes the one-time code of an item', () => {
    const item = { id: 'a', type: 'login', name: 'x', notes: '', tags: [], custom: [], deletedAt: null, fields: { username: '', password: '', urls: [], totp: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' } } as unknown as VaultItem;
    // RFC 6238, SHA-1, T = 59 s.
    expect(oneTimeCode(item, 59_000)?.code).toBe('287082');
    expect(oneTimeCode({ ...item, type: 'note', fields: {} } as unknown as VaultItem)).toBeNull();
  });

  it('hides every secret of an item, and never describes a note by its content', () => {
    const base = { id: 'a', name: 'x', tags: [], deletedAt: null, custom: [{ label: 'PIN', value: '1234', hidden: true }, { label: 'Site', value: 'Lyon', hidden: false }] };
    const login = { ...base, type: 'login', notes: 'recovery', fields: { username: 'ada', password: 'p4ss', urls: ['https://www.example.com/a'], totp: '', passwordUpdatedAt: null } } as unknown as VaultItem;
    const masked = maskItem(login);
    expect(masked.fields).toMatchObject({ username: 'ada', password: MASK, totp: '' });
    expect([masked.notes, masked.custom[0]!.value, masked.custom[1]!.value]).toEqual([MASK, MASK, 'Lyon']);
    expect(login.fields).toMatchObject({ password: 'p4ss' });
    expect(describeItem(login)).toBe('ada · example.com');
    expect(describeItem({ ...base, type: 'note', notes: 'recovery', fields: {} } as unknown as VaultItem)).toBe('');
  });

  it('creates different passwords of the wanted length', () => {
    const [a, b] = [createPassword({ length: 32 }), createPassword({ length: 32 })];
    expect(a).toHaveLength(32);
    expect(a).not.toBe(b);
  });
});
