# Mailora for Python

Mail, contacts, calendars, tasks, bookings and signed webhooks of [Mailora](https://mailora.me). Python 3.9 or later, no dependency.

```bash
pip install "https://github.com/Arquitechfr/mailora-public/archive/refs/tags/sdk-v0.6.0.zip#subdirectory=python"
```

Create a key in Mailora, **Settings → Developers**, and keep it out of your code:

```python
import os
from mailora import Mailora

mailora = Mailora(os.environ["MAILORA_API_KEY"])

for account in mailora.accounts.list()["data"]:
    print(account["email"])

mailora.tasks.create(title="Call the plumber", due="2027-01-15", priority=1)
```

Every operation of the [API reference](https://mailora.me/developers) is a method: `messages.send` is `mailora.messages.send(...)`, and `taskLists.list` is `mailora.task_lists.list()`. Parameters are named, in `snake_case`. Answers are plain dictionaries, with the field names of the API.

A parameter left out changes nothing. `None` clears a field: `mailora.tasks.update(task_id=id, due=None)`.

## Sign in with a Mailora account

Instead of an API key, a person can approve your program in their browser:

```python
from mailora import Mailora, OAuthSession, sign_in

tokens = sign_in("My notes", scopes=["account:read", "tasks:write"])
save(tokens)

mailora = Mailora(OAuthSession(tokens, save=save))
```

`save` is yours: tokens are a plain dictionary, to keep like a password. Give `client_id=tokens["client_id"]` the next time instead of the name. For a web application, use `register_client` once, then `start_sign_in` and `finish_sign_in`.

Access tokens last one hour and are renewed for you. A refresh token works once: always save the new ones, and do not renew the same tokens from two processes at the same time. When the sign-in has ended, the error has the code `sign_in_expired`. `sign_out(tokens)` ends the access.

## Every page of a list

```python
from mailora import paginate

for contact in paginate(mailora.contacts.list, q="ada"):
    print(contact["email"])
```

## Live events, without a public address

```python
for event in mailora.listen(["message.received", "task.completed"]):
    print(event["type"], event["data"]["id"])
```

It reconnects by itself. An event is confirmed when the loop asks for the next one, so one you were handling during a cut can come again with the same `id`.

## Signed webhooks

```python
from mailora import WebhookVerificationError, verify_webhook

@app.post("/hooks/mailora")
def hook():
    try:
        event = verify_webhook(request.get_data(), request.headers, os.environ["MAILORA_WEBHOOK_SECRET"])
    except WebhookVerificationError:
        return "", 400
    print(event["type"])
    return "", 204
```

Give it the raw body, before any JSON parsing. `sign_webhook` builds the headers of a call, to test your endpoint.

## Errors and retries

A refusal raises `MailoraError`, with `status`, `code` (stable), `message`, `details` and `retry_after`. A limit is waited for, up to a minute. A failure of the server or the network is retried for reads, and for writes that carry an `idempotency_key`: the same key never acts twice.

```python
import uuid
mailora.messages.send(
    account_id=account["id"], to=["ada@example.com"], subject="Hello", text="…",
    idempotency_key=str(uuid.uuid4()),
)
```

## Pass and Drive

Their content is encrypted for the server too, and this package cannot decrypt it. To give a password to a Python program, start it with the [command line](https://github.com/Arquitechfr/mailora-public/tree/main/cli), which decrypts on your computer:

```bash
mailora run --env DB_PASSWORD="mailora://Servers/Database/password" -- python app.py
```

If your key opens Pass and Drive, the part that decrypts is removed before any call.

[MIT license](https://github.com/Arquitechfr/mailora-public/blob/main/LICENSE)
