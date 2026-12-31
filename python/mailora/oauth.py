"""Sign in with a Mailora account instead of an API key.

Pass and Drive are never opened this way: only an API key holds their key.
Tokens are plain dictionaries, ready for JSON. Keep them like a password.
"""

import base64
import hashlib
import hmac
import html
import json
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any, Callable, Dict, List, Optional

from ._transport import DEFAULT_BASE_URL, _open, _retry_after
from ._version import VERSION
from .errors import MailoraError

Tokens = Dict[str, Any]

RENEW_BEFORE_SECONDS = 60
SIGN_IN_SECONDS = 15 * 60
CALLBACK = "/callback"
TIMEOUT_SECONDS = 30
UNEXPECTED = "Unexpected answer of the sign-in server."


def _request(url: str, *, form: Optional[Dict[str, str]] = None, body: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    headers = {"Accept": "application/json", "User-Agent": f"mailora-python/{VERSION}"}
    data = None
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method="GET" if data is None else "POST")
    try:
        status, received, content = _open(request, TIMEOUT_SECONDS)
    except (urllib.error.URLError, OSError) as error:
        raise MailoraError(f"Mailora could not be reached: {error}") from error
    try:
        answer = json.loads(content) if content else {}
    except ValueError:
        answer = None
    if not isinstance(answer, dict):
        raise MailoraError(UNEXPECTED, status=status, code="invalid_response")
    if 200 <= status < 300:
        return answer
    message = answer.get("error_description") or f"Mailora answered {status}"
    raise MailoraError(message, status=status, code=answer.get("error"), retry_after=_retry_after(received))


def _discover(base_url: str) -> Dict[str, Any]:
    """Addresses of the sign-in server, published by the API. None may lead to another site."""
    parts = urllib.parse.urlsplit(base_url)
    origin = f"{parts.scheme}://{parts.netloc}"
    api = _request(f"{origin}/.well-known/oauth-protected-resource/v1")
    server = _request(f"{origin}/.well-known/oauth-authorization-server/oauth")
    found = {
        "issuer": server.get("issuer"),
        "resource": api.get("resource"),
        "authorize": server.get("authorization_endpoint"),
        "token": server.get("token_endpoint"),
        "revoke": server.get("revocation_endpoint"),
        "register": server.get("registration_endpoint"),
    }
    for address in found.values():
        if not isinstance(address, str) or not address.startswith(f"{origin}/"):
            raise MailoraError("The sign-in server gave an unexpected address.", code="invalid_server")
    return {**found, "scopes": [str(scope) for scope in api.get("scopes_supported") or []]}


def _ask_tokens(server: Dict[str, Any], form: Dict[str, str], known: Optional[Tokens] = None) -> Tokens:
    answer = _request(server["token"], form={**form, "resource": server["resource"]})
    known = known or {}
    access, refresh = answer.get("access_token"), answer.get("refresh_token") or known.get("refresh_token")
    if not access or not refresh:
        raise MailoraError(UNEXPECTED, code="invalid_response")
    return {
        "client_id": form["client_id"],
        "access_token": access,
        "refresh_token": refresh,
        "expires_at": int(time.time()) + int(answer.get("expires_in") or 0),
        "scopes": answer["scope"].split() if isinstance(answer.get("scope"), str) else known.get("scopes", []),
    }


def register_client(name: str, redirect_uris: List[str], *, base_url: str = DEFAULT_BASE_URL) -> str:
    """Registers your application, once. Gives the `client_id` to keep and reuse."""
    local = all(not uri.startswith("https:") for uri in redirect_uris)
    answer = _request(
        _discover(base_url)["register"],
        body={
            "client_name": name,
            "redirect_uris": redirect_uris,
            "application_type": "native" if local else "web",
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
        },
    )
    if not isinstance(answer.get("client_id"), str):
        raise MailoraError(UNEXPECTED, code="invalid_response")
    return answer["client_id"]


def start_sign_in(
    client_id: str, redirect_uri: str, *, scopes: Optional[List[str]] = None, base_url: str = DEFAULT_BASE_URL
) -> Dict[str, str]:
    """Prepares a sign-in, for a web application that receives the answer on its own page.

    Open `pending["url"]` in the browser of the person and keep `pending` on your side: it holds a secret.
    """
    server = _discover(base_url)
    verifier, state = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    query = {
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(server["scopes"] if scopes is None else scopes),
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "resource": server["resource"],
        "state": state,
    }
    url = f"{server['authorize']}?{urllib.parse.urlencode(query)}"
    return {"url": url, "client_id": client_id, "redirect_uri": redirect_uri, "state": state, "verifier": verifier}


