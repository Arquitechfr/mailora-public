import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifyWebhook, WebhookVerificationError } from './webhooks.js';

const secret = `whsec_${Buffer.from('a'.repeat(32)).toString('base64')}`;
const payload = JSON.stringify({ id: 'evt_1', type: 'task.created', timestamp: '2026-12-26T00:00:00.000Z', data: { id: 't1' } });

function headersFor(body = payload, key = secret, at = Math.floor(Date.now() / 1000)) {
  const signature = createHmac('sha256', Buffer.from(key.slice(6), 'base64')).update(`evt_1.${at}.${body}`).digest('base64');
  return { 'webhook-id': 'evt_1', 'webhook-timestamp': String(at), 'webhook-signature': `v1,${signature}` };
}

describe('verifyWebhook', () => {
  it('accepts the official Standard Webhooks example', async () => {
    const event = await verifyWebhook({
      payload: '{"test": 2432232314}',
      headers: {
        'webhook-id': 'msg_p5jXN8AQM9LWM0D4loKWxJek',
        'webhook-timestamp': '1614265330',
        'webhook-signature': 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
      },
      secret: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
      toleranceSeconds: Number.POSITIVE_INFINITY,
    });
    expect(event).toEqual({ test: 2432232314 });
  });

  it('returns the event, from text, bytes, Headers or Node headers', async () => {
    const headers = headersFor();
    expect((await verifyWebhook({ payload, headers, secret })).data.id).toBe('t1');
    const bytes = new TextEncoder().encode(payload);
    expect((await verifyWebhook({ payload: bytes, headers: new Headers(headers), secret })).type).toBe('task.created');
  });

  it('accepts one valid signature among several while a secret is replaced', async () => {
    const headers = headersFor();
    const other = headersFor(payload, `whsec_${Buffer.from('b'.repeat(32)).toString('base64')}`);
    headers['webhook-signature'] = `${other['webhook-signature']} ${headers['webhook-signature']}`;
    await expect(verifyWebhook({ payload, headers, secret })).resolves.toBeTruthy();
  });

  it.each([
    ['altered body', { payload: payload.replace('t1', 't2'), headers: headersFor() }],
    ['old call', { payload, headers: headersFor(payload, secret, Math.floor(Date.now() / 1000) - 301) }],
    ['invalid timestamp', { payload, headers: { ...headersFor(), 'webhook-timestamp': 'x' } }],
    ['missing header', { payload, headers: { ...headersFor(), 'webhook-signature': undefined } }],
    ['unknown version', { payload, headers: { ...headersFor(), 'webhook-signature': headersFor()['webhook-signature'].replace('v1', 'v2') } }],
    ['not base64', { payload, headers: { ...headersFor(), 'webhook-signature': 'v1,***' } }],
  ])('refuses: %s', async (_name, call) => {
    await expect(verifyWebhook({ ...call, secret })).rejects.toBeInstanceOf(WebhookVerificationError);
  });
});
