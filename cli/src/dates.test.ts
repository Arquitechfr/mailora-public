import { describe, expect, it } from 'vitest';
import { rangeOf } from './commands/calendar.js';
import { dayOf, isoOrDay, localText, readWhen } from './dates.js';

const now = new Date(2026, 11, 30, 10, 0);
const read = (text: string) => { const when = readWhen(text, '--at', now); return when.timed ? localText(when.date.toISOString()) : dayOf(when.date); };

describe('dates typed by a person', () => {
  it('reads days, times and delays in the time zone of the computer', () => {
    expect(['2026-12-31', '2026-12-31 14:00', '14:00', 'today', 'Tomorrow 9:30', 'demain 9:30', 'aujourd’hui', '+2h', '+3d'].map(read)).toEqual([
      '2026-12-31', '2026-12-31 14:00', '2026-12-30 14:00', '2026-12-30', '2026-12-31 09:30', '2026-12-31 09:30', '2026-12-30', '2026-12-30 12:00', '2027-01-02',
    ]);
    expect(isoOrDay(readWhen('2026-12-31T14:00:00Z', '--at'))).toBe('2026-12-31T14:00:00.000Z');
  });
  it('refuses the rest instead of guessing', () => {
    for (const text of ['', 'someday', '2026-02-30', '25:00', '31/12/2026', 'constructor', 'tomorrow at 9']) expect(() => readWhen(text, '--at', now), text).toThrow(/is not a date/);
  });
  it('gives an event one hour, or whole days', () => {
    expect(rangeOf('2026-12-31 14:00', undefined)).toMatchObject({ start: new Date(2026, 11, 31, 14).toISOString(), end: new Date(2026, 11, 31, 15).toISOString(), allDay: false });
    expect(rangeOf('2026-12-31 14:00', '16:30').end).toBe(new Date(2026, 11, 31, 16, 30).toISOString());
    expect(rangeOf('2026-12-31', undefined)).toEqual({ start: '2026-12-31', end: '2026-12-31', allDay: true });
    expect(() => rangeOf('2026-12-31', '2026-12-31 10:00')).toThrow(/time/);
    expect(() => rangeOf('2026-12-31 14:00', '13:00')).toThrow(/before/);
  });
});
