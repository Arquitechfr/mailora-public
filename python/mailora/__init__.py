"""Mail, contacts, calendars, tasks, bookings and signed webhooks of Mailora."""

from ._version import VERSION as __version__
from .client import Mailora, paginate
from .errors import MailoraError, WebhookVerificationError
from .oauth import OAuthSession, finish_sign_in, refresh_tokens, register_client, sign_in, sign_out, start_sign_in
from .webhooks import sign_webhook, verify_webhook

__all__ = [
    "Mailora",
    "MailoraError",
    "OAuthSession",
    "WebhookVerificationError",
    "__version__",
    "finish_sign_in",
    "paginate",
    "refresh_tokens",
    "register_client",
    "sign_in",
    "sign_out",
    "sign_webhook",
    "start_sign_in",
    "verify_webhook",
]
