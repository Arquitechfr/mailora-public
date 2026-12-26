import type { IDataObject, IExecuteFunctions, INodeExecutionData, INodeProperties, INodeType } from 'n8n-workflow';

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: Buffer;
}
export type Transport = (request: Sent) => Promise<{ body: Buffer; headers: Record<string, string>; statusCode: number }>;

export interface Options {
  apiKey?: string;
  transport: Transport;
  items?: INodeExecutionData[];
  timeZone?: string;
  executionId?: string;
  runIndex?: number;
  continueOnFail?: boolean;
}

/** Sends the calls of the node to a real server. */
export const httpTransport = (baseUrl: string): Transport => async ({ url, method, headers, body }) => {
  const answer = await fetch(url.replace('https://api.mailora.me', baseUrl), { method, headers, body: body as BodyInit | undefined });
  return { body: Buffer.from(await answer.arrayBuffer()), headers: Object.fromEntries(answer.headers), statusCode: answer.status };
};

export const json = (value: unknown, statusCode = 200) => ({ body: Buffer.from(JSON.stringify(value)), headers: { 'content-type': 'application/json' }, statusCode });

/** Defaults of the visible fields, as n8n fills them. */
export function defaultsOf(properties: INodeProperties[], given: IDataObject): IDataObject {
  const values: IDataObject = { ...given };
  for (const { name, displayOptions, default: initial } of properties) {
    const shown = Object.entries(displayOptions?.show ?? {}).every(([other, accepted]) => (accepted as unknown[]).includes(values[other]));
    if (shown && !(name in values)) values[name] = initial as IDataObject;
  }
  return values;
}

/** What n8n gives to a node, without n8n. */
export function functionsFor(node: INodeType, given: IDataObject, options: Options): IExecuteFunctions {
  const { apiKey = 'mlr_live_abc', transport, items = [{ json: {} }] as INodeExecutionData[], timeZone = 'Europe/Paris', executionId = '7', runIndex = 0, continueOnFail = false } = options;
  const parameters = defaultsOf(node.description.properties, given);
  const binaryOf = (index: number, name: string) => {
    const binary = items[index]?.binary?.[name];
    if (!binary) throw new Error(`No binary field ${name}`);
    return binary;
  };
  return {
    getInputData: () => items,
    getNodeParameter: (name: string, _index: unknown, fallback?: unknown) => parameters[name] ?? fallback,
    getCurrentNodeParameter: (name: string) => parameters[name],
    getCredentials: async () => ({ apiKey }),
    getTimezone: () => timeZone,
    getNode: () => ({ id: 'n1', name: 'Mailora', type: node.description.name, typeVersion: 1, position: [0, 0], parameters: {} }),
    getWorkflow: () => ({ id: 'w1', name: 'Test', active: true }),
    getExecutionId: () => executionId,
    getWorkflowDataProxy: () => ({ $runIndex: runIndex }),
    continueOnFail: () => continueOnFail,
    helpers: {
      httpRequestWithAuthentication: async (_type: string, request: Sent) => {
        if ('authorization' in request.headers) throw new Error('The credential signs the call, not the node');
        return transport({ ...request, headers: { ...request.headers, authorization: `Bearer ${apiKey.trim().split('.')[0]}` } });
      },
      assertBinaryData: binaryOf,
      getBinaryDataBuffer: async (index: number, name: string) => Buffer.from(binaryOf(index, name).data, 'base64'),
      prepareBinaryData: async (content: Buffer, fileName?: string, mimeType = 'application/octet-stream') => ({ data: content.toString('base64'), fileName, mimeType }),
      returnJsonArray: (value: IDataObject) => [{ json: value }],
    },
  } as unknown as IExecuteFunctions;
}

export async function run(node: INodeType, given: IDataObject, options: Options): Promise<INodeExecutionData[]> {
  const output = (await node.execute!.call(functionsFor(node, given, options))) as INodeExecutionData[][];
  return output[0]!;
}
