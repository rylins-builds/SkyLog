//go:build desktop && linux && cgo

package main

import (
	"fmt"
	"os/exec"

	webview "github.com/webview/webview_go"
)

const desktopBuild = true

func openDesktopWindow(url string) error {
	w := webview.New(false)
	if w == nil {
		return fmt.Errorf("could not create GTK webview")
	}
	defer w.Destroy()

	w.SetTitle("SkyLog")
	w.SetSize(1440, 900, webview.HintNone)
	w.Navigate(url)
	w.Run()
	return nil
}

// showFatalError displays a native alert on Linux when a dialog helper is
// available; otherwise the error remains in skylog.log.
func showFatalError(message string) {
	for _, command := range [][]string{
		{"zenity", "--error", "--title=SkyLog", "--text=" + message},
		{"kdialog", "--error", message, "--title", "SkyLog"},
		{"xmessage", "-center", message},
	} {
		if path, err := exec.LookPath(command[0]); err == nil {
			_ = exec.Command(path, command[1:]...).Run()
			return
		}
	}
}
