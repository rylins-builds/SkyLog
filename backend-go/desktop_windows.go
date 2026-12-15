//go:build desktop && windows

package main

import (
	"fmt"
	"path/filepath"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

const desktopBuild = true

func openDesktopWindow(url string) error {
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		DataPath:  filepath.Join(dataDir(), "WebView2"),
		AutoFocus: true,
		WindowOptions: webview2.WindowOptions{
			Title:  "SkyLog",
			Width:  1440,
			Height: 900,
			Center: true,
		},
	})
	if w == nil {
		return fmt.Errorf("could not create WebView2 window")
	}
	defer w.Destroy()

	w.Navigate(url)
	w.Run()
	return nil
}

// showFatalError displays a native Windows message box.
func showFatalError(message string) {
	text, _ := windows.UTF16PtrFromString(message)
	title, _ := windows.UTF16PtrFromString("SkyLog")
	_, _ = windows.MessageBox(0, text, title, windows.MB_OK|windows.MB_ICONERROR)
}
