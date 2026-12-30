import type { CalendarsListResponse, EventsListResponse, Mailora } from '@mailora/sdk';
import { expectArgs, readArgs, readCount } from '../args.js';
import { connect } from '../credentials.js';
import { addDays, dayOf, isoOrDay, localText, readWhen, startOfDay, timeOf } from '../dates.js';
import { confirm, line, note, printJson, table, UsageError, type Io } from '../io.js';

export type CalendarEvent = EventsListResponse['data'][number];
type Calendar = CalendarsListResponse['data'][number];

/** Events that touch a range of days, in order. */
export async function eventsBetween(api: Mailora, from: Date, days: number, calendarId?: string): Promise<CalendarEvent[]> {
  const start = startOfDay(from);
  const { data } = await api.events.list({ start: start.toISOString(), end: addDays(start, days).toISOString(), ...(calendarId ? { calendarId } : {}) });
  return data.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? ''));
}

/** `14:00-15:00`, or empty for a whole day. */
export function hoursOf({ allDay, start, end }: CalendarEvent): string {
  if (allDay || !start) return '';
  return `${timeOf(new Date(start))}${end ? `-${timeOf(new Date(end))}` : ''}`;
}
export const eventDay = ({ allDay, start }: CalendarEvent): string => (!start ? '' : allDay ? start.slice(0, 10) : dayOf(new Date(start)));

async function pickCalendar(api: Mailora, wanted?: string): Promise<Calendar> {
  const { data } = await api.calendars.list();
  const own = data.filter((calendar) => !calendar.readOnly);
  if (!wanted) {
    if (!own[0]) throw new UsageError('No calendar to write in.');
    return own[0];
  }
  const found = data.find((calendar) => calendar.id === wanted) ?? data.find((calendar) => calendar.name.toLowerCase() === wanted.trim().toLowerCase());
  if (!found) throw new UsageError(`No calendar “${wanted}”. Calendars: ${data.map((calendar) => calendar.name).join(', ')}.`);
  return found;
}

async function list(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { from: { type: 'string' }, days: { type: 'string', short: 'n' }, calendar: { type: 'string', short: 'c' } });
  expectArgs(positionals);
  const from = values.from ? readWhen(values.from, '--from').date : new Date();
  const api = await connect(io);
  const calendar = values.calendar ? (await pickCalendar(api, values.calendar)).id : undefined;
  const events = await eventsBetween(api, from, readCount(values.days, '--days', 7, 90), calendar);
  if (values.json) return printJson(io, events);
  if (events.length === 0) return note(io, 'No event.');
  table(io, events.map((event) => [eventDay(event), hoursOf(event) || 'all day', event.busy ? 'Busy' : event.title, event.location ?? '', event.id]));
}

async function calendars(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {});
  expectArgs(positionals);
  const { data } = await (await connect(io)).calendars.list();
  if (values.json) return printJson(io, data);
  table(io, data.map((calendar) => [calendar.name, calendar.readOnly ? 'read only' : '', calendar.id]));
}

const DETAILS = {
  calendar: { type: 'string', short: 'c' }, start: { type: 'string', short: 's' }, end: { type: 'string', short: 'e' },
  location: { type: 'string', short: 'l' }, video: { type: 'string' }, notes: { type: 'string' },
} as const;

const details = (values: { location?: string; video?: string; notes?: string }) => ({
  ...(values.location === undefined ? {} : { location: values.location || null }),
  ...(values.video === undefined ? {} : { videoUrl: values.video || null }),
  ...(values.notes === undefined ? {} : { description: values.notes }),
});

/** Start and end of an event: one hour by default, whole days when no time is given. */
export function rangeOf(start: string, end: string | undefined, minutes = 60): { start: string; end: string; allDay: boolean } {
  const from = readWhen(start, '--start');
  // “14:00 to 15:00”: an end without a date is on the day of the start.
  const to = end === undefined ? null : readWhen(/^\d{1,2}:\d{2}$/.test(end.trim()) ? `${dayOf(from.date)} ${end.trim()}` : end, '--end');
  if (to && to.timed !== from.timed) throw new UsageError('Give a time to both --start and --end, or to none for whole days.');
  const last = to ?? { ...from, date: from.timed ? new Date(from.date.getTime() + minutes * 60_000) : from.date };
  if (last.date < from.date) throw new UsageError('--end comes before --start.');
  return { start: isoOrDay(from), end: isoOrDay(last), allDay: !from.timed };
}

