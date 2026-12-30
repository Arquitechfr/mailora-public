import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from mailora import Mailora, MailoraError, paginate


class Api:
    """A real server on this computer: each answer is (status, headers, body)."""

    def __init__(self):
        self.calls, self.answers = [], []
        api = self

        class Handler(BaseHTTPRequestHandler):
            def answer(self):
                length = int(self.headers.get("Content-Length") or 0)
                api.calls.append((self.command, self.path, dict(self.headers), self.rfile.read(length).decode()))
                status, headers, body = api.answers.pop(0)
                body = body if isinstance(body, bytes) else json.dumps(body).encode()
                self.send_response(status)
                for name, value in {"Content-Length": str(len(body)), **headers}.items():
                    self.send_header(name, value)
                self.end_headers()
                self.wfile.write(body)

            do_GET = do_POST = do_PATCH = do_DELETE = do_PUT = answer

            def log_message(self, *_):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/v1"

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class TransportTest(unittest.TestCase):
    def setUp(self):
        self.api = Api()
        self.addCleanup(self.api.close)
        self.waits = []
        self.mailora = Mailora("mlr_live_abc.vaultsecret", base_url=self.api.url)
        self.mailora._sleep = self.waits.append

    def test_sends_only_what_is_given(self):
        self.api.answers = [(201, {}, {"id": "t1"})]
        self.assertEqual(self.mailora.tasks.create(title="Été", due=None, idempotency_key="same-key-1"), {"id": "t1"})
        method, path, headers, body = self.api.calls[0]
        self.assertEqual((method, path), ("POST", "/v1/tasks"))
        self.assertEqual(json.loads(body), {"title": "Été", "due": None})
        self.assertEqual(headers["Idempotency-Key"], "same-key-1")

    def test_vault_secret_never_leaves(self):
        self.api.answers = [(200, {}, {"data": []})]
        self.mailora.accounts.list()
        self.assertEqual(self.api.calls[0][2]["Authorization"], "Bearer mlr_live_abc")
        self.assertNotIn("vaultsecret", str(self.api.calls))

    def test_path_and_query(self):
        self.api.answers = [(200, {}, {}), (200, {}, {})]
        self.mailora.tasks.delete(task_id="a/b c")
        self.assertEqual(self.api.calls[0][1], "/v1/tasks/a%2Fb%20c")
        self.mailora.tasks.list(status="open", limit=5)
        self.assertEqual(self.api.calls[1][1], "/v1/tasks?status=open&limit=5")
        with self.assertRaises(MailoraError) as caught:
            self.mailora.tasks.delete(task_id="")
        self.assertEqual(caught.exception.code, "missing_parameter")

    def test_error(self):
        self.api.answers = [(403, {}, {"error": {"code": "errors.api.scope", "message": "No"}})]
        with self.assertRaises(MailoraError) as caught:
            self.mailora.tasks.create(title="x")
        self.assertEqual((caught.exception.status, caught.exception.code, str(caught.exception)), (403, "errors.api.scope", "No"))

    def test_waits_for_the_limit(self):
        self.api.answers = [(429, {"Retry-After": "7"}, {}), (201, {}, {"id": "t"})]
        self.mailora.tasks.create(title="x")
        self.assertEqual(self.waits, [7])

    def test_a_long_wait_is_left_to_the_caller(self):
        self.api.answers = [(429, {"Retry-After": "4000"}, {})]
        with self.assertRaises(MailoraError) as caught:
            self.mailora.tasks.list()
        self.assertEqual(caught.exception.retry_after, 4000)
        self.assertEqual(self.waits, [])

    def test_never_acts_twice(self):
        self.api.answers = [(500, {}, b"oops")]
        with self.assertRaises(MailoraError):
            self.mailora.tasks.create(title="x")
        self.assertEqual(len(self.api.calls), 1)
        self.api.answers = [(500, {}, b"oops"), (201, {}, {"id": "t"})]
        self.mailora.tasks.create(title="x", idempotency_key="same-key-1")
        self.assertEqual(len(self.api.calls), 3)

    def test_unreachable(self):
        mailora = Mailora("mlr_live_abc", base_url="http://127.0.0.1:1/v1", max_retries=0)
        with self.assertRaises(MailoraError) as caught:
            mailora.accounts.list()
        self.assertEqual(caught.exception.status, 0)

    def test_redirects_are_refused(self):
        self.api.answers = [(302, {"Location": f"{self.api.url}/elsewhere"}, b"")]
        with self.assertRaises(MailoraError):
            self.mailora.accounts.list()
        self.assertEqual(len(self.api.calls), 1)

    def test_binary(self):
        self.api.answers = [(200, {"Content-Type": "application/octet-stream"}, b"\x00\x01")]
        self.assertEqual(self.mailora.request("GET", "/file", binary=True), b"\x00\x01")

    def test_paginate(self):
        self.api.answers = [(200, {}, {"data": [1, 2], "hasMore": True}), (200, {}, {"data": [3], "hasMore": False})]
        self.assertEqual(list(paginate(self.mailora.tasks.list, status="all")), [1, 2, 3])
        self.assertEqual(self.api.calls[1][1], "/v1/tasks?status=all&page=2&limit=100")

    def test_listen(self):
        event = {"id": "e1", "type": "task.created"}
        self.api.answers = [
            (201, {}, {"id": "l1", "events": ["task.created"]}),
            (200, {}, {"data": [event], "cursor": "c1"}),
            (404, {}, {"error": {"message": "gone"}}),
            (201, {}, {"id": "l2", "events": ["task.created"]}),
            (200, {}, {"data": [], "cursor": None}),
            (200, {}, {"data": [{**event, "id": "e2"}], "cursor": "c2"}),
            (200, {}, {"ok": True}),
        ]
        events = self.mailora.listen(["task.created"])
        self.assertEqual(next(events)["id"], "e1")
        self.assertEqual(next(events)["id"], "e2")
        events.close()
        self.assertIn("cursor=c1", self.api.calls[2][1])
        self.assertEqual(self.api.calls[-1][:2], ("DELETE", "/v1/listeners/l2"))

    def test_listen_stops_on_a_refusal(self):
        self.api.answers = [(403, {}, {"error": {"message": "No"}})]
        with self.assertRaises(MailoraError):
            next(self.mailora.listen())


if __name__ == "__main__":
    unittest.main()
