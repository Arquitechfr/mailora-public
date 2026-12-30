"""Errors raised by this package."""

from typing import Any, Optional


class MailoraError(Exception):
    """The API refused a call, or could not be reached (`status` is then 0)."""

    def __init__(
        self,
        message: str,
        *,
        status: int = 0,
        code: Optional[str] = None,
        details: Any = None,
        retry_after: Optional[int] = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        #: HTTP status, 0 when Mailora could not be reached.
        self.status = status
        #: Stable code, for example `errors.api.invalidToken`.
        self.code = code
        #: What is wrong with each field, on a validation error.
        self.details = details
        #: Seconds to wait before the next attempt, on a limit.
        self.retry_after = retry_after


class WebhookVerificationError(Exception):
    """The call does not come from Mailora. Answer 400 and ignore it."""
