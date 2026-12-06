"""Standard-library HTTP API for the Python calculator."""

from __future__ import annotations

import json
import logging
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from calculator import calculate

MAX_BODY_BYTES = 10_000
DEFAULT_ORIGINS = {"http://127.0.0.1:5500", "http://localhost:5500"}


def allowed_origins() -> set[str]:
    configured = os.environ.get("CORS_ORIGINS")
    if configured is None:
        if os.environ.get("RENDER") == "true":
            raise RuntimeError("CORS_ORIGINS must be set for Render deployments")
        return DEFAULT_ORIGINS
    origins = {origin.strip() for origin in configured.split(",") if origin.strip()}
    if "*" in origins:
        raise RuntimeError("CORS_ORIGINS must list explicit origins; '*' is not allowed")
    if os.environ.get("RENDER") == "true" and not origins:
        raise RuntimeError("CORS_ORIGINS must contain at least one explicit origin")
    return origins


def parse_calculation(data: Any) -> float:
    """Validate the API object shape and calculate its result."""
    if not isinstance(data, dict):
        raise ValueError("Request body must be a JSON object")
    if set(data) != {"a", "operation", "b"}:
        raise ValueError("Request must contain only 'a', 'operation', and 'b'")
    return calculate(data["a"], data["operation"], data["b"])


def reject_json_constant(value: str) -> None:
    """Reject JavaScript-style non-finite constants accepted by json.loads."""
    raise ValueError(f"Invalid JSON number: {value}")


class CalculatorHandler(BaseHTTPRequestHandler):
    server_version = "ArithmeticaPython/1.0"

    def _send(self, status: int, payload: dict[str, Any], *, preflight: bool = False) -> None:
        origin = self.headers.get("Origin")
        origin_allowed = origin is None or origin in allowed_origins()
        if not origin_allowed:
            status, payload, preflight = 403, {"error": "Origin is not allowed"}, False
        body = b"" if status == 204 else json.dumps(payload, allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store")
        if origin is not None and origin_allowed:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        if preflight:
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if body:
            self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        if self.path in {"/api/health", "/api/calculate"}:
            self._send(204, {}, preflight=True)
        else:
            self._send(404, {"error": "Route not found"})

    def do_GET(self) -> None:
        if self.path != "/api/health":
            status = 405 if self.path == "/api/calculate" else 404
            self._send(status, {"error": "Use POST" if status == 405 else "Route not found"})
            return
        self._send(200, {"status": "ok", "backend": "python"})

    def do_PUT(self) -> None:
        self._unsupported_method()

    def do_PATCH(self) -> None:
        self._unsupported_method()

    def do_DELETE(self) -> None:
        self._unsupported_method()

    def do_HEAD(self) -> None:
        self._unsupported_method()

    def _unsupported_method(self) -> None:
        if self.path in {"/api/health", "/api/calculate"}:
            self._send(405, {"error": "Method not allowed"})
        else:
            self._send(404, {"error": "Route not found"})

    def do_POST(self) -> None:
        if self.path != "/api/calculate":
            status = 405 if self.path == "/api/health" else 404
            self._send(status, {"error": "Method not allowed" if status == 405 else "Route not found"})
            return
        if self.headers.get_content_type() != "application/json":
            self._send(415, {"error": "Content-Type must be application/json"})
            return
        raw_length = self.headers.get("Content-Length")
        if raw_length is None:
            self._send(411, {"error": "Content-Length is required"})
            return
        try:
            length = int(raw_length)
        except ValueError:
            self._send(400, {"error": "Content-Length must be an integer"})
            return
        if length <= 0:
            self._send(400, {"error": "Request body must not be empty"})
            return
        if length > MAX_BODY_BYTES:
            self._send(413, {"error": "Request body is too large"})
            return
        try:
            text = self.rfile.read(length).decode("utf-8")
            data = json.loads(text, parse_constant=reject_json_constant)
            result = parse_calculation(data)
        except (json.JSONDecodeError, UnicodeDecodeError, ValueError, RecursionError) as error:
            self._send(400, {"error": str(error) or "Request body must contain valid JSON"})
            return
        self._send(200, {"result": result})

    def log_message(self, format: str, *args: object) -> None:
        logging.info("%s - %s", self.address_string(), format % args)


class CalculatorServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main() -> None:
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    allowed_origins()  # Validate production CORS configuration before serving.
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO").upper())
    server = CalculatorServer((host, port), CalculatorHandler)
    logging.info("Python calculator API listening on http://%s:%s", host, port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logging.info("Shutting down Python calculator API")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
