package main

import "net/http"

// version is the release tag (e.g. "v1.2.0"). Release builds inject it via
// -ldflags "-X main.version=..."; local/dev builds report "dev".
var version = "dev"

// versionInfo handles GET /api/version. It is intentionally unauthenticated
// so the login screen can show the running version before sign-in.
func versionInfo(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, 200, map[string]string{"version": version})
}
