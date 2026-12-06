// The Go calculator exposes the same small REST API as the Python backend.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

const maxBodyBytes = 10_000

type calculationRequest struct {
	A         *float64 `json:"a"`
	Operation string   `json:"operation"`
	B         *float64 `json:"b"`
}

type api struct {
	allowedOrigins map[string]struct{}
}

func originsFromEnvironment() map[string]struct{} {
	configured, exists := os.LookupEnv("CORS_ORIGINS")
	if os.Getenv("RENDER") == "true" && (!exists || strings.TrimSpace(configured) == "") {
		log.Fatal("CORS_ORIGINS must be set for Render deployments")
	}
	for _, origin := range strings.Split(configured, ",") {
		if strings.TrimSpace(origin) == "*" {
			log.Fatal("CORS_ORIGINS must list explicit origins; '*' is not allowed")
		}
	}
	if !exists {
		configured = "http://127.0.0.1:5500,http://localhost:5500"
	}
	origins := make(map[string]struct{})
	for _, origin := range strings.Split(configured, ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			origins[origin] = struct{}{}
		}
	}
	if os.Getenv("RENDER") == "true" && len(origins) == 0 {
		log.Fatal("CORS_ORIGINS must contain at least one explicit origin")
	}
	return origins
}

func (a api) writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if status != http.StatusNoContent {
		_ = json.NewEncoder(w).Encode(payload)
	}
}

func (a api) withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			if _, allowed := a.allowedOrigins[origin]; !allowed {
				a.writeJSON(w, http.StatusForbidden, map[string]string{"error": "Origin is not allowed"})
				return
			}
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions && (r.URL.Path == "/api/health" || r.URL.Path == "/api/calculate") {
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			w.Header().Set("Access-Control-Max-Age", "600")
			a.writeJSON(w, http.StatusNoContent, nil)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a api) calculateHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		a.writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Use POST"})
		return
	}
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		a.writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "Content-Type must be application/json"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxBodyBytes)
	defer r.Body.Close()
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	var request calculationRequest
	if err := decoder.Decode(&request); err != nil {
		var maxBytesError *http.MaxBytesError
		if errors.As(err, &maxBytesError) {
			a.writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Request body is too large"})
		} else {
			a.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Provide numeric 'a', 'b', and a supported 'operation'"})
		}
		return
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		a.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Request body must contain one JSON object"})
		return
	}
	if request.A == nil || request.B == nil {
		a.writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Provide numeric 'a', 'b', and a supported 'operation'"})
		return
	}
	result, err := Calculate(*request.A, request.Operation, *request.B)
	if err != nil {
		a.writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	a.writeJSON(w, http.StatusOK, map[string]float64{"result": result})
}

func (a api) healthHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		a.writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "Use GET"})
		return
	}
	a.writeJSON(w, http.StatusOK, map[string]string{"status": "ok", "backend": "go"})
}

func newHandler() http.Handler {
	a := api{allowedOrigins: originsFromEnvironment()}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/health", a.healthHandler)
	mux.HandleFunc("/api/calculate", a.calculateHandler)
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		a.writeJSON(w, http.StatusNotFound, map[string]string{"error": "Route not found"})
	})
	return a.withCORS(mux)
}

func main() {
	host := os.Getenv("HOST")
	if host == "" {
		host = "0.0.0.0"
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8001"
	}
	server := &http.Server{
		Addr:              host + ":" + port,
		Handler:           newHandler(),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}
	log.Printf("Go calculator API listening on http://%s", server.Addr)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	serverErrors := make(chan error, 1)
	go func() { serverErrors <- server.ListenAndServe() }()
	select {
	case err := <-serverErrors:
		if err != nil && err != http.ErrServerClosed {
			log.Fatal(err)
		}
	case <-ctx.Done():
		shutdownContext, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownContext); err != nil {
			log.Printf("Graceful shutdown failed: %v", err)
			_ = server.Close()
		}
	}
}
