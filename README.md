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

The browser sends a small JSON request to the selected Python or Go API. Locally, Python listens on port `8000` and Go on port `8001`; Render supplies each deployed service's `PORT`. Both implement `POST /api/calculate` and `GET /api/health`. The user interface does not evaluate expression strings or calculate results locally. History and the selected color theme stay in the current browser's `localStorage`.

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

The backends read `HOST` and `PORT`; ports default to `8000` (Python) and `8001` (Go), and the bind address defaults to `0.0.0.0` so Render can route traffic. Both backends allow the local frontend origins by default. Set `CORS_ORIGINS` to a comma-separated list of exact origins. In Render, it must be configured and must not contain `*`.

```sh
PORT=8100 python3 python-backend/server.py
```

The Vercel build generates `frontend/deployment-config.js` from `CALCULATOR_PYTHON_API_URL` and `CALCULATOR_GO_API_URL`. The generated file is ignored by Git. When running locally without a build, `frontend/app.js` uses localhost defaults.

## Deployment

### Render

Create a Blueprint from this repository and Render will configure two web services from `render.yaml`. Each service uses `/api/health` for its health check and receives its listening port through `PORT`.

Choose the Vercel project name first so you know its expected production hostname. During the initial Blueprint creation, Render prompts for `CORS_ORIGINS` because the field uses `sync: false`; enter the expected Vercel origin on **both** services:

| Key | Value |
| --- | --- |
| `CORS_ORIGINS` | `https://<your-vercel-project>.vercel.app` plus any custom frontend origins, comma-separated |

For example: `https://arithmetica.vercel.app,https://calculator.example.com`. Use only exact browser origins (scheme and hostname, no path or trailing slash). Render also sets `RENDER=true`; each backend refuses to start if the allowlist is absent, empty, or contains `*`. If Vercel assigns a different hostname or you add a custom domain, update `CORS_ORIGINS` on both services and redeploy them. The frontend has separate API URL variables, so the two Render service URLs stay independent.

The Render service names in the blueprint are `arithmetica-python` and `arithmetica-go`; the actual `onrender.com` hostnames are assigned by Render and should be copied from each service's dashboard.

### Vercel

Import the repository as a Vercel project after creating the Render services. Set **Root Directory** to the repository root (leave it as `.`), with these build settings (also declared in `vercel.json`):

| Setting | Value |
| --- | --- |
| Framework Preset | Other |
| Build Command | `node frontend/build-config.js` |
| Output Directory | `frontend` |
| Install Command | leave default / no dependencies |

Add both variables for **Production**, **Preview**, and **Development** environments as needed. Values must be HTTPS origins without paths:

| Key | Value |
| --- | --- |
| `CALCULATOR_PYTHON_API_URL` | `https://<your-python-service>.onrender.com` |
| `CALCULATOR_GO_API_URL` | `https://<your-go-service>.onrender.com` |

If the actual Vercel hostname differs from the one you entered during Blueprint creation, update `CORS_ORIGINS` on both Render services. If you use a Vercel preview URL or custom domain, add each exact origin to both allowlists. Redeploy the Vercel project after changing its API URL variables so the static config is regenerated.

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
