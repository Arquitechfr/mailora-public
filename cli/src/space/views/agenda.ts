import { eventDay, eventsBetween, hoursOf, rangeOf, type CalendarEvent } from '../../commands/calendar.js';
import type { Contact } from '../../commands/contacts.js';
import { contactText } from '../../commands/contacts.js';
import type { Task } from '../../commands/tasks.js';
import { addDays, dayOf, isoOrDay, readWhen } from '../../dates.js';
import type { Context } from '../context.js';
import { copy } from '../system.js';
import { compose } from './compose.js';

const DAYS_SHOWN = 14;

export const eventText = (context: Context, event: CalendarEvent): string =>
  `${context.date(eventDay(event), { weekday: 'short', day: 'numeric', month: 'short' })} · ${hoursOf(event) || context.ui.t('allDay')}`;

export async function calendarView(context: Context): Promise<void> {
  const { ui } = context;
  const { t } = ui;
  let from = new Date();
  let at = 0;
  for (;;) {
    const start = from;
    const events = await context.attempt(t('loading'), () => eventsBetween(context.api, start, DAYS_SHOWN));
    if (!events) return;
    if (events.length === 0) ui.print(ui.theme.dim(t('noEvent', { n: DAYS_SHOWN })));
    const title = `${t('calendar')} · ${context.date(dayOf(start), { dateStyle: 'medium' })} → ${context.date(dayOf(addDays(start, DAYS_SHOWN - 1)), { dateStyle: 'medium' })}`;
    const picked = await ui.choose(title, events.map((event) => ({ value: event, label: event.busy ? t('busy') : event.title, description: `${eventText(context, event)}${event.location ? ` · ${event.location}` : ''}` })), { keys: { n: t('keyNew'), m: t('keyNext') }, at });
    if (!picked) return;
    at = picked.index;
    if (picked.key === 'n') await newEvent(context);
    else if (picked.key === 'm') [from, at] = [addDays(from, DAYS_SHOWN), 0];
    else await openEvent(context, picked.value);
  }
}

async function newEvent(context: Context): Promise<void> {
  const { ui, api } = context;
  const { t } = ui;
  const title = await ui.ask(t('askTitle'));
  if (!title) return;
  const start = await ui.ask(t('askStart'));
  if (!start) return;
  const timed = context.parse(start, () => readWhen(start, 'start'));
  if (!timed) return;
  const minutes = timed.timed ? await ui.ask(t('askMinutes'), { value: '60' }) : '60';
  if (minutes === null) return;
  const location = await ui.ask(t('askPlace'));
  if (location === null) return;
  const length = Math.min(1440, Math.max(5, Number.parseInt(minutes, 10) || 60));
  const created = await context.attempt(t('loading'), async () => {
    const calendar = (await api.calendars.list()).data.find((known) => !known.readOnly);
    return calendar ? api.events.create({ calendarId: calendar.id, title, ...rangeOf(start, undefined, length), ...(location ? { location } : {}) }) : null;
  });
  if (created) ui.print(`${ui.theme.good('✓')} ${t('created', { name: ui.plain(created.title) })} ${ui.theme.dim(eventText(context, created))}`);
}

export async function openEvent(context: Context, event: CalendarEvent): Promise<void> {
  const { ui, api } = context;
  const { t } = ui;
  const lines = [eventText(context, event), event.location, event.videoUrl, event.attendees.map(({ name, email }) => name || email).join(', '), event.description].filter(Boolean).map((text) => ui.plain(text!));
  const key = await ui.read(event.busy ? t('busy') : event.title, lines.join('\n\n'), { ...(event.videoUrl ? { w: t('keyBrowser') } : {}), ...(event.readOnly ? {} : { d: t('keyDelete') }) });
  if (key === 'w') context.openPage(event.videoUrl!);
  if (key !== 'd' || !(await ui.confirm(t(event.recurring ? 'confirmSeries' : 'confirmDelete', { name: event.title })))) return;
  if (await context.attempt(t('loading'), api.events.delete({ calendarId: event.calendarId, eventId: event.id }))) ui.print(`${ui.theme.good('✓')} ${t('deleted', { name: ui.plain(event.title) })}`);
}

const isLate = (task: Task) => Boolean(task.due && (task.due.length === 10 ? task.due < dayOf(new Date()) : new Date(task.due) < new Date()));

export const taskChoice = (context: Context, task: Task) => ({
  value: task,
  label: `○ ${task.priority === 1 ? '! ' : ''}${task.title}${task.repeats ? ' ↻' : ''}`,
  description: `${context.date(task.due)}${isLate(task) ? ` · ${context.ui.t('late')}` : ''}`,
});

export async function tasksView(context: Context): Promise<void> {
  const { ui } = context;
  const { t } = ui;
  let at = 0;
  for (;;) {
    const list = await context.attempt(t('loading'), () => context.api.tasks.list({ status: 'open', limit: 100 }));
    if (!list) return;
    const picked = await ui.choose(t('tasks'), list.data.map((task) => taskChoice(context, task)), { keys: { n: t('keyNew'), ...(list.data.length > 0 ? { x: t('keyDone'), d: t('keyDelete') } : {}) }, at });
    if (!picked) return;
    at = picked.index;
    if (picked.key === 'n') await newTask(context);
    else if (picked.key === 'x') await finishTask(context, picked.value);
    else if (picked.key === 'd') await deleteTask(context, picked.value);
    else await openTask(context, picked.value);
  }
}

