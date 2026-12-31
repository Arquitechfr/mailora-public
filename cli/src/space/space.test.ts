import { describe, expect, it } from 'vitest';
import { fakeIo, type Answer } from '../test/fakeApi.js';
import { KEYS, VirtualTerminal } from '../test/virtualTerminal.js';
import { runSpace } from './app.js';
import { closest } from './language.js';
import { asCommand, splitWords } from './shell.js';
import { LANGUAGES } from './language.js';

async function open(options: { env?: NodeJS.ProcessEnv; answers?: Record<string, Answer> } = {}) {
  const terminal = new VirtualTerminal();
  const { io, calls } = fakeIo(options);
  const ended = runSpace(io, terminal);
  await terminal.settle(150);
  const submit = async (text: string) => {
    await terminal.type(...text);
    await terminal.settle(80);
    await terminal.type(KEYS.enter);
  };
  return { terminal, calls, ended, submit };
}

describe('interactive space', () => {
  it('shows the day, then leaves with /exit', async () => {
    const { terminal, ended, submit } = await open();
    await terminal.shows('ada@mailora.me · Unread: 2 · Events today: 1 · Tasks due: 2');
    await submit('/exit');
    expect(await ended).toBe(0);
  });

  it('reads and archives a message from the inbox', async () => {
    const { terminal, calls, submit } = await open();
    await submit('/mail');
    await terminal.shows('● Report for Thursday');
    await terminal.type(KEYS.enter);
    await terminal.shows('Here is the report for Thursday.');
    expect(calls.at(-1)).toMatchObject({ path: '/messages/batch', body: { ids: ['m1'], action: 'markRead' } });
    await terminal.type('e');
    await terminal.shows('Archived.');
    expect(calls.filter(({ path }) => path === '/messages/batch').at(-1)).toMatchObject({ body: { ids: ['m1'], action: 'archive' } });
    await terminal.shows('Inbox');
  });

  it('sends nothing before the last step, and keeps the text when going back', async () => {
    const { terminal, calls, submit } = await open();
    const sent = () => calls.filter(({ path, method }) => method === 'POST' && path.endsWith('/send'));
    await submit('/write');
    await terminal.shows('To (separate');
    await submit('grace@example.com, linus@example.com');
    await terminal.shows('Subject');
    await submit('Hello');
    await terminal.shows('ctrl+s');
    await terminal.type(...'First line', KEYS.enter, ...'Second line', KEYS.ctrlS);
    await terminal.shows('Send this message?');
    await terminal.type(KEYS.esc);
    await terminal.shows('Second line');
    await terminal.type(KEYS.ctrlS);
    await terminal.shows('Send this message?');
    expect(sent()).toEqual([]);
    await terminal.type(KEYS.enter);
    await terminal.shows('Sent to grace@example.com');
    expect(sent()).toMatchObject([{ body: { to: ['grace@example.com', 'linus@example.com'], subject: 'Hello', text: 'First line\nSecond line' } }]);
  });

  it('searches everywhere with plain words', async () => {
    const { terminal, submit } = await open();
    await submit('grace');
    await terminal.shows('Results for “grace”');
    expect(terminal.text()).toContain('Contacts · grace@example.com');
  });

  it('runs a command of the terminal', async () => {
    const { terminal, calls, submit } = await open();
    await submit('tasks add "Buy bread" --priority high');
    await terminal.shows('Added “Buy bread”.');
    expect(calls.at(-1)).toMatchObject({ path: '/tasks', body: { title: 'Buy bread', priority: 1 } });
    await submit('run -- ls');
    await terminal.shows('does not run in this space');
  });

  it('speaks the language of the person, to the server too', async () => {
    const { terminal, calls, submit } = await open({ env: { MAILORA_LANG: 'fr_FR.UTF-8' } });
    await terminal.shows('Non lus : 2');
    expect(calls.every(({ language }) => language === 'fr')).toBe(true);
    await submit('/tasks');
    await terminal.shows('Tâches');
  });

  it('explains a refused key and a missing one', async () => {
    const refused = await open({ answers: { 'GET /accounts': () => Response.json({}, { status: 401 }), 'GET /calendars/events': () => Response.json({}, { status: 401 }), 'GET /tasks': () => Response.json({}, { status: 401 }) } });
    await refused.terminal.shows('Mailora refused this access');
    const none = await open({ env: { MAILORA_API_KEY: '' } });
    await none.terminal.shows('How do you want to sign in?');
    await none.terminal.type(KEYS.esc);
    await none.terminal.shows('Not connected. Type /login');
    // A view that needs the account asks again, instead of failing.
    await none.submit('/mail');
    await none.terminal.shows('How do you want to sign in?');
    expect(none.calls).toEqual([]);
  });

  it('leaves with Ctrl+C twice, and once only goes back', async () => {
    const { terminal, ended, submit } = await open();
    await submit('/tasks');
    await terminal.shows('Send the invoice');
    await terminal.type(KEYS.ctrlC);
    await terminal.settle();
    expect(terminal.text()).not.toContain('esc back');
    await terminal.type(KEYS.ctrlC);
    await terminal.shows('Ctrl+C again');
    await terminal.type(KEYS.ctrlC);
    expect(await ended).toBe(0);
  });

  it('never lets a message act on the terminal', async () => {
    const { terminal, submit } = await open({ answers: { 'GET /messages/m1': () => ({ subject: 'x\u001b[2J', text: '\u001b]0;owned\u0007\u001b[2Jhidden', from: { address: 'a@b.c' }, to: [], cc: [], attachments: [], seen: true, date: new Date().toISOString() }) } });
    await submit('/mail');
    await terminal.shows('Report');
    await terminal.type(KEYS.enter);
    await terminal.shows(']0;owned');
    expect(terminal.text()).toContain('hidden');
  });
});

describe('words typed in the space', () => {
  it('splits like a shell', () => {
    expect(splitWords(`mail send --subject "Hello \\"you\\"" --text 'a b' c\\ d C:\\Temp ""`)).toEqual(['mail', 'send', '--subject', 'Hello "you"', '--text', 'a b', 'c d', 'C:\\Temp', '']);
  });
  it('tells a command from a search', () => {
    expect(asCommand('mail list --unread')).toEqual(['mail', 'list', '--unread']);
    expect(asCommand('mailora tasks')).toEqual(['tasks']);
    expect(['mail from Ada', 'invoice', 'drive to Lyon', 'status of the order'].map(asCommand)).toEqual([null, null, null, null]);
  });
});

describe('languages', () => {
  it('picks the closest one', () => {
    expect(['fr_CA.UTF-8', 'pt_PT', 'de-AT', 'nl_NL', undefined].map(closest)).toEqual(['fr', 'pt-BR', 'de', null, null]);
  });
  it('keeps the same variables in every language', () => {
    const names = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([name]) => name).sort();
    for (const [language, texts] of Object.entries(LANGUAGES)) {
      for (const [key, text] of Object.entries(LANGUAGES.en)) expect([language, key, names(texts[key as keyof typeof texts])]).toEqual([language, key, names(text)]);
    }
  });
});
