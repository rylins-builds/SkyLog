package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
)

func main() {
	// ── Database ──
	db, err := openDB()
	if err != nil {
		log.Fatalf("Failed to open database: %v", err)
	}
	defer db.Close()

	if err := initDB(context.Background(), db); err != nil {
		log.Fatalf("Failed to initialise database: %v", err)
	}

	log.Println("Database initialised")

	// ── HTTP router ──
	mux := http.NewServeMux()

	// Health check
	mux.HandleFunc("GET /api/health", healthCheck)

	// Running version — public so the login screen can show it pre-auth.
	mux.HandleFunc("GET /api/version", versionInfo)

	// Flight CRUD + dashboard
	registerFlightRoutes(mux, db)

	// Flight attachments
	registerAttachmentRoutes(mux, db)

	// Auth, settings, currency
	registerSettingsRoutes(mux, db)

	// FAA 8710 mappings
	registerFAA8710Routes(mux, db)

	// ── Determine port ──
	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}

	// ── Wrap with CORS + static file serving ──
	// Serves the pre-built frontend from a "static/" directory when present
	// (Docker image / local overrides), otherwise from the copy embedded in
	// the binary (standalone executables).
	handler := staticHandler(corsMiddleware(mux))

	// ── Graceful shutdown ──
	srv := &http.Server{
		Addr:    ":" + port,
		Handler: handler,
	}

	go func() {
		sigCh := make(chan os.Signal, 1)
		signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
		<-sigCh
		log.Println("Shutting down...")
		if err := srv.Shutdown(context.Background()); err != nil {
			log.Printf("Shutdown error: %v", err)
		}
	}()

	log.Printf("SkyLog %s is running at http://localhost:%s", version, port)
	go openBrowserWhenReady(port)

	if err := srv.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatalf("Server error: %v", err)
	}
	log.Println("Server stopped")
}

// ── GET /api/health ──

func healthCheck(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]string{"status": "healthy"})
}

// ── CORS middleware ──

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		w.Header().Set("Access-Control-Allow-Credentials", "true")

		if r.Method == http.MethodOptions {
			w.WriteHeader(204)
			return
		}

		next.ServeHTTP(w, r)
	})
}

// ── SPA static file fallback (see static.go) ──
