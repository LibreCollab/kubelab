package httpapi

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

func New(logger *slog.Logger, static http.Handler) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("/api/healthz", onlyMethod(http.MethodGet, healthz))
	mux.HandleFunc("/api/me", onlyMethod(http.MethodGet, me))
	mux.Handle("/", apiNotFound(static))

	return withLogging(logger, withSecurityHeaders(mux))
}

func healthz(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, r.Method, http.StatusOK, map[string]string{
		"status":  "ok",
		"service": "kubelab-api",
	})
}

func me(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, r.Method, http.StatusUnauthorized, map[string]string{
		"error": "not_authenticated",
	})
}

func onlyMethod(allowed string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ok := r.Method == allowed || (allowed == http.MethodGet && r.Method == http.MethodHead)
		if !ok {
			allowHeader := allowed
			if allowed == http.MethodGet {
				allowHeader = "GET, HEAD"
			}
			w.Header().Set("Allow", allowHeader)
			writeJSON(w, r.Method, http.StatusMethodNotAllowed, map[string]string{"error": "method_not_allowed"})
			return
		}
		next(w, r)
	}
}

func apiNotFound(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			writeJSON(w, r.Method, http.StatusNotFound, map[string]string{"error": "not_found"})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func withSecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		headers := w.Header()
		headers.Set("X-Content-Type-Options", "nosniff")
		headers.Set("X-Frame-Options", "DENY")
		headers.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		headers.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, method string, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if method == http.MethodHead {
		return
	}
	_ = json.NewEncoder(w).Encode(payload)
}

type statusRecorder struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
}

func (recorder *statusRecorder) WriteHeader(status int) {
	if !recorder.wroteHeader && status >= 200 {
		recorder.status = status
		recorder.wroteHeader = true
	}
	recorder.ResponseWriter.WriteHeader(status)
}

func (recorder *statusRecorder) Write(body []byte) (int, error) {
	if !recorder.wroteHeader {
		recorder.wroteHeader = true
	}
	return recorder.ResponseWriter.Write(body)
}

func (recorder *statusRecorder) Unwrap() http.ResponseWriter {
	return recorder.ResponseWriter
}

func withLogging(logger *slog.Logger, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		recorder := &statusRecorder{ResponseWriter: w, status: http.StatusOK}

		defer func() {
			if recovered := recover(); recovered != nil {
				logger.Error("http_panic", "method", r.Method, "path", r.URL.Path, "panic", recovered)
				if !recorder.wroteHeader {
					writeJSON(recorder, r.Method, http.StatusInternalServerError, map[string]string{
						"error": "internal_server_error",
					})
				}
			}
			logger.Info("http_request",
				"method", r.Method,
				"path", r.URL.Path,
				"status", recorder.status,
				"duration", time.Since(start).String(),
			)
		}()

		next.ServeHTTP(recorder, r)
	})
}
