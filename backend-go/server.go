package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// appMode controls whether SkyLog opens a native desktop window or runs as a
// headless HTTP server (the Docker / development mode).
type appMode int

const (
	modeServer appMode = iota
	modeDesktop
)

// detectMode chooses the launch mode. Explicit flags/env vars win, then
// container detection, then whether the binary was built with desktop support.
func detectMode() appMode {
	for _, arg := range os.Args[1:] {
		switch strings.ToLower(arg) {
		case "--server", "--headless":
			return modeServer
		case "--desktop":
			return modeDesktop
		}
	}

	switch strings.ToLower(os.Getenv("SKYLOG_DESKTOP")) {
	case "1", "true", "yes":
		return modeDesktop
	case "0", "false", "no":
		return modeServer
	}

	if os.Getenv("SKYLOG_DOCKER") == "true" {
		return modeServer
	}
	if !desktopBuild {
		return modeServer
	}
	return modeDesktop
}

// appServer owns the HTTP server and database for the lifetime of the app.
type appServer struct {
	srv     *http.Server
	db      *sql.DB
	port    string
	baseURL string
}

func (a *appServer) stop() {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := a.srv.Shutdown(ctx); err != nil {
		log.Printf("Shutdown error: %v", err)
	}
	if err := a.db.Close(); err != nil {
		log.Printf("Database close error: %v", err)
	}
}

// startServer opens the database, builds the API/static handler, and starts
// serving. Desktop mode binds a loopback-only port so the app never exposes
// the logbook to the local network.
func startServer(mode appMode) (*appServer, error) {
	db, err := openDB()
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}
	if err := initDB(context.Background(), db); err != nil {
		db.Close()
		return nil, fmt.Errorf("initialise database: %w", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", healthCheck)
	mux.HandleFunc("GET /api/version", versionInfo)
	registerFlightRoutes(mux, db)
	registerAttachmentRoutes(mux, db)
	registerSettingsRoutes(mux, db)
	registerFAA8710Routes(mux, db)

	listener, port, err := listen(mode)
	if err != nil {
		db.Close()
		return nil, err
	}

	srv := &http.Server{
		Handler:           staticHandler(corsMiddleware(mux)),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		if err := srv.Serve(listener); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Printf("Server error: %v", err)
		}
	}()

	host := "localhost"
	if mode == modeDesktop {
		host = "127.0.0.1"
	}
	return &appServer{
		srv:     srv,
		db:      db,
		port:    port,
		baseURL: fmt.Sprintf("http://%s:%s", host, port),
	}, nil
}

// listen returns the listener and chosen port for the given mode. Desktop
// mode defaults to an ephemeral loopback port so multiple desktop instances
// never collide with Docker or a development server; set PORT to pin one.
func listen(mode appMode) (net.Listener, string, error) {
	if mode == modeDesktop {
		port := os.Getenv("PORT")
		if port == "" {
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				return nil, "", fmt.Errorf("listen on loopback: %w", err)
			}
			return listener, strconv.Itoa(listener.Addr().(*net.TCPAddr).Port), nil
		}
		listener, err := net.Listen("tcp", "127.0.0.1:"+port)
		if err != nil {
			return nil, "", fmt.Errorf("listen on port %s: %w", port, err)
		}
		return listener, port, nil
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}
	listener, err := net.Listen("tcp", ":"+port)
	if err != nil {
		return nil, "", fmt.Errorf("listen on port %s: %w", port, err)
	}
	return listener, port, nil
}

// runServer is the headless mode used by Docker and local development.
func runServer() {
	app, err := startServer(modeServer)
	if err != nil {
		log.Fatalf("Failed to start SkyLog: %v", err)
	}
	defer app.stop()

	log.Printf("SkyLog %s is running at %s", version, app.baseURL)
	go openBrowserWhenReady(app.port)

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh
	log.Println("Shutting down...")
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
