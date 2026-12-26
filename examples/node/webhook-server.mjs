// Receives Mailora webhooks and checks their signature.
// Create the webhook in Settings → Developers → Webhooks, with the public
// https address of this server, then run:
//   MAILORA_WEBHOOK_SECRET=whsec_... node webhook-server.mjs
import { createServer } from 'node:http';
import { verifyWebhook } from '@mailora/sdk/webhooks';

const secret = process.env.MAILORA_WEBHOOK_SECRET;
if (!secret) throw new Error('MAILORA_WEBHOOK_SECRET is missing');

const MAX_BYTES = 1_000_000;
// An event can arrive twice. Keep the ids in your database in a real program.
const seen = new Set();

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new Error('Body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

createServer(async (request, response) => {
  try {
    const event = await verifyWebhook({ payload: await readBody(request), headers: request.headers, secret });
    // Answer first, work after: Mailora waits a few seconds only.
    response.writeHead(204).end();
    if (seen.has(event.id)) return;
    seen.add(event.id);
    console.log(event.type, event.data);
  } catch (error) {
    console.warn('Call refused:', error.message);
    response.writeHead(400).end();
  }
}).listen(process.env.PORT ?? 3000, () => console.log('Waiting for webhooks'));
