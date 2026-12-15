package main

// main chooses between the two ways SkyLog runs:
//
//   - desktop: a native window with the HTTP server embedded inside the app
//     process. Closing the window exits the app, so no terminal is involved.
//   - server: the headless HTTP server used by Docker and local development.
func main() {
	if detectMode() == modeDesktop {
		runDesktop()
		return
	}
	runServer()
}
