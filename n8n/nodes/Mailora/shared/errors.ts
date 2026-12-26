import { MailoraError } from '@mailora/sdk';
import { VaultError } from '@mailora/sdk/vaults';
import { NodeApiError, NodeOperationError, type INode, type JsonObject } from 'n8n-workflow';

/** Errors as n8n shows them. The message of the API is already readable. */
export function toNodeError(node: INode, error: unknown, itemIndex?: number): NodeApiError | NodeOperationError {
  if (error instanceof NodeApiError || error instanceof NodeOperationError) return error;
  if (error instanceof MailoraError) {
    const details = { message: error.message, ...(error.code ? { code: error.code } : {}) } satisfies JsonObject;
    return new NodeApiError(node, details, {
      message: error.message,
      ...(error.code ? { description: error.code } : {}),
      ...(error.status ? { httpCode: String(error.status) } : {}),
      itemIndex,
    });
  }
  const known = error instanceof VaultError || error instanceof RangeError;
  return new NodeOperationError(node, error instanceof Error ? error : String(error), { itemIndex, ...(known ? { level: 'warning' } : {}) });
}
