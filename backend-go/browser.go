package main

import (
	"fmt"
	"log"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"
)

// shouldOpenBrowser reports whether the app should open the user's browser on
// startup. Standalone executables do; containers don't (no browser inside a
// container, and the user connects from the host). Override with
// SKYLOG_OPEN_BROWSER=true/false.
func shouldOpenBrowser() bool {
	switch strings.ToLower(os.Getenv("SKYLOG_OPEN_BROWSER")) {
	case "1", "true", "yes":
		return true
	case "0", "false", "no":
		return false
	}
	// Heuristics for "running inside a container".
	if _, err := os.Stat("/.dockerenv"); err == nil {
		return false
	}
	if os.Getenv("container") != "" {
		return false
	}
	return true
}

// openBrowserWhenReady opens the app's URL in the default browser shortly
// after startup. Failures are logged and non-fatal — the URL is printed to
// the console either way.
func openBrowserWhenReady(port string) {
	if !shouldOpenBrowser() {
		return
	}
	// Give the HTTP server a moment to bind before launching the browser.
	time.Sleep(500 * time.Millisecond)
	openBrowserURL(fmt.Sprintf("http://localhost:%s", port))
}

// openBrowserURL opens an already-known URL in the user's default browser.
func openBrowserURL(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if err := cmd.Start(); err != nil {
		log.Printf("Could not open browser automatically (%v) — open %s manually", err, url)
	}
}
