import type { Mailora, TaskListsListResponse, TasksListResponse } from '@mailora/sdk';
import { expectArgs, readArgs, readCount } from '../args.js';
import { connect } from '../credentials.js';
import { addDays, dayOf, isoOrDay, localText, readWhen, startOfDay } from '../dates.js';
import { confirm, line, note, printJson, table, textOrStdin, UsageError, type Io } from '../io.js';

export type Task = TasksListResponse['data'][number];

const PRIORITIES = { none: 0, high: 1, medium: 5, low: 9 } as const;
const isPriority = (name: string): name is keyof typeof PRIORITIES => Object.hasOwn(PRIORITIES, name);

function priorityOf(name: string): 0 | 1 | 5 | 9 {
  if (!isPriority(name)) throw new UsageError(`--priority is ${Object.keys(PRIORITIES).join(', ')}.`);
  return PRIORITIES[name];
}

async function pickList(api: Mailora, wanted: string): Promise<TaskListsListResponse['data'][number]> {
  const { data } = await api.taskLists.list();
  const found = data.find((list) => list.id === wanted) ?? data.find((list) => list.name.toLowerCase() === wanted.trim().toLowerCase());
  if (!found) throw new UsageError(`No list “${wanted}”. Lists: ${data.map((list) => list.name).join(', ')}.`);
  return found;
}

/** Open tasks due before the end of today, late ones included. */
export async function dueToday(api: Mailora): Promise<Task[]> {
  const { data } = await api.tasks.list({ status: 'open', dueBefore: startOfDay(addDays(new Date(), 1)).toISOString(), limit: 100 });
  return data;
}

async function list(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, {
    list: { type: 'string', short: 'l' }, today: { type: 'boolean' }, done: { type: 'boolean' }, all: { type: 'boolean' },
    limit: { type: 'string', short: 'n' }, page: { type: 'string' },
  });
  expectArgs(positionals);
  if (values.done && values.all) throw new UsageError('Choose --done or --all.');
  const api = await connect(io);
  const page = readCount(values.page, '--page', 1, 10_000);
  const result = await api.tasks.list({
    status: values.all ? 'all' : values.done ? 'completed' : 'open', page, limit: readCount(values.limit, '--limit', 50, 100),
    ...(values.list ? { listId: (await pickList(api, values.list)).id } : {}),
    ...(values.today ? { dueBefore: startOfDay(addDays(new Date(), 1)).toISOString() } : {}),
  });
  if (values.json) return printJson(io, result);
  if (result.data.length === 0) return note(io, 'No task.');
  table(io, result.data.map((task) => [task.completedAt ? '✓' : '○', localText(task.due), `${task.priority === 1 ? '! ' : ''}${task.title}${task.repeats ? ' ↻' : ''}`, task.id]));
  if (result.hasMore) note(io, `More tasks: --page ${page + 1}`);
}

const FIELDS = {
  list: { type: 'string', short: 'l' }, due: { type: 'string', short: 'd' }, priority: { type: 'string', short: 'p' },
  notes: { type: 'string' }, remind: { type: 'string' },
} as const;

async function fieldsOf(io: Io, api: Mailora, values: { list?: string; due?: string; priority?: string; notes?: string; remind?: string }) {
  const remind = values.remind ? readWhen(values.remind, '--remind') : null;
  if (remind && !remind.timed) throw new UsageError('--remind needs a time: "2026-12-31 14:00".');
  return {
    ...(values.list ? { listId: (await pickList(api, values.list)).id } : {}),
    ...(values.due === undefined ? {} : { due: values.due ? isoOrDay(readWhen(values.due, '--due')) : null }),
    ...(values.priority ? { priority: priorityOf(values.priority) } : {}),
    ...(values.notes === undefined ? {} : { notes: (await textOrStdin(io, values.notes)) || null }),
    ...(remind ? { remindAt: remind.date.toISOString() } : {}),
  };
}

function done(io: Io, json: boolean | undefined, task: Task, verb: string): void {
  if (json) return printJson(io, task);
  line(io, task.id);
  note(io, `${verb} “${task.title}”${task.due ? `, due ${/T/.test(task.due) ? localText(task.due) : dayOf(new Date(`${task.due}T12:00`))}` : ''}.`);
}

async function add(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, FIELDS);
  if (positionals.length === 0) expectArgs(positionals, 'title');
  const api = await connect(io);
  done(io, values.json, await api.tasks.create({ title: positionals.join(' '), ...(await fieldsOf(io, api, values)) }), 'Added');
}

async function update(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { ...FIELDS, title: { type: 'string' } });
  const [taskId] = expectArgs(positionals, 'id') as [string];
  const api = await connect(io);
  done(io, values.json, await api.tasks.update({ taskId, ...(values.title ? { title: values.title } : {}), ...(await fieldsOf(io, api, values)) }), 'Updated');
}

const complete = (completed: boolean) => async (io: Io, argv: string[]): Promise<void> => {
  const { values, positionals } = readArgs(argv, {});
  if (positionals.length === 0) expectArgs(positionals, 'id');
  const api = await connect(io);
  const changed: Task[] = [];
  for (const taskId of positionals) changed.push(await api.tasks.complete({ taskId, completed }));
  if (values.json) return printJson(io, changed);
  for (const task of changed) note(io, `${completed ? 'Done' : 'Open again'}: ${task.title}`);
};

async function remove(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { yes: { type: 'boolean', short: 'y' } });
  const [taskId] = expectArgs(positionals, 'id') as [string];
  await confirm(io, 'Delete this task?', values.yes);
  await (await connect(io)).tasks.delete({ taskId });
  note(io, 'Deleted.');
}

async function lists(io: Io, argv: string[]): Promise<void> {
  const { values, positionals } = readArgs(argv, { create: { type: 'string' } });
  expectArgs(positionals);
  const api = await connect(io);
  if (values.create) {
    const list = await api.taskLists.create({ name: values.create });
    return values.json ? printJson(io, list) : line(io, list.id);
  }
  const { data } = await api.taskLists.list();
  if (values.json) return printJson(io, data);
  table(io, data.map((entry) => [entry.name, entry.id]));
}

export const taskCommands = { list, add, update, done: complete(true), reopen: complete(false), delete: remove, lists };
