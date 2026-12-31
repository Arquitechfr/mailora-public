import { mkdirSync, writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { commandsDoc } from '../commandsDoc.js';
import { main } from '../main.js';
import { runSpace } from '../space/app.js';
import { LANGUAGE_NAMES } from '../space/language.js';
import { capture } from './capture.js';
import { fakeIo, type Answer } from './fakeApi.js';
import { KEYS, VirtualTerminal } from './virtualTerminal.js';

/** Images and list of commands of the documentation, drawn from the real program: `pnpm --filter @mailora/cli captures`. */
describe.runIf(process.env.CAPTURES)('captures', () => {
  const folder = new URL('../../../../public-repo/assets/', import.meta.url);
  const save = (name: string, terminal: VirtualTerminal, title = 'mailora') => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(new URL(`${name}.svg`, folder), capture(terminal, title));
  };
  const open = async (rows: number, language = 'en') => {
    const terminal = new VirtualTerminal(92, rows);
    void runSpace(fakeIo({ env: { COLORTERM: 'truecolor', MAILORA_LANG: language } }).io, terminal);
    await terminal.shows('ada@mailora.me');
    return terminal;
  };

  it('writes the list of commands', () => writeFileSync(new URL('../docs/commands.md', folder), commandsDoc()));
  it('draws the space', async () => {
    const terminal = await open(24);
    await terminal.type('/');
    await terminal.shows('Inbox, or search');
    save('space', terminal);
  });
  it('draws the sign-in', async () => {
    const terminal = new VirtualTerminal(92, 24);
    void runSpace(fakeIo({ env: { COLORTERM: 'truecolor', MAILORA_LANG: 'en', MAILORA_API_KEY: '', MAILORA_CONFIG_DIR: '/nonexistent', DISPLAY: ':0', SSH_CONNECTION: '' } }).io, terminal);
    await terminal.shows('How do you want to sign in?');
    await terminal.settle();
    save('sign-in', terminal);
  });
  it.each(Object.keys(LANGUAGE_NAMES))('draws the space for the web page in %s', async (language) => {
    const terminal = await open(24, language);
    await terminal.type('/');
    await terminal.settle();
    save(`../../web/mailora/public/developers/space-${language}`, terminal);
  });
  it('draws the inbox and a search', async () => {
    const terminal = await open(20);
    await terminal.type(...'/mail');
    await terminal.settle();
    await terminal.type(KEYS.enter);
    await terminal.shows('Photos of the lab');
    save('mail', terminal);
    const other = await open(20);
    await other.type(...'invoice', KEYS.enter);
    await other.shows('Results for');
    save('search', other);
  });
  it('draws live events', async () => {
    const event = (id: string, type: string, minutes: number, object: string) => ({ id, type, timestamp: new Date(2026, 11, 30, 9, minutes).toISOString(), data: { id: object } });
    const events = [event('1', 'message.received', 41, 'msg_7Qk2'), event('2', 'task.completed', 43, 'tsk_1Zp8'), event('3', 'booking.created', 47, 'bkg_9Lm4')];
    const answers: Record<string, Answer> = {
      'POST /listeners': () => ({ id: 'l1', events: ['message.received', 'task.completed', 'booking.created'], accountIds: [], includeObject: false, expiresAt: '' }),
      'GET /listeners/l1/events': () => ({ data: events, cursor: 'c' }), 'DELETE /listeners/l1': () => ({ ok: true }), 'POST /hook': () => new Response(null, { status: 204 }),
    };
    const { io, out, err } = fakeIo({ answers });
    const command = ['listen', '--events', 'message.received,task.completed,booking.created', '--forward-to', 'http://localhost:3000/hook', '--secret', 'whsec_ZXhhbXBsZQ==', '--count', '3'];
    await main(io, command);
    const terminal = new VirtualTerminal(92, 12);
    terminal.write(`\u001b[38;2;240;90;53m$\u001b[39m mailora listen --events message.received,task.completed,booking.created \\\r\n    --forward-to http://localhost:3000/hook\r\n\u001b[2m${err().trim()}\u001b[22m\r\n\r\n${out().trim().replaceAll('\n', '\r\n')}`);
    await terminal.settle();
    save('listen', terminal);
  });
});
