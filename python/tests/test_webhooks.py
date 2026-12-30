import base64
import json
import time
import unittest

from mailora import WebhookVerificationError, sign_webhook, verify_webhook

SECRET = "whsec_" + base64.b64encode(b"0123456789abcdef0123456789abcdef").decode()
BODY = json.dumps({"id": "evt_1", "type": "task.created", "data": {}})


class WebhooksTest(unittest.TestCase):
    def test_accepts_its_own_signature(self):
        headers = {name.title(): value for name, value in sign_webhook(BODY, SECRET, "evt_1").items()}
        self.assertEqual(verify_webhook(BODY, headers, SECRET)["id"], "evt_1")
        headers["Webhook-Signature"] = f"v1,bad {headers['Webhook-Signature']}"
        self.assertEqual(verify_webhook(BODY.encode(), headers, SECRET)["id"], "evt_1")

    def test_same_signature_as_the_standard(self):
        """Example of the Standard Webhooks specification."""
        headers = sign_webhook('{"test": 2432232314}', "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw", "msg_p5jXN8AQM9LWM0D4loKWxJek", timestamp=1614265330)
        self.assertEqual(headers["webhook-signature"], "v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=")

    def test_refuses(self):
        good = sign_webhook(BODY, SECRET, "evt_1")
        for body, headers, secret in (
            (BODY + " ", good, SECRET),
            (BODY, {**good, "webhook-id": "evt_2"}, SECRET),
            (BODY, {**good, "webhook-signature": ""}, SECRET),
            (BODY, {}, SECRET),
            (BODY, good, "whsec_*"),
            (BODY, sign_webhook(BODY, SECRET, "evt_1", timestamp=int(time.time()) - 600), SECRET),
        ):
            with self.assertRaises(WebhookVerificationError):
                verify_webhook(body, headers, secret)


if __name__ == "__main__":
    unittest.main()
