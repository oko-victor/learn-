"""Request-level tests for the Python HTTP API."""

import json
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import CalculatorHandler


class CalculatorAPITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), CalculatorHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base_url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def request(self, path, *, method="GET", body=None, headers=None):
        request = Request(f"{self.base_url}{path}", data=body, headers=headers or {}, method=method)
        try:
            response = urlopen(request, timeout=2)
        except HTTPError as error:
            response = error
        content = response.read()
        payload = json.loads(content) if content else None
        return response.code, payload, response.headers

    def test_health_endpoint(self):
        status, payload, _ = self.request("/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(payload, {"status": "ok", "backend": "python"})

    def test_calculation_endpoint_and_allowed_cors_origin(self):
        status, payload, headers = self.request(
            "/api/calculate", method="POST",
            body=b'{"a":-7,"operation":"modulus","b":3}',
            headers={"Content-Type": "application/json", "Origin": "http://localhost:5500"},
        )
        self.assertEqual(status, 200)
        self.assertEqual(payload, {"result": -1.0})
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "http://localhost:5500")

    def test_bad_requests_have_json_errors_and_expected_status(self):
        cases = [
            (b"not-json", "application/json", 400),
            (b'{"a":1,"operation":"divide","b":0}', "application/json", 400),
            (b'{"a":true,"operation":"add","b":1}', "application/json", 400),
            (b'{"a":1,"operation":"add","b":2,"extra":3}', "application/json", 400),
            (b'{"a":1,"operation":"add","b":2}', "text/plain", 415),
            (b'{"a":NaN,"operation":"add","b":2}', "application/json", 400),
            (b'{"a":1,"operation":"add","b":2}', "application/json", 403),
        ]
        for body, content_type, expected_status in cases:
            headers = {"Content-Type": content_type}
            if expected_status == 403:
                headers["Origin"] = "https://untrusted.example"
            with self.subTest(status=expected_status, body=body):
                status, payload, _ = self.request("/api/calculate", method="POST", body=body, headers=headers)
                self.assertEqual(status, expected_status)
                self.assertIn("error", payload)

    def test_limits_methods_and_routes(self):
        too_large = b" " * 10_001
        status, payload, _ = self.request(
            "/api/calculate", method="POST", body=too_large,
            headers={"Content-Type": "application/json"},
        )
        self.assertEqual(status, 413)
        self.assertIn("error", payload)
        self.assertEqual(self.request("/api/calculate")[0], 405)
        self.assertEqual(self.request("/missing")[0], 404)
        status, _, headers = self.request(
            "/api/calculate", method="OPTIONS",
            headers={"Origin": "http://127.0.0.1:5500"},
        )
        self.assertEqual(status, 204)
        self.assertIn("POST", headers.get("Access-Control-Allow-Methods", ""))


if __name__ == "__main__":
    unittest.main()
