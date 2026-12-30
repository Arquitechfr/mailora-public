import { credentialsPath, deleteCredentials, saveCredentials } from '../credentials.js';
import { diagnose } from '../commands/doctor.js';
import { eventsBetween } from '../commands/calendar.js';
import { dueToday } from '../commands/tasks.js';
import { apiFor } from '../credentials.js';
import { UsageError } from '../io.js';
import { install, latestRelease } from '../update/install.js';
import { compareVersions } from '../update/versions.js';
import { VERSION } from '../version.js';
import { DEVELOPERS_URL, type Context } from './context.js';
import { LANGUAGE_NAMES, saveLanguage, translator, type Language } from './language.js';
import type { Texts } from './texts/en.js';
import { bookingView, calendarView, contactsView, tasksView } from './views/agenda.js';
import { compose } from './views/compose.js';
import { mailView } from './views/mail.js';
import { driveView, passView, passwordView } from './views/vaults.js';

export interface Slash {
  name: string;
  text: keyof Texts;
  /** Takes a text after its name. */
  search?: true;
  run: (context: Context, text: string) => Promise<void>;
}

async function login(context: Context): Promise<void> {
  const { ui, io } = context;
  const { t } = ui;
  const apiKey = (await ui.ask(t('askKey', { url: DEVELOPERS_URL }), { secret: true }))?.trim();
  if (!apiKey) return;
  if (!apiKey.startsWith('mlr_')) return ui.failure(t('keyStart'));
  const baseUrl = io.env.MAILORA_API_URL || undefined;
  const key = await context.attempt(t('checking'), apiFor(io, { apiKey, baseUrl }).credentials.get());
  if (!key) return;
  await saveCredentials(io, { apiKey, baseUrl });
  await context.reconnect();
  ui.print(`${ui.theme.good('✓')} ${t('connected', { name: ui.plain(key.name) })}${io.env.MAILORA_API_KEY ? `\n${t('envKey')}` : ''}`);
  await summary(context);
}

async function logout(context: Context): Promise<void> {
  const { ui, io } = context;
  await deleteCredentials(io);
  await context.reconnect();
  ui.print(`${ui.t('disconnected', { url: DEVELOPERS_URL })}${io.env.MAILORA_API_KEY ? `\n${ui.t('envKey')}` : ''}`);
}

async function status(context: Context): Promise<void> {
  const { ui } = context;
  const { dim, bold } = ui.theme;
  const key = await context.attempt(ui.t('loading'), () => context.api.credentials.get());
  if (!key) return;
  const vaults = context.opensVaults ? await context.attempt(ui.t('opening'), context.vaults()) : null;
  ui.print([
    bold(ui.plain(key.name)), dim(context.io.env.MAILORA_API_KEY ? 'MAILORA_API_KEY' : credentialsPath(context.io)),
    `${ui.t('permissions')}: ${key.scopes.join(', ')}`,
    ...(vaults ? vaults.list().map((vault) => `${vault.app === 'pass' ? 'Pass' : 'Drive'}: ${ui.plain(vault.name)}`) : []),
  ].join('\n'));
}

async function doctor(context: Context): Promise<void> {
  const { ui, io } = context;
  const checks = await context.attempt(ui.t('checking'), diagnose(io));
  const { good, bad, coral } = ui.theme;
  const marks = { pass: good('✓'), warn: coral('!'), fail: bad('✗') };
  if (checks) ui.print(checks.map(({ name, status: state, detail }) => `${marks[state]} ${name.padEnd(12)}${ui.plain(detail)}`).join('\n'));
}

async function update(context: Context): Promise<void> {
  const { ui, io } = context;
  const release = await context.attempt(ui.t('checking'), latestRelease(io, 10_000));
  if (!release || compareVersions(release.version, VERSION) <= 0) {
    if (release) ui.print(ui.t('latest', { version: VERSION }));
    return;
  }
  const { version } = release;
  if (await context.attempt(ui.t('installing', { version }), async () => { await install(io, release); return true; })) ui.print(`${ui.theme.good('✓')} ${ui.t('installed', { version })}`);
}

