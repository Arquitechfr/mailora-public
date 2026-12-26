import type { Vaults } from '@mailora/sdk/vaults';
import {
  NodeConnectionTypes,
  NodeOperationError,
  type IExecuteFunctions,
  type INodeExecutionData,
  type INodeType,
  type INodeTypeDescription,
} from 'n8n-workflow';
import { resources } from './resources';
import { mailoraFor, vaultsFor } from './shared/api';
import { Call, propertiesOf, type Result } from './shared/call';
import { toNodeError } from './shared/errors';
import { loadOptions } from './shared/pickers';

const isFile = (result: Result): result is INodeExecutionData => !Array.isArray(result) && 'json' in result && 'binary' in result;

/** One output item per result, each linked to the input item it comes from. */
function toItems(result: Result, item: number): INodeExecutionData[] {
  if (isFile(result)) return [{ ...result, pairedItem: { item } }];
  return [result].flat().map((json) => ({ json, pairedItem: { item } }));
}

export class Mailora implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Mailora',
    name: 'mailora',
    icon: { light: 'file:../../icons/mailora.svg', dark: 'file:../../icons/mailora.dark.svg' },
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
    description: 'Mail, contacts, calendars, tasks, passwords and files of Mailora',
    defaults: { name: 'Mailora' },
    usableAsTool: true,
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'mailoraApi', required: true }],
    properties: propertiesOf(resources),
  };

  methods = { loadOptions };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const output: INodeExecutionData[] = [];
    const mailora = await mailoraFor(this);
    // Opened once for all the items, and only by the operations that need them.
    let opening: Promise<Vaults> | undefined;
    const vaults = () => (opening ??= vaultsFor(this));
    try {
      for (let index = 0; index < this.getInputData().length; index += 1) {
        try {
          const resource = resources.find(({ value }) => value === this.getNodeParameter('resource', index));
          const operation = resource?.operations.find(({ value }) => value === this.getNodeParameter('operation', index));
          if (!operation) throw new NodeOperationError(this.getNode(), 'This operation does not exist.');
          output.push(...toItems(await operation.run(new Call(this, index, mailora, vaults)), index));
        } catch (error) {
          const shown = toNodeError(this.getNode(), error, index);
          if (!this.continueOnFail()) throw shown;
          output.push({ json: { error: shown.message }, error: shown, pairedItem: { item: index } });
        }
      }
    } finally {
      // The keys do not stay in the memory of n8n between two executions.
      (await opening?.catch(() => undefined))?.close();
    }
    return [output];
  }
}
