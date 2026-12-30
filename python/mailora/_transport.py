"""HTTP calls, with the standard library only."""

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Dict, Mapping, Optional, Tuple, Union

from ._version import VERSION
from .errors import MailoraError

DEFAULT_BASE_URL = "https://api.mailora.me/v1"
# The rate limit counts per minute: its wait never exceeds one.
MAX_WAIT_SECONDS = 60
SAFE_METHODS = ("GET", "PUT")


class Unset:
    """A parameter left out. `None` is a value: it clears a field."""

    def __repr__(self) -> str:
        return "UNSET"

    def __bool__(self) -> bool:
        return False


UNSET = Unset()

Response = Tuple[int, Mapping[str, str], bytes]


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """The API never redirects: following one would hand the key to another address."""

    def redirect_request(self, *_: Any) -> None:
        return None


def _open(request: urllib.request.Request, timeout: float) -> Response:
    try:
        with urllib.request.build_opener(_NoRedirect).open(request, timeout=timeout) as answer:
            return answer.status, dict(answer.headers), answer.read()
    except urllib.error.HTTPError as error:
        with error:
            return error.code, dict(error.headers), error.read()


class Transport:
    """Sends requests, waits and tries again when it is safe."""

    def __init__(
        self,
        api_key: Union[str, Callable[[], str]],
        *,
        base_url: str = DEFAULT_BASE_URL,
        timeout: float = 30,
        max_retries: int = 2,
    ) -> None:
        if not api_key:
            raise ValueError("api_key is required")
        if not re.match(r"https?://", base_url):
            raise ValueError("base_url is an http or https address")
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout
        self._max_retries = max_retries
        self._open = _open
        self._sleep = time.sleep
        self._attach()

    def _attach(self) -> None:
        """Adds the groups of operations."""

    def request(
        self,
        method: str,
        path: str,
        *,
        path_params: Optional[Dict[str, Any]] = None,
        query: Optional[Dict[str, Any]] = None,
        body: Optional[Dict[str, Any]] = None,
        idempotency_key: Union[str, Unset] = UNSET,
        binary: bool = False,
    ) -> Any:
        """Calls any address of the API. The groups of operations are easier to use."""
        for name, value in (path_params or {}).items():
            if value is None or value == "":
                raise MailoraError(f"Missing parameter “{name}”.", code="missing_parameter")
            path = path.replace(f"{{{name}}}", urllib.parse.quote(str(value), safe=""))
        url = f"{self._base_url}{path}"
        found = {name: _text(value) for name, value in (query or {}).items() if value is not UNSET and value is not None}
        if found:
            url += f"?{urllib.parse.urlencode(found)}"
        data = None if body is None else json.dumps({name: value for name, value in body.items() if value is not UNSET}).encode()
        repeatable = method in SAFE_METHODS or bool(idempotency_key)
        attempt = 0
        while True:
            last = attempt >= self._max_retries
            failure: Optional[Exception] = None
            status, content = 0, b""
            headers: Mapping[str, str] = {}
            try:
                status, headers, content = self._open(self._build(method, url, data, idempotency_key), self._timeout)
            except (urllib.error.URLError, OSError) as error:
                failure = error
            if 200 <= status < 300:
                return content if binary else (json.loads(content) if content else {})
            wait = _retry_after(headers)
            worth = status == 429 or (repeatable and (failure is not None or status >= 500))
            if last or not worth or (wait or 0) > MAX_WAIT_SECONDS:
                if failure is not None:
                    raise MailoraError(f"Mailora could not be reached: {failure}") from failure
                raise _error(status, content, wait)
            self._sleep(wait if wait is not None else 0.5 * 2**attempt)
            attempt += 1

    def _build(self, method: str, url: str, data: Optional[bytes], idempotency_key: Union[str, Unset]) -> urllib.request.Request:
        key = self._api_key() if callable(self._api_key) else self._api_key
        # What follows the dot opens Pass and Drive: it never leaves this computer.
        headers = {"Authorization": f"Bearer {key.split('.', 1)[0]}" if key.startswith("mlr_") else f"Bearer {key}"}
        headers.update({"Accept": "application/json, application/octet-stream", "User-Agent": f"mailora-python/{VERSION}"})
        if data is not None:
            headers["Content-Type"] = "application/json"
        if idempotency_key:
            headers["Idempotency-Key"] = str(idempotency_key)
        return urllib.request.Request(url, data=data, headers=headers, method=method)


class Group:
    """A group of operations."""

    def __init__(self, client: Transport) -> None:
        self._client = client


def _text(value: Any) -> str:
    return ("true" if value else "false") if isinstance(value, bool) else str(value)


def _retry_after(headers: Mapping[str, str]) -> Optional[int]:
    value = next((value for name, value in headers.items() if name.lower() == "retry-after"), None)
    return int(value) if value and value.isdigit() else None


def _error(status: int, content: bytes, wait: Optional[int]) -> MailoraError:
    try:
        error = json.loads(content)["error"]
        message, code, details = error.get("message"), error.get("code"), error.get("details")
    except (ValueError, KeyError, TypeError, AttributeError):
        message, code, details = None, None, None
    return MailoraError(message or f"Mailora answered {status}", status=status, code=code, details=details, retry_after=wait)
