//go:build desktop && darwin

package main

import (
	"fmt"
	"os/exec"

	webview "github.com/webview/webview_go"
)

// desktopBuild reports whether this binary was compiled with a native desktop
// shell. Regular `go build` / Docker builds leave it false and run headless.
const desktopBuild = true

func openDesktopWindow(url string) error {
	w := webview.New(false)
	if w == nil {
		return fmt.Errorf("could not create macOS webview")
	}
	defer w.Destroy()

	w.SetTitle("SkyLog")
	w.SetSize(1440, 900, webview.HintNone)
	w.Navigate(url)
	w.Run()
	return nil
}

// showFatalError displays a native alert on macOS.
func showFatalError(message string) {
	script := fmt.Sprintf("display alert %q message %q as critical", "SkyLog", message)
	_ = exec.Command("osascript", "-e", script).Run()
}
