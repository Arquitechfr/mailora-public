import type { INodeProperties } from 'n8n-workflow';
import { asData } from '../shared/api';
import { listFields, picker, type Call, type Resource } from '../shared/call';

type Body = Omit<Parameters<Call['mailora']['tasks']['update']>[0], 'taskId'>;
type Recurrence = NonNullable<Body['recurrence']>;

const details: INodeProperties[] = [
  { displayName: 'Due', name: 'due', type: 'dateTime', default: '', description: 'Empty: no due date' },
  { displayName: 'Due at a Precise Time', name: 'dueHasTime', type: 'boolean', default: false, description: 'Whether the time of Due matters. Otherwise only the day is kept.' },
  picker('List Name or ID', 'listId', 'getTaskLists'),
  { displayName: 'Notes', name: 'notes', type: 'string', typeOptions: { rows: 3 }, default: '' },
  {
    displayName: 'Priority',
    name: 'priority',
    type: 'options',
    options: [{ name: 'High', value: 1 }, { name: 'Low', value: 9 }, { name: 'Medium', value: 5 }, { name: 'None', value: 0 }],
    default: 0,
  },
  { displayName: 'Remind At', name: 'remindAt', type: 'dateTime', default: '', description: 'Empty: no reminder' },
  {
    displayName: 'Repeat',
    name: 'repeat',
    type: 'options',
    options: [
      { name: 'Every Day', value: 'DAILY' },
      { name: 'Every Month', value: 'MONTHLY' },
      { name: 'Every Week', value: 'WEEKLY' },
      { name: 'Every Year', value: 'YEARLY' },
      { name: 'Never', value: '' },
    ],
    default: '',
    description: 'A repeating task needs a due date',
  },
  { displayName: 'Repeat Interval', name: 'interval', type: 'number', typeOptions: { minValue: 1, maxValue: 99 }, default: 1, description: 'For example 2 with "Every Week": every other week' },
];

function taskBody(call: Call, name: string): Body {
  const { due, dueHasTime, interval, listId, notes, priority, remindAt, repeat, title } = call.fields(name) as Record<string, string | undefined> & { interval?: number; priority?: Body['priority'] };
  return {
    ...(title ? { title } : {}),
    ...(listId ? { listId } : {}),
    ...(notes === undefined ? {} : { notes: notes || null }),
    ...(priority === undefined ? {} : { priority }),
    ...(due === undefined ? {} : { due: due ? (dueHasTime ? call.instant(due) : call.day(due)) : null }),
    ...(remindAt === undefined ? {} : { remindAt: remindAt ? call.instant(remindAt) : null }),
    ...(repeat === undefined ? {} : { recurrence: repeat ? { freq: repeat as Recurrence['freq'], interval: interval ?? 1 } : null }),
  };
}

