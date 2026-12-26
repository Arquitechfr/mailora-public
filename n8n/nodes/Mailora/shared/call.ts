import { createHash, randomUUID } from 'node:crypto';
import type { Mailora } from '@mailora/sdk';
import type { Vaults } from '@mailora/sdk/vaults';
import type { IDataObject, IExecuteFunctions, INodeExecutionData, INodeProperties } from 'n8n-workflow';
import { asData } from './api';
import { toDay, toInstant } from './dates';

const PAGE_SIZE = 100;

/** One operation on one input item: its parameters, and the clients to run it. */
export class Call {
  constructor(
    readonly node: IExecuteFunctions,
    readonly index: number,
    readonly mailora: Mailora,
    readonly vaults: () => Promise<Vaults>,
  ) {}

  get<T>(name: string, fallback?: T): T {
    return this.node.getNodeParameter(name, this.index, fallback) as T;
  }

  text(name: string): string {
    return String(this.get(name, '') ?? '').trim();
  }

  /** Text, or `undefined` when left empty. */
  optional(name: string): string | undefined {
    return this.text(name) || undefined;
  }

  /** Filled fields of a collection. */
  fields(name: string): IDataObject {
    return this.get<IDataObject>(name, {});
  }

  /** Comma-separated text, or a list given by an expression. */
  static list(value: unknown): string[] {
    const entries = Array.isArray(value) ? value : String(value ?? '').split(',');
    return entries.map((entry) => String(entry).trim()).filter(Boolean);
  }

  list(name: string): string[] {
    return Call.list(this.get(name, ''));
  }

  instant(value: unknown): string {
    return toInstant(value, this.node.getTimezone());
  }

  day(value: unknown): string {
    return toDay(value, this.node.getTimezone());
  }

  /** "Return All" and "Limit" on a list given in one answer. */
  limited(items: readonly object[]): IDataObject[] {
    const shown = this.get<boolean>('returnAll') ? items : items.slice(0, this.get<number>('limit'));
    return shown.map(asData);
  }

  /** The same, on a list read page by page. */
  async paged(read: (page: { page: number; limit: number }) => Promise<{ data: object[]; hasMore: boolean }>): Promise<IDataObject[]> {
    const wanted = this.get<boolean>('returnAll') ? Infinity : this.get<number>('limit');
    // The page size stays the same from one page to the next, or items would be skipped.
    const limit = Math.min(PAGE_SIZE, wanted);
    const items: object[] = [];
    for (let page = 1; items.length < wanted; page += 1) {
      const answer = await read({ page, limit });
      items.push(...answer.data);
      if (!answer.hasMore) break;
    }
    return items.slice(0, wanted).map(asData);
  }

  /**
   * Same key when n8n tries the same step again: the email is not sent twice.
   * Another run, another loop or another item gets another key.
   */
  idempotencyKey(body: object): string {
    const execution = this.node.getExecutionId();
    if (!execution) return randomUUID();
    const { $runIndex } = this.node.getWorkflowDataProxy(this.index);
    const step = [this.node.getWorkflow().id, execution, this.node.getNode().id, $runIndex, this.index, body];
    return createHash('sha256').update(JSON.stringify(step)).digest('hex');
  }
}

export type Result = IDataObject | IDataObject[] | INodeExecutionData;

export interface Operation {
  name: string;
  value: string;
  action: string;
  description: string;
  run: (call: Call) => Promise<Result>;
}

/** A field, shown for these operations of its resource. */
export type Field = Omit<INodeProperties, 'displayOptions'> & {
  for: string[];
  when?: Record<string, Array<string | boolean>>;
};

export interface Resource {
  name: string;
  value: string;
  operations: Operation[];
  fields: Field[];
}

/** Fields of a "Get Many" operation. */
export const listFields = (...operations: string[]): Field[] => [
  {
    displayName: 'Return All',
    name: 'returnAll',
    type: 'boolean',
    default: false,
    description: 'Whether to return all results or only up to a given limit',
    for: operations,
  },
  {
    displayName: 'Limit',
    name: 'limit',
    type: 'number',
    typeOptions: { minValue: 1 },
    default: 50,
    description: 'Max number of results to return',
    for: operations,
    when: { returnAll: [false] },
  },
];

/** List read from the account: names to choose from, or an ID given by an expression. */
export function picker(displayName: string, name: string, loadOptionsMethod: string, more: Partial<INodeProperties> = {}): INodeProperties {
  const { description, typeOptions, ...rest } = more;
  const field: INodeProperties = {
    displayName,
    name,
    type: 'options',
    typeOptions: { ...typeOptions, loadOptionsMethod },
    default: '',
    description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
  };
  return { ...field, ...rest, ...(description ? { description: `${description}. ${field.description}` } : {}) };
}

/** Mailbox picker, read by most mail operations. */
export const mailboxField = (...operations: string[]): Field => ({
  ...picker('Mailbox Name or ID', 'accountId', 'getMailboxes', { required: true }),
  for: operations,
});

function operationField(resource: string, operations: Operation[]): INodeProperties {
  const field: INodeProperties = {
    displayName: 'Operation',
    name: 'operation',
    type: 'options',
    noDataExpression: true,
    displayOptions: { show: { resource: [resource] } },
    options: operations.map(({ name, value, action, description }) => ({ name, value, action, description })),
    default: 'getAll',
  };
  // Every resource but the drafts has a list.
  return operations.some(({ value }) => value === field.default) ? field : { ...field, default: operations[0].value };
}

/** Properties shown by n8n for these resources. */
export function propertiesOf(resources: Resource[]): INodeProperties[] {
  return [
    {
      displayName: 'Resource',
      name: 'resource',
      type: 'options',
      noDataExpression: true,
      options: resources.map(({ name, value }) => ({ name, value })),
      default: 'message',
    },
    ...resources.flatMap(({ value: resource, operations, fields }): INodeProperties[] => [
      operationField(resource, operations),
      ...fields.map(({ for: operation, when, ...field }) => ({ ...field, displayOptions: { show: { resource: [resource], operation, ...when } } }) as INodeProperties),
    ]),
  ];
}
