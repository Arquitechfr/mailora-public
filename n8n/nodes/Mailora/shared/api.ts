import { Mailora } from '@mailora/sdk';
import { openVaults, type Vaults } from '@mailora/sdk/vaults';
import type { IDataObject, IExecuteFunctions, IHookFunctions, IHttpRequestMethods, ILoadOptionsFunctions } from 'n8n-workflow';

export const CREDENTIAL = 'mailoraApi';

type Functions = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions;

interface FullResponse {
  body: ArrayBuffer | Buffer | string;
  headers: Record<string, string | string[] | undefined>;
  statusCode: number;
}

const WITHOUT_BODY = new Set([204, 205, 304]);
/** n8n has already read the body: its length and encoding on the wire no longer apply. */
const WIRE_HEADERS = new Set(['content-encoding', 'content-length', 'transfer-encoding']);

/**
 * `fetch` made of the n8n request helper: proxy, certificates and cancellation
 * follow the n8n server, and the credential signs the call.
 */
export function n8nFetch(functions: Functions): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const headers = Object.fromEntries(request.headers);
    delete headers.authorization;
    const body = Buffer.from(await request.arrayBuffer());
    const answer = (await functions.helpers.httpRequestWithAuthentication.call(functions, CREDENTIAL, {
      url: request.url,
      method: request.method as IHttpRequestMethods,
      headers,
      ...(body.length > 0 ? { body } : {}),
      encoding: 'arraybuffer',
      returnFullResponse: true,
      ignoreHttpStatusErrors: true,
      disableFollowRedirect: true,
    })) as FullResponse;
    const received = Object.entries(answer.headers).flatMap(([name, value]): [string, string][] =>
      value === undefined || WIRE_HEADERS.has(name.toLowerCase()) ? [] : [[name, [value].flat().join(', ')]],
    );
    const content = WITHOUT_BODY.has(answer.statusCode) ? null : (answer.body as BodyInit);
    return new Response(content, { status: answer.statusCode, headers: received });
  };
}

async function apiKeyOf(functions: Functions): Promise<string> {
  const { apiKey } = await functions.getCredentials<{ apiKey: string }>(CREDENTIAL);
  return apiKey;
}

export const mailoraFor = async (functions: Functions): Promise<Mailora> =>
  new Mailora({ apiKey: await apiKeyOf(functions), fetch: n8nFetch(functions) });

/** Pass and Drive, decrypted in the memory of n8n. Call `close` when done. */
export const vaultsFor = async (functions: Functions): Promise<Vaults> =>
  openVaults({ apiKey: await apiKeyOf(functions), fetch: n8nFetch(functions) });

/** Answers of the API are plain JSON: this only tells it to n8n. */
export const asData = (value: object): IDataObject => value as IDataObject;