export const task: Resource = {
  name: 'Task',
  value: 'task',
  operations: [
    {
      name: 'Complete',
      value: 'complete',
      action: 'Complete a task',
      description: 'Complete a task, or reopen it. A repeating task moves to its next date.',
      run: async (call) => {
        const due = call.optional('completedDue');
        const day = due && /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : due && call.instant(due);
        return asData(await call.mailora.tasks.complete({ taskId: call.text('taskId'), completed: call.get<boolean>('completed'), ...(day ? { due: day } : {}) }));
      },
    },
    {
      name: 'Create',
      value: 'create',
      action: 'Create a task',
      description: 'Create a task',
      run: async (call) => {
        const body = { ...taskBody(call, 'taskFields'), title: call.text('title') };
        return asData(await call.mailora.tasks.create({ ...body, 'Idempotency-Key': call.idempotencyKey(body) }));
      },
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete a task',
      description: 'Delete a task',
      run: async (call) => {
        await call.mailora.tasks.delete({ taskId: call.text('taskId') });
        return { deleted: true };
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many tasks',
      description: 'List tasks, open ones by default',
      run: async (call) => {
        const { dueBefore, listId, status } = call.fields('filters') as { dueBefore?: string; listId?: string; status?: 'open' | 'completed' | 'all' };
        const query = { ...(listId ? { listId } : {}), ...(status ? { status } : {}), ...(dueBefore ? { dueBefore: call.day(dueBefore) } : {}) };
        return call.paged((page) => call.mailora.tasks.list({ ...query, ...page }));
      },
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update a task',
      description: 'Change some fields of a task',
      run: async (call) => asData(await call.mailora.tasks.update({ taskId: call.text('taskId'), ...taskBody(call, 'taskUpdateFields') })),
    },
  ],
  fields: [
    { displayName: 'Task ID', name: 'taskId', type: 'string', default: '', required: true, for: ['complete', 'delete', 'update'] },
    { displayName: 'Completed', name: 'completed', type: 'boolean', default: true, description: 'Whether the task is done. Turn off to reopen it.', for: ['complete'] },
    { displayName: 'Due Date Read', name: 'completedDue', type: 'string', default: '', description: 'For a repeating task, the due date you read: a second attempt then never skips an occurrence', for: ['complete'] },
    { displayName: 'Title', name: 'title', type: 'string', default: '', required: true, for: ['create'] },
    { displayName: 'Additional Fields', name: 'taskFields', type: 'collection', placeholder: 'Add Field', default: {}, options: details, for: ['create'] },
    {
      displayName: 'Update Fields',
      name: 'taskUpdateFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [...details, { displayName: 'Title', name: 'title', type: 'string', default: '' }],
      for: ['update'],
    },
    ...listFields('getAll'),
    {
      displayName: 'Filters',
      name: 'filters',
      type: 'collection',
      placeholder: 'Add Filter',
      default: {},
      options: [
        { displayName: 'Due Before', name: 'dueBefore', type: 'dateTime', default: '', description: 'This day included' },
        picker('List Name or ID', 'listId', 'getTaskLists'),
        {
          displayName: 'Status',
          name: 'status',
          type: 'options',
          options: [{ name: 'All', value: 'all' }, { name: 'Completed', value: 'completed' }, { name: 'Open', value: 'open' }],
          default: 'open',
        },
      ],
      for: ['getAll'],
    },
  ],
};

export const taskList: Resource = {
  name: 'Task List',
  value: 'taskList',
  operations: [
    {
      name: 'Create',
      value: 'create',
      action: 'Create a task list',
      description: 'Create a task list',
      run: async (call) => asData(await call.mailora.taskLists.create({ name: call.text('listName'), color: call.text('color') })),
    },
    {
      name: 'Delete',
      value: 'delete',
      action: 'Delete a task list',
      description: 'Delete a list and all its tasks',
      run: async (call) => {
        await call.mailora.taskLists.delete({ listId: call.text('listId') });
        return { deleted: true };
      },
    },
    {
      name: 'Get Many',
      value: 'getAll',
      action: 'Get many task lists',
      description: 'List your task lists',
      run: async (call) => call.limited((await call.mailora.taskLists.list()).data),
    },
    {
      name: 'Update',
      value: 'update',
      action: 'Update a task list',
      description: 'Rename or recolor a list',
      run: async (call) => asData(await call.mailora.taskLists.update({ listId: call.text('listId'), ...call.fields('listFields') })),
    },
  ],
  fields: [
    { ...picker('List Name or ID', 'listId', 'getTaskLists', { required: true }), for: ['delete', 'update'] },
    { displayName: 'Name', name: 'listName', type: 'string', default: '', required: true, for: ['create'] },
    { displayName: 'Color', name: 'color', type: 'color', default: '#3b82f6', for: ['create'] },
    {
      displayName: 'Update Fields',
      name: 'listFields',
      type: 'collection',
      placeholder: 'Add Field',
      default: {},
      options: [
        { displayName: 'Color', name: 'color', type: 'color', default: '#3b82f6' },
        { displayName: 'Name', name: 'name', type: 'string', default: '' },
      ],
      for: ['update'],
    },
    ...listFields('getAll'),
  ],
};