async function newTask(context: Context): Promise<void> {
  const { ui, api } = context;
  const title = await ui.ask(ui.t('askTask'));
  if (!title) return;
  const typed = await ui.ask(ui.t('askDue'));
  if (typed === null) return;
  const due = typed ? context.parse(typed, () => isoOrDay(readWhen(typed, 'due'))) : undefined;
  if (due === null) return;
  const task = await context.attempt(ui.t('loading'), api.tasks.create({ title, ...(due ? { due } : {}) }));
  if (task) ui.print(`${ui.theme.good('✓')} ${ui.t('created', { name: ui.plain(task.title) })}`);
}

async function finishTask(context: Context, task: Task): Promise<void> {
  const { ui, api } = context;
  if (await context.attempt(ui.t('loading'), api.tasks.complete({ taskId: task.id, completed: true }))) ui.print(`${ui.theme.good('✓')} ${ui.t('taskDone', { name: ui.plain(task.title) })}`);
}

async function deleteTask(context: Context, task: Task): Promise<void> {
  const { ui, api } = context;
  if (!(await ui.confirm(ui.t('confirmDelete', { name: task.title })))) return;
  if (await context.attempt(ui.t('loading'), api.tasks.delete({ taskId: task.id }))) ui.print(`${ui.theme.good('✓')} ${ui.t('deleted', { name: ui.plain(task.title) })}`);
}

export async function openTask(context: Context, task: Task): Promise<void> {
  const { ui } = context;
  const key = await ui.read(task.title, [context.date(task.due), task.notes].filter(Boolean).map((text) => ui.plain(text!)).join('\n\n'), { x: ui.t('keyDone'), d: ui.t('keyDelete') });
  if (key === 'x') await finishTask(context, task);
  if (key === 'd') await deleteTask(context, task);
}

export async function contactsView(context: Context, search = ''): Promise<void> {
  const { ui } = context;
  const { t } = ui;
  let q = search;
  let page = 1;
  let at = 0;
  for (;;) {
    const list = await context.attempt(t('loading'), () => context.api.contacts.list({ page, limit: 100, ...(q ? { q } : {}) }));
    if (!list) return;
    const picked = await ui.choose(q ? t('results', { text: q }) : t('contacts'), list.data.map((contact) => ({ value: contact, label: `${contact.favorite ? '★ ' : ''}${contact.name || contact.email}`, description: contact.email })), { keys: { n: t('keyNew'), s: t('keySearch'), ...(list.hasMore ? { m: t('keyMore') } : {}) }, at });
    if (!picked) return;
    at = picked.index;
    if (picked.key === 'm') [page, at] = [page + 1, 0];
    else if (picked.key === 's') {
      const typed = await ui.ask(t('askSearch'), { value: q });
      if (typed !== null) [q, page, at] = [typed, 1, 0];
    } else if (picked.key === 'n') await newContact(context);
    else await openContact(context, picked.value);
  }
}

async function newContact(context: Context): Promise<void> {
  const { ui, api } = context;
  const { t } = ui;
  const email = await ui.ask(t('askEmail'));
  if (!email) return;
  const name = await ui.ask(t('askName'));
  if (name === null) return;
  const phone = await ui.ask(t('askPhone'));
  if (phone === null) return;
  const contact = await context.attempt(t('loading'), api.contacts.create({ email, ...(name ? { name } : {}), ...(phone ? { phone } : {}) }));
  if (contact) ui.print(`${ui.theme.good('✓')} ${t('created', { name: ui.plain(contact.name || contact.email) })}`);
}

export async function openContact(context: Context, contact: Contact): Promise<void> {
  const { ui, api } = context;
  const { t } = ui;
  const key = await ui.read(contact.name || contact.email, contactText(contact, { name: t('askName'), email: t('askEmail'), phone: t('phone'), company: t('company'), notes: t('notes') }), { w: t('keyWrite'), d: t('keyDelete') });
  if (key === 'w') await compose(context, { to: contact.email });
  if (key !== 'd' || !(await ui.confirm(t('confirmDelete', { name: contact.name || contact.email })))) return;
  if (await context.attempt(t('loading'), api.contacts.delete({ contactId: contact.id }))) ui.print(`${ui.theme.good('✓')} ${t('deleted', { name: ui.plain(contact.name || contact.email) })}`);
}

/** Upcoming appointments first, then the pages where people book them. */
export async function bookingView(context: Context): Promise<void> {
  const { ui } = context;
  const { t } = ui;
  const { api } = context;
  for (;;) {
    const both = await context.attempt(t('loading'), () => Promise.all([api.bookings.list(), api.bookingPages.list()]));
    if (!both) return;
    const [bookings, pages] = both;
    const choices = [
      ...bookings.data.map((booking) => ({ value: null, label: `${booking.title} · ${booking.name}`, description: context.date(booking.start) })),
      ...pages.data.map((page) => ({ value: page, label: page.title, description: `${t(page.enabled ? 'pageOpen' : 'pageClosed')} · ${t('minutes', { n: page.durationMinutes })} · ${page.url}` })),
    ];
    const picked = await ui.choose(t('booking'), choices, { keys: pages.data.length > 0 ? { c: t('keyCopyLink'), x: t('keyToggle') } : {}, at: bookings.data.length });
    if (!picked) return;
    const page = picked.value;
    if (!page) continue;
    if (picked.key === 'x') await context.attempt(t('loading'), api.bookingPages.update({ pageId: page.id, enabled: !page.enabled }));
    else if (picked.key === 'c') {
      await copy(context.io.env, page.url, false, (sequence) => ui.tui.terminal.write(sequence));
      ui.print(t('copied'));
    } else context.openPage(page.url);
  }
}
