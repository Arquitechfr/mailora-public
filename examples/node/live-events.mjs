// Prints the messages that arrive, live, without a public address.
// Permission: mail:read. Run: node live-events.mjs
import { Mailora } from '@mailora/sdk';

const mailora = new Mailora({ apiKey: process.env.MAILORA_API_KEY });
const stop = new AbortController();
process.once('SIGINT', () => stop.abort());

for await (const { timestamp, data } of mailora.listen({ events: ['message.received'], includeObject: true, signal: stop.signal })) {
  console.log(timestamp, data.object?.subject ?? data.id);
}
