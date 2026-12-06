# Arithmetica

A responsive calculator web app with interchangeable Python and Go calculation APIs. Both engines implement the same finite IEEE-754 arithmetic contract, expose matching REST endpoints, and are covered by automated operation and API tests.

## Features

- Addition, subtraction, multiplication, division, remainder, and exponentiation.
- Decimal and negative operands, with consistent remainder behavior (sign follows the first operand).
- Matching validation and range limits in Python and Go; non-finite inputs/results and division by zero are rejected.
- Engine selector with a live health indicator, request loading/error states, and an eight-second request timeout.
- Responsive layout, light/dark themes, keyboard input, and browser-local calculation history.
- No runtime packages or frontend build step. The backends use their language standard libraries.

## Technologies

- Python 3.10+ with `http.server`, `json`, and `unittest`.
- Go 1.22+ with `net/http`, `encoding/json`, and `testing`.
- Semantic HTML, CSS, and browser JavaScript. There are no npm dependencies.
- GitHub Actions runs the Python and Go suites and checks JavaScript syntax.

## Architecture

The browser builds a small JSON request and sends it to the selected local API. Python listens on port `8000`; Go listens on port `8001`. Both implement `POST /api/calculate` and `GET /api/health`. The user interface does not evaluate expression strings and does not calculate results locally. History and the selected color theme stay in the current browser's `localStorage`.

```text
Browser (frontend, port 5500)
  ├── Python API (port 8000) ── calculator.py
  └── Go API (port 8001) ───── calculator.go
```

## Requirements

- Python 3.10 or newer
- Go 1.22 or newer
- A modern browser

No Python packages or Go modules need to be downloaded for this project.

## Run locally

From the repository root, open three terminals and run one service in each:

**Python API**

```sh
python3 python-backend/server.py
```

**Go API**

```sh
cd go-backend
go run .
```

**Frontend**

```sh
cd frontend
python3 -m http.server 5500 --bind 127.0.0.1
```

Open <http://127.0.0.1:5500>. Select Python or Go in the engine menu. Stop each server with `Ctrl+C`.

### Configuration

The backend bind address and port can be set with `HOST` and `PORT` environment variables. Defaults are `127.0.0.1:8000` for Python and `127.0.0.1:8001` for Go. For example:

```sh
PORT=8100 python3 python-backend/server.py
```

The frontend defaults are in `frontend/app.js`. To point it to different API hosts, define `window.CALCULATOR_API_URLS` in a small configuration script loaded before `app.js`:

```js
window.CALCULATOR_API_URLS = {
  python: 'http://127.0.0.1:8000',
  go: 'http://127.0.0.1:8001',
};
```

For browser requests, each backend permits `http://127.0.0.1:5500` and `http://localhost:5500` by default. Set `CORS_ORIGINS` to a comma-separated allowlist to change this (for example, `CORS_ORIGINS=https://calculator.example.com`). Do not use `*` for a public deployment. Both servers bind to loopback by default; this is a local showcase project, not a hardened public internet service. Use TLS, authentication, deployment-specific host controls, and an appropriate rate limit before exposing an API publicly.

## API

### `POST /api/calculate`

Request `Content-Type: application/json`:

```json
{"a": -7.5, "operation": "modulus", "b": 2}
```

Supported operation values: `add`, `subtract`, `multiply`, `divide`, `modulus`, and `power`.

Successful response (`200`):

```json
{"result": -1.5}
```

Errors return JSON of the form `{"error":"..."}`. Invalid JSON, operands, operations, division/remainder by zero, and out-of-range results return `400`; an unsupported media type returns `415`; oversized bodies return `413`; and an unsupported method returns `405`. Requests are limited to 10,000 bytes. Operands and results must be finite numbers. The absolute exponent is limited to `10,000` in both engines to keep behavior bounded and consistent.

### `GET /api/health`

Returns `200` with the backend identity, for example:

```json
{"status":"ok","backend":"python"}
```

## Tests and checks

From the repository root:

```sh
python3 -m unittest discover -s python-backend -v
```

```sh
cd go-backend
go test ./...
```

The Python suite covers arithmetic, validation, CORS, and HTTP status codes. The Go suite covers arithmetic and request handlers through `httptest`. A live manual integration check can be made while both APIs are running:

```sh
curl -sS http://127.0.0.1:8000/api/health
curl -sS -X POST http://127.0.0.1:8000/api/calculate -H 'Content-Type: application/json' -d '{"a":8,"operation":"divide","b":2}'
curl -sS http://127.0.0.1:8001/api/health
curl -sS -X POST http://127.0.0.1:8001/api/calculate -H 'Content-Type: application/json' -d '{"a":8,"operation":"divide","b":2}'
```

### Browser integration test

Start both APIs as above, then serve the repository root on port `5500`:

```sh
python3 -m http.server 5500 --bind 127.0.0.1
```

Open <http://127.0.0.1:5500/frontend/tests/integration.html> in a browser. The page reports `data-status="passed"` after checking both APIs, parity and invalid inputs, desktop/mobile breakpoints, both engine selection paths, loading/error states, keyboard entry, themes, and history.

Keep the tab open until the result changes from `running` to `passed`.

## Screenshots

### Desktop

![Arithmetica calculator on desktop](screenshots/desktop.png)

### Mobile

![Arithmetica calculator on a mobile viewport](screenshots/mobile.png)

## Project structure

```text
.
├── .github/workflows/ci.yml       # Python, Go, and JavaScript CI checks
├── .gitignore
├── frontend/
│   ├── app.js                     # Input, API calls, themes, and history
│   ├── index.html                 # Accessible calculator markup
│   ├── styles.css                 # Responsive light/dark styling
│   └── tests/
│       ├── integration.html       # Browser test runner
│       └── integration.js         # Live API and UI integration checks
├── go-backend/
│   ├── api_test.go                # HTTP handler and CORS tests
│   ├── calculator.go              # Arithmetic implementation
│   ├── calculator_test.go         # Arithmetic tests
│   ├── go.mod
│   └── main.go                    # HTTP API and server configuration
├── python-backend/
│   ├── calculator.py              # Arithmetic implementation
│   ├── server.py                  # HTTP API and server configuration
│   ├── test_api.py                # HTTP integration tests
│   └── test_calculator.py         # Arithmetic tests
├── screenshots/
│   ├── desktop.png
│   └── mobile.png
└── README.md
```
