package main

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
)

// dataDir returns the directory where SkyLog stores its database and uploaded
// attachments. Precedence:
//
//  1. SKYLOG_DATA_DIR environment variable (explicit override)
//  2. /app/data when running inside the Docker image, detected via the
//     SKYLOG_DOCKER marker set by the image
//  3. The OS-native per-user data directory, so standalone executables keep
//     data in the conventional place for each platform:
//     Windows: %AppData%\SkyLog
//     macOS:   ~/Library/Application Support/SkyLog
//     Linux:   ~/.config/skylog
func dataDir() string {
	if dir := os.Getenv("SKYLOG_DATA_DIR"); dir != "" {
		return dir
	}
	if os.Getenv("SKYLOG_DOCKER") == "true" {
		return "/app/data"
	}
	base, err := os.UserConfigDir()
	if err != nil {
		// Fall back to a directory next to the executable.
		base = "."
	}
	if runtime.GOOS == "windows" {
		return filepath.Join(base, "SkyLog")
	}
	return filepath.Join(base, "skylog")
}

// ensureDataDir creates the data directory (and its attachments subfolder).
func ensureDataDir() (string, error) {
	dir := dataDir()
	if err := os.MkdirAll(filepath.Join(dir, "attachments"), 0755); err != nil {
		return "", fmt.Errorf("create data dir: %w", err)
	}
	log.Printf("Data directory: %s", dir)
	return dir, nil
}
