"""Client of the Mailora API."""

from typing import Any, Callable, Dict, Iterator, List, Optional

from ._operations import Operations
from ._transport import UNSET
from .errors import MailoraError

MAX_LISTEN_WAIT_SECONDS = 30


class Mailora(Operations):
    """Every operation of the API is a method: `messages.send` is `mailora.messages.send()`.

    Args:
        api_key: `mlr_live_…` (Settings → Developers) or an OAuth access token. A function
            is called before each request, handy to refresh a token.
        base_url: Default: `https://api.mailora.me/v1`.
        timeout: Seconds before giving up on an answer.
        max_retries: Retries on 429, and on 5xx or network failures when safe.

    Example:
        >>> mailora = Mailora(os.environ["MAILORA_API_KEY"])
        >>> for account in mailora.accounts.list()["data"]:
        ...     print(account["email"])
    """

    def listen(
        self,
        events: Optional[List[Any]] = None,
        *,
        account_ids: Optional[List[str]] = None,
        include_object: bool = False,
    ) -> Iterator[Dict[str, Any]]:
        """Live events, without a public address. Reconnects by itself.

        An event is confirmed when you ask for the next one: after a cut, one
        you were handling can come again, with the same `id`.
        """
        listener: Optional[str] = None
        cursor: Any = UNSET
        failures = 0
        try:
            while True:
                try:
                    if listener is None:
                        listener = self.listeners.create(
                            events=events or UNSET,
                            account_ids=account_ids or UNSET,
                            include_object=include_object or UNSET,
                        )["id"]
                    batch = self.listeners.next(listener_id=listener, cursor=cursor)
                    failures = 0
                except MailoraError as error:
                    if listener is not None and error.status == 404:
                        # Ended after a long cut: a new one takes over.
                        listener, cursor = None, UNSET
                        continue
                    if 400 <= error.status < 500 and error.status not in (408, 429):
                        raise
                    self._sleep(min(2**failures, MAX_LISTEN_WAIT_SECONDS))
                    failures += 1
                    continue
                cursor = batch["cursor"] or UNSET
                yield from batch["data"]
        finally:
            if listener is not None:
                try:
                    self.listeners.delete(listener_id=listener)
                except MailoraError:
                    pass


def paginate(operation: Callable[..., Dict[str, Any]], **params: Any) -> Iterator[Dict[str, Any]]:
    """Every row of a list, page after page.

    Example:
        >>> for contact in paginate(mailora.contacts.list, q="ada"):
        ...     print(contact["name"])
    """
    page = params.pop("page", 1)
    while True:
        answer = operation(page=page, **{"limit": 100, **params})
        yield from answer["data"]
        if not answer.get("hasMore"):
            return
        page += 1
