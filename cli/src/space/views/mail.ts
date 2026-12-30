import { nameOf, saveAttachments, type Message } from '../../commands/mail.js';
import type { Context } from '../context.js';
import { openPage } from '../system.js';
import type { Choice, Keys } from '../ui.js';
import { compose, forward, reply } from './compose.js';

const PAGE = 50;
const LABEL_WIDTH = 17;

export const messageChoice = (context: Context, message: Message): Choice<Message> => ({
  value: message,
  label: `${message.seen ? '  ' : '● '}${message.flagged ? '★ ' : ''}${message.subject || context.ui.t('noSubject')}`,
  description: `${nameOf(message.from)} · ${context.date(message.date)}`,
});

/** Messages of a folder, or answers to a search. */
export async function mailView(context: Context, search = ''): Promise<void> {
  const { ui } = context;
  const { t } = ui;
  let folder: string | undefined;
  let query = search;
  let page = 1;
  let at = 0;
  let list: { data: Message[]; hasMore: boolean } | null = null;
  for (;;) {
    list ??= await context.attempt(t('loading'), async () => query
      ? context.api.messages.search({ q: query, page, limit: PAGE })
      : context.api.messages.list({ accountId: (await context.account()).id, page, limit: PAGE, ...(folder ? { folder } : {}) }));
    if (!list) return;
    const { data, hasMore } = list;
    const keys: Keys = { n: t('keyWrite'), ...(data.length > 0 ? { e: t('keyArchive'), d: t('keyTrash') } : {}), s: t('keySearch'), o: t('keyFolder'), ...(hasMore ? { m: t('keyMore') } : {}) };
    const title = query ? t('results', { text: query }) : (folder ?? t('inbox'));
    const picked = await ui.choose(title, data.map((message) => messageChoice(context, message)), { keys, at });
    if (!picked) return;
    at = picked.index;
    const { key, value } = picked;
    if (key === 'enter') {
      if (await openMessage(context, value)) list = null;
    } else if (key === 'n') await compose(context);
    else if (key === 'e' || key === 'd') {
      if (await sort(context, value, key === 'e' ? 'archive' : 'trash')) list = null;
    } else if (key === 'm') [page, at, list] = [page + 1, 0, null];
    else if (key === 's') {
      const typed = await ui.ask(t('askSearch'), { value: query });
      if (typed !== null) [query, page, at, list] = [typed, 1, 0, null];
    } else if (key === 'o') {
      const chosen = await pickFolder(context);
      if (chosen) [folder, query, page, at, list] = [chosen, '', 1, 0, null];
    }
  }
}

async function pickFolder(context: Context): Promise<string | null> {
  const { ui } = context;
  const folders = await context.attempt(ui.t('loading'), async () => context.api.folders.list({ accountId: (await context.account()).id }));
  if (!folders) return null;
  const picked = await ui.choose(ui.t('folders'), folders.data.map((folder) => ({ value: folder.path, label: folder.name, description: folder.unread ? ui.t('unread', { n: folder.unread }) : '' })));
  return picked?.value ?? null;
}

async function sort(context: Context, message: Message, action: 'archive' | 'trash' | 'markUnread' | 'flag' | 'unflag'): Promise<boolean> {
  const { ui } = context;
  const result = await context.attempt(ui.t('loading'), context.api.messages.batch({ ids: [message.id], action }));
  if (!result || result.failed.length > 0) return false;
  const said = { archive: 'archived', trash: 'trashed', markUnread: 'markedUnread', flag: 'starred', unflag: 'starred' } as const;
  ui.print(`${ui.theme.good('✓')} ${ui.t(said[action])} ${ui.theme.dim(ui.plain(message.subject))}`);
  return true;
}

/** One message. True when the list it came from changed. */
export async function openMessage(context: Context, summary: Message): Promise<boolean> {
  const { ui, api } = context;
  const { t, theme } = ui;
  const message = await context.attempt(t('loading'), api.messages.get({ messageId: summary.id }));
  if (!message) return false;
  let changed = false;
  if (!message.seen) changed = Boolean(await api.messages.batch({ ids: [message.id], action: 'markRead' }).catch(() => null));
  const files = message.attachments.filter((file) => !file.inline);
  const people = (list: Message['to']) => list.map((person) => (person.name ? `${person.name} <${person.address}>` : person.address)).join(', ');
  const head = ([['from', people([message.from])], ['to', people(message.to)], ['cc', people(message.cc)], ['date', context.date(message.date, { dateStyle: 'full', timeStyle: 'short' })], ['attachments', files.map((file) => file.filename).join(', ')]] as const)
    .filter(([, value]) => value).map(([name, value]) => `${theme.dim(t(name).padEnd(LABEL_WIDTH))}${ui.plain(value)}`).join('\n');
  const text = `${head}\n\n${ui.plain(message.text).trim()}${message.truncated ? `\n\n${theme.dim(t('truncated'))}` : ''}`;
  const keys: Keys = {
    r: t('keyReply'), ...(message.to.length + message.cc.length > 1 ? { a: t('keyReplyAll') } : {}), f: t('keyForward'), e: t('keyArchive'), d: t('keyTrash'),
    u: t('keyUnread'), s: t('keyStar'), ...(files.length > 0 ? { p: t('keySave') } : {}), w: t('keyBrowser'),
  };
  for (;;) {
    const key = await ui.read(message.subject || t('noSubject'), text, keys);
    if (key === null) return changed;
    if (key === 'r' || key === 'a') await reply(context, message.id, nameOf(message.from), key === 'a');
    else if (key === 'f') await forward(context, message.id);
    else if (key === 'w') openPage(message.webUrl);
    else if (key === 'p') {
      const saved = await context.attempt(t('loading'), saveAttachments(api, message.id, files, '.'));
      if (saved) ui.print(saved.map(({ file }) => `${theme.good('✓')} ${t('savedFile', { file: ui.plain(file) })}`).join('\n'));
    } else {
      const action = ({ e: 'archive', d: 'trash', u: 'markUnread', s: message.flagged ? 'unflag' : 'flag' } as const)[key as 'e' | 'd' | 'u' | 's'];
      if (!(await sort(context, message, action))) continue;
      changed = true;
      if (key === 's') message.flagged = !message.flagged;
      else return true;
    }
  }
}