async function language(context: Context): Promise<void> {
  const { ui } = context;
  const languages = Object.keys(LANGUAGE_NAMES) as Language[];
  const picked = await ui.choose(ui.t('chooseLanguage'), languages.map((value) => ({ value, label: LANGUAGE_NAMES[value] })), { at: languages.indexOf(context.language) });
  if (!picked) return;
  context.language = picked.value;
  ui.t = translator(picked.value);
  await saveLanguage(context.io, picked.value);
  ui.print(`${ui.theme.good('✓')} ${LANGUAGE_NAMES[picked.value]}`);
}

async function listen(context: Context): Promise<void> {
  const { ui } = context;
  const { t, theme } = ui;
  await context.attempt(`${t('listening')} (esc)`, async (signal) => {
    for await (const event of context.api.listen({ signal, includeObject: true, onReconnect: () => ui.print(theme.dim(t('connectionLost'))) })) {
      const object = (event.data.object ?? {}) as { subject?: string; title?: string; name?: string; from?: { name?: string; address?: string } };
      const what = [object.from?.name || object.from?.address, object.subject ?? object.title ?? object.name].filter(Boolean).join(' · ');
      ui.print(`${theme.dim(context.date(event.timestamp, { timeStyle: 'short' }))} ${theme.coral(event.type)} ${ui.plain(what)}`);
    }
  });
}

function help(context: Context): void {
  const { ui } = context;
  const { coral, dim } = ui.theme;
  ui.print([...SLASH.map(({ name, text }) => `${coral(`/${name}`.padEnd(12))}${ui.t(text)}`), '', ui.t('helpKeys'), ui.t('helpCli'), dim('https://mailora.me/developers')].join('\n'));
}

/** Leaves the space, from anywhere. */
export class Exit extends Error {}

export const SLASH: Slash[] = [
  { name: 'mail', text: 'cmdMail', search: true, run: mailView },
  { name: 'write', text: 'cmdWrite', run: (context) => compose(context) },
  { name: 'calendar', text: 'cmdCalendar', run: calendarView },
  { name: 'tasks', text: 'cmdTasks', run: tasksView },
  { name: 'contacts', text: 'cmdContacts', search: true, run: contactsView },
  { name: 'booking', text: 'cmdBooking', run: bookingView },
  { name: 'pass', text: 'cmdPass', search: true, run: passView },
  { name: 'drive', text: 'cmdDrive', run: driveView },
  { name: 'password', text: 'cmdPassword', run: passwordView },
  { name: 'listen', text: 'cmdListen', run: listen },
  { name: 'login', text: 'cmdLogin', run: login },
  { name: 'logout', text: 'cmdLogout', run: logout },
  { name: 'status', text: 'cmdStatus', run: status },
  { name: 'doctor', text: 'cmdDoctor', run: doctor },
  { name: 'update', text: 'cmdUpdate', run: update },
  { name: 'language', text: 'cmdLanguage', run: language },
  { name: 'help', text: 'cmdHelp', run: async (context) => help(context) },
  { name: 'clear', text: 'cmdClear', run: async ({ ui }) => ui.clear() },
  { name: 'exit', text: 'cmdExit', run: async () => { throw new Exit(); } },
];

/** The day at a glance. What the key may not read is left out. */
export async function summary(context: Context): Promise<void> {
  const { ui } = context;
  const { t, theme } = ui;
  if (!context.connected) return ui.print(t('welcome', { url: DEVELOPERS_URL }));
  let failure: unknown = null;
  const skip = (error: unknown) => {
    // A missing permission is a choice of the person, anything else deserves a word.
    if ((error as { status?: number }).status !== 403 && !(error instanceof UsageError)) failure ??= error;
    return null;
  };
  const line = await context.attempt(t('loading'), async () => {
    const { api } = context;
    const account = await context.account().catch(skip);
    const [folders, events, tasks] = await Promise.all([
      account ? api.folders.list({ accountId: account.id }).catch(skip) : null,
      eventsBetween(api, new Date(), 1).catch(skip),
      dueToday(api).catch(skip),
    ]);
    if (!account && !events && !tasks && failure) throw failure;
    const inbox = folders?.data.find((folder) => folder.specialUse === '\\Inbox' || folder.path.toUpperCase() === 'INBOX');
    return [
      account && theme.bold(ui.plain(account.email)), inbox && t('unread', { n: inbox.unread ?? 0 }),
      events && t('eventsToday', { n: events.length }), tasks && t('tasksDue', { n: tasks.length }),
    ].filter(Boolean).join(theme.dim(' · '));
  });
  if (line) ui.print(line);
}
