"""Signed webhooks (Standard Webhooks)."""

import base64
import binascii
import hashlib
import hmac
import json
import time
from typing import Any, Dict, Mapping, Optional, Union

from .errors import WebhookVerificationError


def _key(secret: str) -> bytes:
    try:
        key = base64.b64decode(secret[6:] if secret.startswith("whsec_") else secret, validate=True)
    except (binascii.Error, ValueError):
        key = b""
    if not key:
        raise WebhookVerificationError("Invalid signing secret")
    return key


def _sign(key: bytes, event_id: str, timestamp: str, body: bytes) -> str:
    return base64.b64encode(hmac.new(key, f"{event_id}.{timestamp}.".encode() + body, hashlib.sha256).digest()).decode()


def verify_webhook(
    payload: Union[str, bytes],
    headers: Mapping[str, str],
    secret: str,
    *,
    tolerance_seconds: int = 300,
) -> Dict[str, Any]:
    """Checks that a call really comes from Mailora and returns its event.

    `payload` is the raw body, exactly as received: parsing it first breaks the signature.
    """
    found = {name.lower(): value for name, value in headers.items()}
    try:
        event_id, timestamp, signatures = (found[f"webhook-{name}"] for name in ("id", "timestamp", "signature"))
    except KeyError as missing:
        raise WebhookVerificationError(f"Missing header: {missing.args[0]}") from None
    if not timestamp.isdigit() or abs(time.time() - int(timestamp)) > tolerance_seconds:
        raise WebhookVerificationError("Timestamp outside the accepted window")
    body = payload.encode() if isinstance(payload, str) else payload
    expected = _sign(_key(secret), event_id, timestamp, body).encode()
    # Two signatures are sent while a secret is being replaced: one valid is enough.
    for entry in signatures.split():
        version, _, value = entry.partition(",")
        if version == "v1" and hmac.compare_digest(value.encode(), expected):
            event: Dict[str, Any] = json.loads(body)
            return event
    raise WebhookVerificationError("No matching signature")


def sign_webhook(payload: Union[str, bytes], secret: str, event_id: str, *, timestamp: Optional[int] = None) -> Dict[str, str]:
    """Headers of a call signed like Mailora signs it, to test your endpoint."""
    seconds = str(int(time.time()) if timestamp is None else timestamp)
    body = payload.encode() if isinstance(payload, str) else payload
    return {
        "webhook-id": event_id,
        "webhook-timestamp": seconds,
        "webhook-signature": f"v1,{_sign(_key(secret), event_id, seconds, body)}",
    }
