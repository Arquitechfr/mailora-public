import { MailoraError, verifyWebhook, type WebhookEvent, type WebhookEventType } from '@mailora/sdk';
import {
  NodeConnectionTypes,
  type IDataObject,
  type IHookFunctions,
  type INodeType,
  type INodeTypeDescription,
  type IWebhookFunctions,
  type IWebhookResponseData,
} from 'n8n-workflow';
import { asData, mailoraFor } from '../Mailora/shared/api';
import { toNodeError } from '../Mailora/shared/errors';
import { loadOptions } from '../Mailora/shared/pickers';
import { EVENT_OPTIONS } from './events';

/** Kept by n8n with the workflow. */
interface Registration extends IDataObject {
  webhookId?: string;
  secret?: string;
}

const NAME_MAX = 80;
const registration = (functions: IHookFunctions | IWebhookFunctions) => functions.getWorkflowStaticData('node') as Registration;
const sameList = (a: readonly string[], b: readonly string[]) => [...a].sort().join() === [...b].sort().join();

function wanted(functions: IHookFunctions) {
  const { accountIds = [], includeObject = true } = functions.getNodeParameter('options', {}) as { accountIds?: string[]; includeObject?: boolean };
  return {
    url: functions.getNodeWebhookUrl('default') ?? '',
    events: functions.getNodeParameter('events', []) as WebhookEventType[],
    accountIds,
    includeObject,
  };
}

async function remove(functions: IHookFunctions, webhookId: string): Promise<void> {
  try {
    await (await mailoraFor(functions)).webhooks.delete({ webhookId });
  } catch (error) {
    // 404: already deleted in Mailora.
    if (!(error instanceof MailoraError && error.status === 404)) throw toNodeError(functions.getNode(), error);
  }
}

export class MailoraTrigger implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Mailora Trigger',
    name: 'mailoraTrigger',
    icon: { light: 'file:../../icons/mailora.svg', dark: 'file:../../icons/mailora.dark.svg' },
    group: ['trigger'],
    version: 1,
    subtitle: '={{$parameter["events"].join(", ")}}',
    description: 'Starts the workflow when something changes in Mailora',
    defaults: { name: 'Mailora Trigger' },
    inputs: [],
    outputs: [NodeConnectionTypes.Main],
    credentials: [{ name: 'mailoraApi', required: true }],
    webhooks: [{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' }],
    properties: [
      {
        displayName: 'The API key needs the Webhooks permission, and the read permission of each event. Mailora must reach this n8n server over https.',
        name: 'notice',
        type: 'notice',
        default: '',
      },
      {
        displayName: 'Events',
        name: 'events',
        type: 'multiOptions',
        options: EVENT_OPTIONS,
        default: [],
        required: true,
      },
      {
        displayName: 'Options',
        name: 'options',
        type: 'collection',
        placeholder: 'Add option',
        default: {},
        options: [
          {
            displayName: 'Include the Full Item',
            name: 'includeObject',
            type: 'boolean',
            default: true,
            description: 'Whether to receive the message, contact, event, task or appointment itself. Otherwise only its IDs are sent.',
          },
          {
            displayName: 'Mailbox Names or IDs',
            name: 'accountIds',
            type: 'multiOptions',
            typeOptions: { loadOptionsMethod: 'getMailboxes' },
            default: [],
            description:
              'For message events, only these mailboxes. Empty: all of yours. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
          },
        ],
      },
    ],
  };

  methods = { loadOptions: { getMailboxes: loadOptions.getMailboxes } };

  webhookMethods = {
    default: {
      async checkExists(this: IHookFunctions): Promise<boolean> {
        const { webhookId, secret } = registration(this);
        if (!webhookId || !secret) return false;
        try {
          const { url, events, accountIds, includeObject } = wanted(this);
          const known = (await (await mailoraFor(this)).webhooks.list()).data.find(({ id }) => id === webhookId);
          const current =
            known?.enabled && known.url === url && known.includeObject === includeObject && sameList(known.events, events) && sameList(known.accountIds, accountIds);
          if (known && !current) await remove(this, webhookId);
          return Boolean(current);
        } catch (error) {
          throw toNodeError(this.getNode(), error);
        }
      },

      async create(this: IHookFunctions): Promise<boolean> {
        try {
          const name = `n8n: ${this.getWorkflow().name ?? 'workflow'}`.slice(0, NAME_MAX);
          const { webhook, secret } = await (await mailoraFor(this)).webhooks.create({ name, ...wanted(this) });
          Object.assign(registration(this), { webhookId: webhook.id, secret });
          return true;
        } catch (error) {
          throw toNodeError(this.getNode(), error);
        }
      },

      async delete(this: IHookFunctions): Promise<boolean> {
        const stored = registration(this);
        if (!stored.webhookId) return true;
        await remove(this, stored.webhookId);
        delete stored.webhookId;
        delete stored.secret;
        return true;
      },
    },
  };

  async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
    const { secret } = registration(this);
    const { rawBody } = this.getRequestObject() as { rawBody?: Buffer };
    const signed = secret && rawBody ? verifyWebhook({ payload: rawBody.toString('utf8'), headers: { ...this.getHeaderData() }, secret }) : null;
    const event: WebhookEvent | null = (await signed?.catch(() => null)) ?? null;
    if (!event) {
      // Not signed by Mailora: the workflow does not start.
      this.getResponseObject().status(401).json({ message: 'Invalid signature' });
      return { noWebhookResponse: true };
    }
    // The "Send a test" button of Mailora only checks that n8n answers.
    if (event.type === 'webhook.test') return { webhookResponse: { ok: true } };
    return { workflowData: [this.helpers.returnJsonArray(asData(event))] };
  }
}
