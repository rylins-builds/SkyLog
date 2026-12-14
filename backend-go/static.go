package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path"
	"strings"
)

// embeddedWeb holds the frontend production build, copied into webdist/ by
// scripts/build-release.sh, the Dockerfile, and the release workflow. A fresh
// clone only contains webdist/.gitignore, which keeps the embed compilable
// without requiring a frontend build first.
//
//go:embed all:webdist
var embeddedWeb embed.FS

// staticHandler returns the handler for non-API requests. It prefers a
// "static/" directory next to the working directory when present (the Docker
// image and local overrides), otherwise it serves the frontend embedded in
// the binary — this is what makes the standalone executables self-contained.
func staticHandler(apiHandler http.Handler) http.Handler {
	if info, err := os.Stat("static"); err == nil && info.IsDir() {
		log.Printf("Serving static files from static/")
		return withStaticFallback(apiHandler, os.DirFS("static"))
	}

	sub, err := fs.Sub(embeddedWeb, "webdist")
	if err != nil {
		log.Printf("Embedded frontend unavailable: %v", err)
		return apiHandler
	}
	log.Printf("Serving embedded frontend")
	return withStaticFallback(apiHandler, sub)
}

// withStaticFallback serves static files for any non-API path. If the
// requested file doesn't exist it falls back to index.html so client-side
// routes (e.g. /logbook, /settings) work on refresh and deep links.
func withStaticFallback(apiHandler http.Handler, staticFS fs.FS) http.Handler {
	fileServer := http.FileServer(http.FS(staticFS))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// API paths go straight to the mux.
		if strings.HasPrefix(r.URL.Path, "/api/") {
			apiHandler.ServeHTTP(w, r)
			return
		}

		// URL paths are always slash-separated, so use the path package
		// (not filepath) to stay correct on Windows as well.
		cleanPath := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if cleanPath == "" {
			cleanPath = "index.html"
		}
		if _, err := fs.Stat(staticFS, cleanPath); err == nil {
			fileServer.ServeHTTP(w, r)
			return
		}

		index, err := fs.ReadFile(staticFS, "index.html")
		if err != nil {
			// No frontend built — API-only mode (e.g. `go run .` without a
			// frontend build, where Vite serves the UI on its own port).
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Write(index)
	})
}