function done(io: Io, json: boolean | undefined, event: CalendarEvent, verb: string): void {
  if (json) return printJson(io, event);
  line(io, event.id);
  note(io, `${verb} “${event.title}”, ${localText(event.start)}.`);
}

async function create(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...DETAILS, minutes: { type: 'string', short: 'm' } });
  const [title] = expectArgs(positionals, 'title') as [string];
  if (!values.start) throw new UsageError('Missing --start "2026-12-31 14:00", or a date alone for a whole day.');
  if (values.end && values.minutes) throw new UsageError('Choose --end or --minutes.');
  const range = rangeOf(values.start, values.end, readCount(values.minutes, '--minutes', 60, 1440));
  const api = await connect(io);
  const { id: calendarId } = await pickCalendar(api, values.calendar);
  done(io, values.json, await api.events.create({ calendarId, title, ...range, ...details(values) }), 'Created');
}

async function update(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...DETAILS, title: { type: 'string' } });
  const [eventId] = expectArgs(positionals, 'id') as [string];
  if (values.end && !values.start) throw new UsageError('Give --start with --end.');
  const api = await connect(io);
  const { id: calendarId } = await calendarHolding(api, eventId, values.calendar);
  const range = values.start ? rangeOf(values.start, values.end) : {};
  done(io, values.json, await api.events.update({ calendarId, eventId, ...(values.title ? { title: values.title } : {}), ...range, ...details(values) }), 'Updated');
}

/** An event is addressed with its calendar: found around today when it is not named. */
async function calendarHolding(api: Mailora, eventId: string, wanted?: string): Promise<{ id: string }> {
  if (wanted) return pickCalendar(api, wanted);
  const own = (await api.calendars.list()).data.filter((calendar) => !calendar.readOnly);
  if (own.length === 1) return own[0]!;
  for (const from of [0, -90, 90]) {
    const event = (await eventsBetween(api, addDays(new Date(), from), 90)).find(({ id }) => id === eventId);
    if (event) return { id: event.calendarId };
  }
  throw new UsageError('Event not found within 90 days: name its calendar with --calendar.');
}

async function remove(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { calendar: { type: 'string', short: 'c' }, yes: { type: 'boolean', short: 'y' } });
  const [eventId] = expectArgs(positionals, 'id') as [string];
  await confirm(io, 'Delete this event, with its whole series if it repeats?', values.yes);
  const api = await connect(io);
  await api.events.delete({ calendarId: (await calendarHolding(api, eventId, values.calendar)).id, eventId });
  note(io, 'Deleted.');
}

async function free(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {
    from: { type: 'string' }, days: { type: 'string', short: 'n' }, minutes: { type: 'string', short: 'm' },
    'day-start': { type: 'string' }, 'day-end': { type: 'string' }, weekends: { type: 'boolean' },
  });
  expectArgs(positionals);
  const from = values.from ? readWhen(values.from, '--from').date : new Date();
  const { data } = await (await connect(io)).calendars.freeSlots({
    start: from.toISOString(), end: addDays(startOfDay(from), readCount(values.days, '--days', 7, 60)).toISOString(),
    durationMinutes: readCount(values.minutes, '--minutes', 60, 480), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ...(values['day-start'] ? { workdayStart: values['day-start'] } : {}), ...(values['day-end'] ? { workdayEnd: values['day-end'] } : {}),
    ...(values.weekends ? { includeWeekends: true } : {}),
  });
  if (values.json) return printJson(io, data);
  if (data.length === 0) return note(io, 'No free slot.');
  table(io, data.map((slot) => [localText(slot.start), timeOf(new Date(slot.end))]));
}

export const calendarCommands = { list, create, update, delete: remove, free, calendars };
