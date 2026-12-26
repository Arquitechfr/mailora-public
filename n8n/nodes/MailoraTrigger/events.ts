import type { WebhookEventType } from '@mailora/sdk';

const EVENTS: Record<WebhookEventType, string> = {
  'booking.cancelled': 'Appointment Cancelled',
  'booking.created': 'Appointment Booked',
  'booking.rescheduled': 'Appointment Moved',
  'contact.created': 'Contact Created',
  'contact.deleted': 'Contact Deleted',
  'contact.updated': 'Contact Updated',
  'event.created': 'Event Created',
  'event.deleted': 'Event Deleted',
  'event.updated': 'Event Updated',
  'message.received': 'Message Received',
  'message.sent': 'Message Sent',
  'task.completed': 'Task Completed',
  'task.created': 'Task Created',
  'task.deleted': 'Task Deleted',
  'task.updated': 'Task Updated',
};

/** Typed on the SDK: an event added to the API must be named here. */
export const EVENT_OPTIONS = Object.entries(EVENTS)
  .map(([value, name]) => ({ name, value }))
  .sort((a, b) => a.name.localeCompare(b.name));
