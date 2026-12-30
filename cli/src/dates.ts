import { UsageError } from './io.js';

const pad = (value: number) => String(value).padStart(2, '0');
/** `2026-12-31`, in the time zone of this computer. */
export const dayOf = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const timeOf = (date: Date): string => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
/** `2026-12-31 14:00`. A bare date stays as it is. */
export function localText(iso: string | null | undefined): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : `${dayOf(date)} ${timeOf(date)}`;
}

export function addDays(date: Date, days: number): Date {
  const moved = new Date(date);
  moved.setDate(moved.getDate() + days);
  return moved;
}
export function startOfDay(date: Date): Date {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

export interface When {
  date: Date;
  /** False for a day without a time. */
  timed: boolean;
}

/** In the six languages of Mailora. */
const DAYS: Record<string, number> = {
  today: 0, 'aujourd\'hui': 0, hoy: 0, heute: 0, hoje: 0, oggi: 0,
  tomorrow: 1, demain: 1, mañana: 1, morgen: 1, amanhã: 1, domani: 1,
  yesterday: -1, hier: -1, ayer: -1, gestern: -1, ontem: -1, ieri: -1,
};

/**
 * `2026-12-31`, `2026-12-31 14:00`, `14:00`, `today`, `tomorrow 9:30`, `+2h`,
 * `+3d`, or a full ISO 8601 date. Without an offset, the time zone is ours.
 */
export function readWhen(text: string, option: string, now = new Date()): When {
  const value = text.trim().toLowerCase().replace('’', "'");
  const wrong = () => new UsageError(`${option}: “${text}” is not a date. Examples: 2026-12-31, "2026-12-31 14:00", "tomorrow 9:30", +2h.`);
  const relative = /^\+(\d{1,4})(m|h|d)$/.exec(value);
  if (relative) {
    const amount = Number(relative[1]);
    if (relative[2] === 'd') return { date: startOfDay(addDays(now, amount)), timed: false };
    return { date: new Date(now.getTime() + amount * (relative[2] === 'h' ? 3_600_000 : 60_000)), timed: true };
  }
  if (/^\d{4}-\d{2}-\d{2}t.*(z|[+-]\d{2}:?\d{2})$/.test(value)) {
    const date = new Date(text.trim());
    if (Number.isNaN(date.getTime())) throw wrong();
    return { date, timed: true };
  }
  const parts = /^(?:(\d{4}-\d{2}-\d{2}|[^\d\s]+))?(?:(?:^|[t ]+)(\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(value);
  if (!parts || (!parts[1] && !parts[2])) throw wrong();
  const [, dayText, hours, minutes] = parts;
  let date = startOfDay(now);
  if (dayText && /^\D/.test(dayText)) {
    if (!Object.hasOwn(DAYS, dayText)) throw wrong();
    date = addDays(date, DAYS[dayText]!);
  } else if (dayText) {
    const [year, month, day] = dayText.split('-').map(Number) as [number, number, number];
    date = new Date(year, month - 1, day);
    if (dayOf(date) !== dayText) throw wrong();
  }
  if (hours === undefined) return { date, timed: false };
  if (Number(hours) > 23 || Number(minutes) > 59) throw wrong();
  date.setHours(Number(hours), Number(minutes));
  return { date, timed: true };
}

export const isoOrDay = ({ date, timed }: When): string => (timed ? date.toISOString() : dayOf(date));
