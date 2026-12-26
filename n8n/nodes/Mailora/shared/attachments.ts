import { Call } from './call';

export interface Attachment {
  filename: string;
  content: string;
  contentType: string;
}

/** Files of the input item, by the names of their binary fields. */
export async function attachmentsOf(call: Call, fieldNames: unknown): Promise<{ attachments?: Attachment[] }> {
  const { helpers } = call.node;
  const attachments: Attachment[] = [];
  for (const [rank, name] of Call.list(fieldNames).entries()) {
    const { fileName, mimeType } = helpers.assertBinaryData(call.index, name);
    const content = await helpers.getBinaryDataBuffer(call.index, name);
    attachments.push({ filename: fileName ?? `file-${rank + 1}`, content: content.toString('base64'), contentType: mimeType });
  }
  return attachments.length > 0 ? { attachments } : {};
}
