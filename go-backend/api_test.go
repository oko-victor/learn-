package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func testAPIHandler() http.Handler {
	a := api{allowedOrigins: map[string]struct{}{
		"http://127.0.0.1:5500": {},
		"http://localhost:5500": {},
	}}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", a.healthHandler)
	mux.HandleFunc("/api/calculate", a.calculateHandler)
	return a.withCORS(mux)
}

func serveAPI(handler http.Handler, method, path, body, contentType, origin string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	if contentType != "" {
		request.Header.Set("Content-Type", contentType)
	}
	if origin != "" {
		request.Header.Set("Origin", origin)
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func TestHealthEndpointAndCORS(t *testing.T) {
	handler := testAPIHandler()
	response := serveAPI(handler, http.MethodGet, "/api/health", "", "", "http://localhost:5500")
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"backend":"go"`) {
		t.Fatalf("health response = %d %s", response.Code, response.Body.String())
	}
	if response.Header().Get("Access-Control-Allow-Origin") != "http://localhost:5500" {
		t.Fatalf("CORS origin = %q", response.Header().Get("Access-Control-Allow-Origin"))
	}
	blocked := serveAPI(handler, http.MethodGet, "/api/health", "", "", "https://untrusted.example")
	if blocked.Code != http.StatusForbidden {
		t.Fatalf("disallowed origin status = %d; want 403", blocked.Code)
	}
	preflight := serveAPI(handler, http.MethodOptions, "/api/calculate", "", "", "http://127.0.0.1:5500")
	if preflight.Code != http.StatusNoContent || !strings.Contains(preflight.Header().Get("Access-Control-Allow-Methods"), "POST") {
		t.Fatalf("preflight response = %d, headers %v", preflight.Code, preflight.Header())
	}
}

func TestCalculationAPIValidation(t *testing.T) {
	handler := testAPIHandler()
	valid := serveAPI(handler, http.MethodPost, "/api/calculate", `{"a":-7,"operation":"modulus","b":3}`, "application/json", "")
	if valid.Code != http.StatusOK || !strings.Contains(valid.Body.String(), `"result":-1`) {
		t.Fatalf("valid response = %d %s", valid.Code, valid.Body.String())
	}
	cases := []struct {
		name, body, contentType string
		status                  int
	}{
		{"malformed JSON", `invalid`, "application/json", http.StatusBadRequest},
		{"zero divisor", `{"a":1,"operation":"divide","b":0}`, "application/json", http.StatusBadRequest},
		{"wrong type", `{"a":true,"operation":"add","b":1}`, "application/json", http.StatusBadRequest},
		{"unknown field", `{"a":1,"operation":"add","b":1,"extra":2}`, "application/json", http.StatusBadRequest},
		{"non-finite", `{"a":1e999,"operation":"add","b":1}`, "application/json", http.StatusBadRequest},
		{"trailing data", `{"a":1,"operation":"add","b":1} {}`, "application/json", http.StatusBadRequest},
		{"unsupported media type", `{"a":1,"operation":"add","b":1}`, "text/plain", http.StatusUnsupportedMediaType},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			response := serveAPI(handler, http.MethodPost, "/api/calculate", tc.body, tc.contentType, "")
			if response.Code != tc.status || !strings.Contains(response.Body.String(), `"error"`) {
				t.Fatalf("response = %d %s; want status %d and JSON error", response.Code, response.Body.String(), tc.status)
			}
		})
	}
	tooLarge := serveAPI(handler, http.MethodPost, "/api/calculate", strings.Repeat(" ", maxBodyBytes+1), "application/json", "")
	if tooLarge.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized body status = %d; want 413", tooLarge.Code)
	}
	wrongMethod := serveAPI(handler, http.MethodGet, "/api/calculate", "", "", "")
	if wrongMethod.Code != http.StatusMethodNotAllowed {
		t.Fatalf("wrong method status = %d; want 405", wrongMethod.Code)
	}
}
