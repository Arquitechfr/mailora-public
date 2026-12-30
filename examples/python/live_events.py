"""Prints the messages that arrive, live, without a public address.

Permission: mail:read. Install the package first, see the README of `python`.
Run: python live_events.py
"""

import os

from mailora import Mailora

mailora = Mailora(os.environ["MAILORA_API_KEY"])

for event in mailora.listen(["message.received"], include_object=True):
    message = event["data"].get("object") or {}
    print(event["timestamp"], message.get("subject") or event["data"]["id"])