def finish_sign_in(pending: Dict[str, str], answer: str, *, base_url: str = DEFAULT_BASE_URL) -> Tokens:
    """Ends a sign-in. `answer` is the address your page was opened with."""
    server = _discover(base_url)
    values = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(answer).query))
    if not hmac.compare_digest(values.get("state", "").encode(), pending["state"].encode()) or values.get("iss", server["issuer"]) != server["issuer"]:
        raise MailoraError("This answer belongs to another sign-in.", code="invalid_state")
    if values.get("error"):
        refused = values["error"] == "access_denied"
        raise MailoraError("The person refused the access." if refused else values.get("error_description", values["error"]), code=values["error"])
    if not values.get("code"):
        raise MailoraError("The answer holds no code.", code="invalid_request")
    return _ask_tokens(
        server,
        {
            "grant_type": "authorization_code",
            "client_id": pending["client_id"],
            "redirect_uri": pending["redirect_uri"],
            "code": values["code"],
            "code_verifier": pending["verifier"],
        },
    )


def _show(url: str) -> None:
    print(f"Open this page to sign in to Mailora:\n{url}")
    webbrowser.open(url)


class _Door(HTTPServer):
    """Waits on 127.0.0.1 for the browser to come back."""

    state = ""
    answer: Optional[str] = None

    def handle_error(self, *_: Any) -> None:
        """A browser that hangs up is not our business."""


class _Knock(BaseHTTPRequestHandler):
    server: _Door
    timeout = 5

    def do_GET(self) -> None:
        parts = urllib.parse.urlsplit(self.path)
        values = dict(urllib.parse.parse_qsl(parts.query))
        # Any page or program of this computer can knock here: only the answer to this sign-in counts.
        ours = parts.path == CALLBACK and hmac.compare_digest(values.get("state", "").encode(), self.server.state.encode())
        if ours:
            self.server.answer = self.path
        text = "Not found" if not ours else "Access refused. You can close this page." if values.get("error") else "You can close this page and go back to your program."
        body = f'<!doctype html><meta charset="utf-8"><title>Mailora</title><p>{html.escape(text)}</p>'.encode()
        self.send_response(200 if ours else 404)
        for name, value in {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Length": str(len(body)),
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
        }.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_: Any) -> None:
        """The address holds the code: it is never written anywhere."""


def sign_in(
    name: str = "Mailora SDK for Python",
    *,
    client_id: Optional[str] = None,
    scopes: Optional[List[str]] = None,
    on_url: Callable[[str], None] = _show,
    timeout: float = SIGN_IN_SECONDS,
    base_url: str = DEFAULT_BASE_URL,
) -> Tokens:
    """Whole sign-in from a program of the person's computer.

    Args:
        name: Shown to the person, the first time. Not read when `client_id` is given.
        client_id: From an earlier sign-in (`tokens["client_id"]`).
        scopes: Default: all, and the person unticks what they do not want.
        on_url: Receives the page to open. Default: prints it and opens the browser.
        timeout: Seconds before giving up.
    """
    with _Door(("127.0.0.1", 0), _Knock) as door:
        redirect_uri = f"http://127.0.0.1:{door.server_port}{CALLBACK}"
        known = client_id or register_client(name, [f"http://127.0.0.1{CALLBACK}"], base_url=base_url)
        pending = start_sign_in(known, redirect_uri, scopes=scopes, base_url=base_url)
        door.state = pending["state"]
        on_url(pending["url"])
        end = time.monotonic() + timeout
        while door.answer is None:
            door.timeout = end - time.monotonic()
            if door.timeout <= 0:
                raise MailoraError("Nobody signed in before the page expired.", code="sign_in_timeout")
            door.handle_request()
        return finish_sign_in(pending, f"http://127.0.0.1{door.answer}", base_url=base_url)


def refresh_tokens(tokens: Tokens, *, base_url: str = DEFAULT_BASE_URL) -> Tokens:
    """New tokens before the old ones end. The old refresh token is dead at once:
    save the answer, and never run this twice at the same time with one token.
    """
    form = {"grant_type": "refresh_token", "client_id": tokens["client_id"], "refresh_token": tokens["refresh_token"]}
    server = _discover(base_url)
    try:
        return _ask_tokens(server, form, tokens)
    except MailoraError as error:
        if error.code not in ("invalid_grant", "invalid_client"):
            raise
        raise MailoraError("This sign-in has ended. Sign in again.", status=401, code="sign_in_expired") from error


def sign_out(tokens: Tokens, *, base_url: str = DEFAULT_BASE_URL) -> None:
    """Ends the access on Mailora's side: every token of this sign-in stops working."""
    form = {"token": tokens["refresh_token"], "token_type_hint": "refresh_token", "client_id": tokens["client_id"]}
    _request(_discover(base_url)["revoke"], form=form)


class OAuthSession:
    """Gives a valid access token before each request. Pass it as `api_key`.

    Example:
        >>> mailora = Mailora(OAuthSession(tokens, save=store))
    """

    def __init__(self, tokens: Tokens, *, save: Optional[Callable[[Tokens], None]] = None, base_url: str = DEFAULT_BASE_URL) -> None:
        self.tokens = tokens
        self._save = save
        self._base_url = base_url
        self._lock = threading.Lock()

    def __call__(self) -> str:
        with self._lock:
            if self.tokens["expires_at"] - time.time() < RENEW_BEFORE_SECONDS:
                self.tokens = refresh_tokens(self.tokens, base_url=self._base_url)
                if self._save:
                    self._save(self.tokens)
            return self.tokens["access_token"]
