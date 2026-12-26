import type { IDataObject, INodeProperties } from 'n8n-workflow';
import { asData } from '../shared/api';
import { listFields, picker, type Call, type Resource } from '../shared/call';

const calendarField = (...operations: string[]) => ({ ...picker('Calendar Name or ID', 'calendarId', 'getOwnCalendars', { required: true }), for: operations });

const details: INodeProperties[] = [
  { displayName: 'Description', name: 'description', type: 'string', typeOptions: { rows: 3 }, default: '' },
  { displayName: 'Location', name: 'location', type: 'string', default: '' },
  { displayName: 'Video Link', name: 'videoUrl', type: 'string', default: '', placeholder: 'e.g. https://meet.example.com/abc' },
];

/** An emptied place or link is removed: the API wants `null`. */
function eventDetails({ description, location, videoUrl }: IDataObject): { description?: string; location?: string | null; videoUrl?: string | null } {
  return {
    ...(description === undefined ? {} : { description: String(description) }),
    ...(location === undefined ? {} : { location: String(location) || null }),
    ...(videoUrl === undefined ? {} : { videoUrl: String(videoUrl) || null }),
  };
}

const moment = (call: Call, value: unknown, allDay: boolean) => (allDay ? call.day(value) : call.instant(value));

export const calendar: Resource = {
  name: 'Calendar',
  value: 'calendar',
  operations: [
    {
      name: 'Get Free Slots',
      value: 'getFreeSlots',
      action: 'Get free slots',
      description: 'Find when you are free, from your own calendars',
      run: async (call) => {
        const { includeWeekends, timeZone, workdayEnd, workdayStart } = call.fields('slotFields') as { includeWeekends?: boolean; timeZone?: string; workdayEnd?: string; workdayStart?: string };
        const { data } = await call.mailora.calendars.freeSlots({
          start: call.instant(call.get('rangeStart')),
          end: call.instant(call.get('rangeEnd')),
          durationMinutes: call.get<number>('durationMinutes'),
          timeZone: timeZone || call.node.getTimezone(),
          ...(workdayStart ? { workdayStart } : {}),
          ...(workdayEnd ? { workdayEnd } : {}),
          ...(includeWeekends ? { includeWeekends } : {}),
        });
        return data.map(asData);
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many calendars',
      description: 'List your calendars',
      run: async (call) => call.limited((await call.mailora.calendars.list()).data),
    },
  ],
  fields: [
    ...listFields('getAll'),
    { displayName: 'From', name: 'rangeStart', type: 'dateTime', default: '', required: true, for: ['getFreeSlots'] },
    { displayName: 'To', name: 'rangeEnd', type: 'dateTime', default: '', required: true, for: ['getFreeSlots'] },
    { displayName: 'Duration (Minutes)', name: 'durationMinutes', type: 'number', typeOptions: { minValue: 5, maxValue: 480 }, default: 30, required: true, for: ['getFreeSlots'] },
    {
      displayName: 'Options',
      name: 'slotFields',
      type: 'collection',
      placeholder: 'Add option',
      default: {},
      options: [
        { displayName: 'Day Ends At', name: 'workdayEnd', type: 'string', default: '18:00' },
        { displayName: 'Day Starts At', name: 'workdayStart', type: 'string', default: '09:00' },
        { displayName: 'Include Weekends', name: 'includeWeekends', type: 'boolean', default: false, description: 'Whether to search on Saturdays and Sundays too' },
        { displayName: 'Time Zone', name: 'timeZone', type: 'string', default: '', placeholder: 'e.g. Europe/Paris', description: 'Default: the time zone of the workflow' },
      ],
      for: ['getFreeSlots'],
    },
  ],
};

export const event: Resource = {
  name: 'Event',
  value: 'event',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create an event',
      description: 'Create an event in one of your calendars',
      run: async (call) => {
        const allDay = call.get<boolean>('allDay');
        return asData(
          await call.mailora.events.create({
            calendarId: call.text('calendarId'),
            title: call.text('title'),
            start: moment(call, call.get('start'), allDay),
            end: moment(call, call.get('end'), allDay),
            allDay,
            ...eventDetails(call.fields('eventFields')),
          }),
        );
      },
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete an event',
      description: 'Delete an event',
      run: async (call) => {
        await call.mailora.events.delete({ calendarId: call.text('calendarId'), eventId: call.text('eventId') });
        return { deleted: true };
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many events',
      description: 'List the events of a period, 370 days at most',
      run: async (call) => {
        const calendarId = call.optional('onlyCalendarId');
        const { data } = await call.mailora.events.list({ start: call.instant(call.get('rangeStart')), end: call.instant(call.get('rangeEnd')), ...(calendarId ? { calendarId } : {}) });
        return call.limited(data);
      },
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update an event',
      description: 'Change some fields of an event',
      run: async (call) => {
        const { allDay, end, start, title, ...rest } = call.fields('eventUpdateFields') as { allDay?: boolean; end?: string; start?: string; title?: string };
        return asData(
          await call.mailora.events.update({
            calendarId: call.text('calendarId'),
            eventId: call.text('eventId'),
            ...(title ? { title } : {}),
            ...(allDay === undefined ? {} : { allDay }),
            ...(start ? { start: moment(call, start, Boolean(allDay)) } : {}),
            ...(end ? { end: moment(call, end, Boolean(allDay)) } : {}),
            ...eventDetails(rest),
          }),
        );
      },
    },
  ],
  fields: [
    calendarField('create', 'delete', 'update'),
    { displayName: 'Event ID', name: 'eventId', type: 'string', default: '', required: true, for: ['delete', 'update'] },
    { displayName: 'Title', name: 'title', type: 'string', default: '', required: true, for: ['create'] },
    { displayName: 'All Day', name: 'allDay', type: 'boolean', default: false, description: 'Whether the event lasts whole days. The end is then its last day.', for: ['create'] },
    { displayName: 'Start', name: 'start', type: 'dateTime', default: '', required: true, for: ['create'] },
    { displayName: 'End', name: 'end', type: 'dateTime', default: '', required: true, for: ['create'] },
    { displayName: 'Additional Fields', name: 'eventFields', type: 'collection', placeholder: 'Add Field', default: {}, options: details, for: ['create'] },
    {
      displayName: 'Update Fields',
      name: 'eventUpdateFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [
        { displayName: 'All Day', name: 'allDay', type: 'boolean', default: false, description: 'Whether the event lasts whole days. Set it along with the start and end of an all-day event.' },
        details[0],
        { displayName: 'End', name: 'end', type: 'dateTime', default: '' },
        details[1],
        { displayName: 'Start', name: 'start', type: 'dateTime', default: '' },
        { displayName: 'Title', name: 'title', type: 'string', default: '' },
        details[2],
      ],
      for: ['update'],
    },
    { displayName: 'From', name: 'rangeStart', type: 'dateTime', default: '', required: true, for: ['getAll'] },
    { displayName: 'To', name: 'rangeEnd', type: 'dateTime', default: '', required: true, for: ['getAll'] },
    { ...picker('Calendar Name or ID', 'onlyCalendarId', 'getCalendars', { description: 'Leave empty for every calendar' }), for: ['getAll'] },
    ...listFields('getAll'),
  ],
};
