//go:build desktop && (windows || darwin || (linux && cgo))

package main

import (
	"fmt"
	"log"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
)

// runDesktop starts the embedded HTTP server and opens the native app window.
// It returns when the user closes the window, then shuts the server down.
func runDesktop() {
	setupDesktopLogging()

	app, err := startServer(modeDesktop)
	if err != nil {
		log.Printf("Failed to start SkyLog: %v", err)
		showFatalError(fmt.Sprintf("SkyLog could not start.\n\n%v", err))
		return
	}
	defer app.stop()

	log.Printf("SkyLog %s desktop app running at %s", version, app.baseURL)
	if err := openDesktopWindow(app.baseURL); err != nil {
		// The native shell could not be created (for example a missing
		// WebView runtime). Fall back to the browser instead of leaving no UI.
		log.Printf("Native window unavailable (%v); opening browser", err)
		openBrowserURL(app.baseURL)
		waitForShutdownSignal()
	}
}

// setupDesktopLogging sends logs to a file because GUI builds have no console
// (Windows -H windowsgui, macOS .app, and Linux desktop launchers).
func setupDesktopLogging() {
	dir, err := ensureDataDir()
	if err != nil {
		return
	}
	file, err := os.OpenFile(filepath.Join(dir, "skylog.log"), os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0644)
	if err != nil {
		return
	}
	log.SetOutput(file)
}

// waitForShutdownSignal blocks until SIGINT/SIGTERM. It is only used when a
// desktop build falls back to the browser and has no native window to close.
func waitForShutdownSignal() {
	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	<-sigCh
}
