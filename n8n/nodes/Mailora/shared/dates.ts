/** Offset of a time zone at an instant, in milliseconds. */
function offsetAt(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(instant);
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
  return Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second')) - Math.floor(instant / 1000) * 1000;
}

const LOCAL = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/;

/**
 * Instant of a value typed in n8n. The date picker gives a local time without
 * offset: it is read in the time zone of the workflow, not of the server.
 */
export function toInstant(value: unknown, timeZone: string): string {
  const text = value instanceof Date ? value.toISOString() : String(value).trim();
  if (!LOCAL.test(text)) {
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) throw new RangeError(`“${text}” is not a date.`);
    return date.toISOString();
  }
  const wall = Date.parse(`${text.replace(' ', 'T')}${text.length === 10 ? 'T00:00' : ''}Z`);
  if (Number.isNaN(wall)) throw new RangeError(`“${text}” is not a date.`);
  // Twice: the first guess may fall on the other side of a clock change.
  const guess = wall - offsetAt(wall, timeZone);
  return new Date(wall - offsetAt(guess, timeZone)).toISOString();
}

/** Calendar day (`YYYY-MM-DD`) of a value, in the time zone of the workflow. */
export function toDay(value: unknown, timeZone: string): string {
  const instant = Date.parse(toInstant(value, timeZone));
  return new Date(instant + offsetAt(instant, timeZone)).toISOString().slice(0, 10);
}
