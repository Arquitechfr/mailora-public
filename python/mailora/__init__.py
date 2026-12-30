"""Mail, contacts, calendars, tasks, bookings and signed webhooks of Mailora."""

from ._version import VERSION as __version__
from .client import Mailora, paginate
from .errors import MailoraError, WebhookVerificationError
from .webhooks import sign_webhook, verify_webhook

__all__ = [
    "Mailora",
    "MailoraError",
    "WebhookVerificationError",
    "__version__",
    "paginate",
    "sign_webhook",
    "verify_webhook",
]
