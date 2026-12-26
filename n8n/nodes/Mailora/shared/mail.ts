import type { IDataObject } from 'n8n-workflow';
import { attachmentsOf } from './attachments';
import { Call } from './call';

/** Text and optional HTML of an email. */
export function content(call: Call): { text: string; html?: string } {
  const html = call.optional('html');
  return { text: call.text('text'), ...(html ? { html } : {}) };
}

export function copies({ cc, bcc }: IDataObject): { cc?: string[]; bcc?: string[] } {
  const [toCc, toBcc] = [Call.list(cc), Call.list(bcc)];
  return { ...(toCc.length > 0 ? { cc: toCc } : {}), ...(toBcc.length > 0 ? { bcc: toBcc } : {}) };
}

/** "Additional Fields" of an email to send, now or later. */
export async function sendOptions(call: Call) {
  const { attachments, from, inReplyTo, replyTo, ...addresses } = call.fields('sendFields') as Record<string, string>;
  return {
    ...copies(addresses),
    ...(from ? { from } : {}),
    ...(inReplyTo ? { inReplyTo } : {}),
    ...(replyTo ? { replyTo } : {}),
    ...(await attachmentsOf(call, attachments)),
  };
}
