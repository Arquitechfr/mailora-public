import json
import threading
import time
import unittest
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from mailora import MailoraError, OAuthSession, finish_sign_in, refresh_tokens, sign_in, sign_out, start_sign_in


class SignInServer:
    """A sign-in server on this computer."""

    def __init__(self):
        self.calls, self.issued, self.foreign = [], 0, False
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def answer(self):
                raw = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
                status, body = outer.reply(self.path, raw)
                data = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            do_GET = do_POST = answer

            def log_message(self, *_):
                pass

        self.http = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.origin = f"http://127.0.0.1:{self.http.server_port}"
        self.url = f"{self.origin}/v1"

    def reply(self, path, raw):
        if path == "/.well-known/oauth-protected-resource/v1":
            return 200, {"resource": self.url, "scopes_supported": ["mail:read", "mail:send"]}
        if path == "/.well-known/oauth-authorization-server/oauth":
            root = f"{self.origin}/oauth"
            token = "https://evil.example/token" if self.foreign else f"{root}/token"
            return 200, {
                "issuer": root, "authorization_endpoint": f"{root}/auth", "token_endpoint": token,
                "revocation_endpoint": f"{root}/token/revocation", "registration_endpoint": f"{root}/reg",
            }
        body = json.loads(raw) if raw.startswith("{") else dict(urllib.parse.parse_qsl(raw))
        self.calls.append((path, body))
        if path == "/oauth/reg":
            return 201, {"client_id": "registered"}
        if path == "/oauth/token/revocation":
            return 200, {}
        if body.get("refresh_token") == "dead":
            return 400, {"error": "invalid_grant", "error_description": "grant request is invalid"}
        self.issued += 1
        return 200, {"access_token": f"access-{self.issued}", "refresh_token": f"refresh-{self.issued}", "expires_in": 3600, "scope": "mail:read"}

    def close(self):
        self.http.shutdown()
        self.http.server_close()


def tokens(**more):
    return {"client_id": "c", "access_token": "old", "refresh_token": "r0", "expires_at": int(time.time()) + 3600, "scopes": ["mail:read"], **more}


def visit(url):
    try:
        with urllib.request.urlopen(url) as answer:
            return answer.status
    except urllib.error.HTTPError as error:
        with error:
            return error.code


class OAuthTest(unittest.TestCase):
    def setUp(self):
        self.server = SignInServer()
        self.addCleanup(self.server.close)

    def browser(self, answer):
        """Comes back from another thread, as a browser does, after a stranger knocked."""
        self.seen = []

        def on_url(url):
            query = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
            self.query = query

            def go():
                self.seen.append(visit(f"{query['redirect_uri']}?code=evil&state=other"))
                self.seen.append(visit(f"{query['redirect_uri']}?{answer}&state={query['state']}"))

            self.thread = threading.Thread(target=go)
            self.thread.start()

        return on_url

    def test_whole_sign_in(self):
        found = sign_in("My tool", on_url=self.browser("code=good"), base_url=self.server.url)
        self.thread.join()
        self.assertEqual((found["client_id"], found["access_token"], found["scopes"]), ("registered", "access-1", ["mail:read"]))
        self.assertEqual(self.seen, [404, 200])
        self.assertEqual((self.query["scope"], self.query["resource"]), ("mail:read mail:send", self.server.url))
        self.assertEqual([path for path, _ in self.server.calls], ["/oauth/reg", "/oauth/token"])
        self.assertEqual(self.server.calls[0][1]["application_type"], "native")
        self.assertEqual(self.server.calls[1][1]["code"], "good")

    def test_refusal_and_silence(self):
        with self.assertRaises(MailoraError) as refused:
            sign_in(client_id="c", on_url=self.browser("error=access_denied"), base_url=self.server.url)
        self.thread.join()
        self.assertEqual(refused.exception.code, "access_denied")
        with self.assertRaises(MailoraError) as silent:
            sign_in(client_id="c", on_url=lambda _: None, timeout=0.05, base_url=self.server.url)
        self.assertEqual(silent.exception.code, "sign_in_timeout")

    def test_answer_of_another_sign_in(self):
        pending = start_sign_in("c", "https://app.example/back", scopes=["mail:read"], base_url=self.server.url)
        for answer in ("code=x&state=other", f"code=x&state={pending['state']}&iss=https://evil.example"):
            with self.assertRaises(MailoraError) as wrong:
                finish_sign_in(pending, f"https://app.example/back?{answer}", base_url=self.server.url)
            self.assertEqual(wrong.exception.code, "invalid_state")
        self.assertEqual(self.server.calls, [])

    def test_address_of_another_site(self):
        self.server.foreign = True
        with self.assertRaises(MailoraError) as wrong:
            refresh_tokens(tokens(), base_url=self.server.url)
        self.assertEqual(wrong.exception.code, "invalid_server")

    def test_session_renews_once(self):
        saved = []
        session = OAuthSession(tokens(expires_at=int(time.time()) + 5), save=saved.append, base_url=self.server.url)
        got = []
        threads = [threading.Thread(target=lambda: got.append(session())) for _ in range(4)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(got, ["access-1"] * 4)
        self.assertEqual([body["refresh_token"] for _, body in self.server.calls], ["r0"])
        self.assertEqual([entry["refresh_token"] for entry in saved], ["refresh-1"])
        self.assertEqual(OAuthSession(tokens(), base_url=self.server.url)(), "old")

    def test_end(self):
        with self.assertRaises(MailoraError) as ended:
            refresh_tokens(tokens(refresh_token="dead"), base_url=self.server.url)
        self.assertEqual((ended.exception.status, ended.exception.code), (401, "sign_in_expired"))
        sign_out(tokens(), base_url=self.server.url)
        self.assertEqual(self.server.calls[-1], ("/oauth/token/revocation", {"token": "r0", "token_type_hint": "refresh_token", "client_id": "c"}))


if __name__ == "__main__":
    unittest.main()
