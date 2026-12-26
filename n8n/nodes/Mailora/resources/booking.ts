import type { INodeProperties } from 'n8n-workflow';
import { asData } from '../shared/api';
import { listFields, picker, type Call, type Resource } from '../shared/call';

type Update = Omit<Parameters<Call['mailora']['bookingPages']['update']>[0], 'pageId'>;
type Hours = NonNullable<Update['availability']>;
type Questions = NonNullable<Update['questions']>;

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const availability: INodeProperties = {
  displayName: 'Opening Hours',
  name: 'availability',
  type: 'fixedCollection',
  typeOptions: { multipleValues: true },
  placeholder: 'Add Hours',
  default: {},
  options: [
    {
      displayName: 'Hours',
      name: 'hours',
      values: [
        { displayName: 'Days', name: 'days', type: 'multiOptions', options: DAYS.map((name, index) => ({ name, value: index + 1 })), default: [1, 2, 3, 4, 5] },
        { displayName: 'From', name: 'start', type: 'string', default: '09:00' },
        { displayName: 'To', name: 'end', type: 'string', default: '18:00' },
      ],
    },
  ],
};

const settings: INodeProperties[] = [
  { displayName: 'All-Day Events Block the Day', name: 'allDayBusy', type: 'boolean', default: true, description: 'Whether an all-day event makes the day unavailable' },
  { displayName: 'Break Between (Minutes)', name: 'bufferMinutes', type: 'number', typeOptions: { minValue: 0, maxValue: 240 }, default: 0 },
  { displayName: 'Description', name: 'description', type: 'string', typeOptions: { rows: 3 }, default: '' },
  { displayName: 'Enabled', name: 'enabled', type: 'boolean', default: true, description: 'Whether visitors can open the page' },
  { displayName: 'Location', name: 'location', type: 'string', default: '' },
  { displayName: 'Max per Day', name: 'dailyMax', type: 'number', typeOptions: { minValue: 0, maxValue: 100 }, default: 0, description: '0: no limit' },
  { displayName: 'Notice (Minutes)', name: 'minNoticeMinutes', type: 'number', typeOptions: { minValue: 0 }, default: 240 },
  { displayName: 'Open Ahead (Days)', name: 'maxDaysAhead', type: 'number', typeOptions: { minValue: 1, maxValue: 365 }, default: 60 },
  {
    displayName: 'Questions',
    name: 'questions',
    type: 'fixedCollection',
    typeOptions: { multipleValues: true },
    placeholder: 'Add Question',
    default: {},
    options: [
      {
        displayName: 'Question',
        name: 'question',
        values: [
          { displayName: 'Label', name: 'label', type: 'string', default: '' },
          { displayName: 'Required', name: 'required', type: 'boolean', default: false, description: 'Whether the visitor must answer' },
        ],
      },
    ],
  },
  { displayName: 'Start Every (Minutes)', name: 'stepMinutes', type: 'number', typeOptions: { minValue: 5, maxValue: 480 }, default: 30 },
  { displayName: 'Time Zone', name: 'timeZone', type: 'string', default: '', placeholder: 'e.g. Europe/Paris', description: 'Default: the time zone of the workflow' },
  { displayName: 'Video Link', name: 'videoUrl', type: 'string', default: '' },
];

function hoursOf(value: unknown): Hours {
  const { hours = [] } = (value ?? {}) as { hours?: { days: number[]; start: string; end: string }[] };
  return hours.flatMap(({ days, start, end }) => days.map((day) => ({ day, start, end })));
}

function settingsOf(call: Call, name: string): Update {
  const { availability: hours, dailyMax, description, location, questions, timeZone, videoUrl, ...rest } = call.fields(name);
  const { question } = (questions ?? {}) as { question?: Questions };
  return {
    ...rest,
    ...(hours === undefined ? {} : { availability: hoursOf(hours) }),
    ...(dailyMax === undefined ? {} : { dailyMax: Number(dailyMax) || null }),
    ...(description === undefined ? {} : { description: String(description) || null }),
    ...(location === undefined ? {} : { location: String(location) || null }),
    ...(questions === undefined ? {} : { questions: question ?? [] }),
    ...(timeZone ? { timeZone: String(timeZone) } : {}),
    ...(videoUrl === undefined ? {} : { videoUrl: String(videoUrl) || null }),
  };
}

export const bookingPage: Resource = {
  name: 'Booking Page',
  value: 'bookingPage',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create a booking page',
      description: 'Create a public page where visitors book a slot',
      run: async (call) => {
        const body = {
          timeZone: call.node.getTimezone(),
          ...settingsOf(call, 'pageFields'),
          title: call.text('title'),
          durationMinutes: call.get<number>('durationMinutes'),
          calendarId: call.text('calendarId'),
          availability: hoursOf(call.get('availability', {})),
        };
        return asData(await call.mailora.bookingPages.create({ ...body, 'Idempotency-Key': call.idempotencyKey(body) }));
      },
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete a booking page',
      description: 'Delete a booking page and its link',
      run: async (call) => {
        await call.mailora.bookingPages.delete({ pageId: call.text('pageId') });
        return { deleted: true };
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many booking pages',
      description: 'List your booking pages with their link',
      run: async (call) => call.limited((await call.mailora.bookingPages.list()).data),
    },
    {
      name: 'Get Many Appointments',
      value: 'getAppointments',
      action: 'Get many appointments',
      description: 'List the upcoming appointments booked by visitors',
      run: async (call) => call.limited((await call.mailora.bookings.list()).data),
    },
    {
      name: 'Replace Link',
      value: 'renewLink',
      action: 'Replace the link of a booking page',
      description: 'Give the page a new address. The old one stops working.',
      run: async (call) => asData(await call.mailora.bookingPages.renewLink({ pageId: call.text('pageId') })),
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update a booking page',
      description: 'Change some settings of a booking page',
      run: async (call) => asData(await call.mailora.bookingPages.update({ pageId: call.text('pageId'), ...settingsOf(call, 'pageUpdateFields') })),
    },
  ],
  fields: [
    { ...picker('Page Name or ID', 'pageId', 'getBookingPages', { required: true }), for: ['delete', 'renewLink', 'update'] },
    { displayName: 'Title', name: 'title', type: 'string', default: '', required: true, for: ['create'] },
    { displayName: 'Duration (Minutes)', name: 'durationMinutes', type: 'number', typeOptions: { minValue: 5, maxValue: 480 }, default: 30, required: true, for: ['create'] },
    { ...picker('Calendar Name or ID', 'calendarId', 'getOwnCalendars', { required: true, description: 'Where the appointments go' }), for: ['create'] },
    { ...availability, required: true, for: ['create'] },
    { displayName: 'Additional Fields', name: 'pageFields', type: 'collection', placeholder: 'Add Field', default: {}, options: settings, for: ['create'] },
    {
      displayName: 'Update Fields',
      name: 'pageUpdateFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [
        ...settings,
        availability,
        picker('Calendar Name or ID', 'calendarId', 'getOwnCalendars'),
        { displayName: 'Duration (Minutes)', name: 'durationMinutes', type: 'number', typeOptions: { minValue: 5, maxValue: 480 }, default: 30 },
        { displayName: 'Title', name: 'title', type: 'string', default: '' },
      ],
      for: ['update'],
    },
    ...listFields('getAll', 'getAppointments'),
  ],
};
