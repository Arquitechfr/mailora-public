import type { Resource } from '../shared/call';
import { bookingPage } from './booking';
import { calendar, event } from './calendar';
import { contact } from './contact';
import { drive } from './drive';
import { draft, folder, mailbox } from './mailbox';
import { alias, scheduled, tag } from './mailTools';
import { message } from './message';
import { passItem, vault } from './pass';
import { task, taskList } from './task';

export const resources: Resource[] = [
  alias, bookingPage, calendar, contact, draft, drive, event, folder, mailbox, message, passItem, scheduled, tag, task, taskList, vault,
];
