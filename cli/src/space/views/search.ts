import { eventsBetween } from '../../commands/calendar.js';
import type { Context } from '../context.js';
import type { Choice } from '../ui.js';
import { eventText, openContact, openEvent, openTask, taskChoice } from './agenda.js';
import { messageChoice, openMessage } from './mail.js';
import { findItems, itemChoice, openItem } from './vaults.js';

type Open = () => Promise<unknown>;
const EACH = 8;
const DAYS_AHEAD = 180;

/** Looks everywhere at once. A part the key may not read is left out in silence. */
export async function searchView(context: Context, text: string): Promise<void> {
  const { ui, api } = context;
  const { t } = ui;
  const matches = (...values: (string | null | undefined)[]) => values.some((value) => value?.toLowerCase().includes(text.toLowerCase()));
  const under = <T>(place: string, { value, label, description }: Choice<T>, open: (value: T) => Promise<unknown>): Choice<Open> => ({ value: () => open(value), label, description: [place, description].filter(Boolean).join(' · ') });
  let firstError: unknown = null;
  let answered = 0;
  const part = async (find: () => Promise<Choice<Open>[]>): Promise<Choice<Open>[]> => {
    try {
      const found = await find();
      answered += 1;
      return found.slice(0, EACH);
    } catch (error) {
      firstError ??= error;
      return [];
    }
  };
  const found = await context.attempt(t('loading'), async () => {
    const parts = await Promise.all([
      part(async () => (await api.contacts.list({ q: text, limit: EACH })).data.map((contact) => under(t('contacts'), { value: contact, label: contact.name || contact.email, description: contact.email }, (value) => openContact(context, value)))),
      part(async () => (context.opensVaults ? await findItems(context, text) : []).map((located) => under(t('passwords'), itemChoice(located), (value) => openItem(context, value)))),
      part(async () => (await eventsBetween(api, new Date(), DAYS_AHEAD)).filter((event) => matches(event.title, event.location)).map((event) => under(t('calendar'), { value: event, label: event.title, description: eventText(context, event) }, (value) => openEvent(context, value)))),
      part(async () => (await api.tasks.list({ status: 'open', limit: 100 })).data.filter((task) => matches(task.title, task.notes)).map((task) => under(t('tasks'), taskChoice(context, task), (value) => openTask(context, value)))),
      part(async () => (await api.messages.search({ q: text, limit: 20 })).data.map((message) => under('', messageChoice(context, message), (value) => openMessage(context, value)))),
    ]);
    if (answered === 0 && firstError) throw firstError;
    return parts.flat();
  });
  if (!found) return;
  if (found.length === 0) return ui.print(ui.theme.dim(t('noResult', { text: ui.plain(text) })));
  let at = 0;
  for (;;) {
    const picked = await ui.choose(t('results', { text }), found, { at });
    if (!picked) return;
    at = picked.index;
    await picked.value();
  }
}
