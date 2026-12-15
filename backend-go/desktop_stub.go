//go:build !desktop || (linux && !cgo) || (!windows && !darwin && !linux)

package main

// desktopBuild reports whether this binary was compiled with a native desktop
// shell. Regular `go build` / Docker builds leave it false and run headless.
const desktopBuild = false

// runDesktop is unreachable because detectMode returns modeServer when
// desktopBuild is false, but it must exist for the stub to compile.
func runDesktop() {
	runServer()
}
