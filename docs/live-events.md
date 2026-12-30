# Live events and webhooks

Mailora tells you when something happens: a message arrives, a task is done, an appointment is booked. Two ways to know:

| | Live events | Webhooks |
| --- | --- | --- |
| Good for | A program on your computer, development, a server behind a firewall | A server with a public address |
| How | Your program asks and waits | Mailora calls your address |
| If you are away | Nothing is kept once you stop | Tried again for hours |

The events and their content are the same: `message.received`, `message.sent`, `contact.*`, `event.*`, `task.*`, `booking.*`.

## In the terminal

```bash
mailora listen
mailora listen --events message.received,task.* --object --json | jq .data.object
```

To work on a webhook, pass the events on to your program. Each call is signed like a real one:

```bash
mailora listen --events message.received --forward-to http://localhost:3000/hook
```

![Three live events passed on to a local program](../assets/listen.svg)

The signing secret of the run is printed at the start. Give yours with `--secret` to keep the same one.

## In your program

TypeScript:

```ts
for await (const event of mailora.listen({ events: ['message.received'] })) {
  console.log(event.type, event.data.id);
}
```

Python:

```python
for event in mailora.listen(["message.received"]):
    print(event["type"], event["data"]["id"])
```

Both reconnect by themselves. An event is confirmed when you ask for the next one, so after a cut the last one can come again, with the same `id`.

## Webhooks

```bash
mailora webhooks create https://example.com/hook --events message.received
mailora webhooks test <webhook>
mailora webhooks deliveries <webhook>
```

Check each call with `verifyWebhook` ([TypeScript](../sdk#webhooks)) or `verify_webhook` ([Python](../python#signed-webhooks)): anybody can write to a public address. In another language, follow [Standard Webhooks](https://www.standardwebhooks.com), which has libraries for most of them.

By default an event carries ids only, and your program asks for the rest with its own key. The "whole item" option adds the content in `data.object`.
