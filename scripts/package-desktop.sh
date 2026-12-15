#!/usr/bin/env bash
#
# Package SkyLog desktop apps.
#
# Usage:
#   ./scripts/package-desktop.sh [version] [target]
#
# target: windows | macos | linux | native   (default: current platform)
# version defaults to "dev".
#
# Outputs into dist/:
#   skylog-<version>-windows-amd64.zip    (SkyLog.exe, GUI subsystem, no console)
#   skylog-<version>-macos-universal.zip  (SkyLog.app)
#   skylog-<version>-linux-amd64.tar.gz   (skylog + launcher + desktop file)
#
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${1:-dev}"
TARGET="${2:-native}"
DIST="dist"
mkdir -p "$DIST"

if [ "$TARGET" = "native" ]; then
  case "$(uname -s)" in
    Darwin) TARGET="macos" ;;
    Linux)  TARGET="linux" ;;
    MINGW*|MSYS*|CYGWIN*) TARGET="windows" ;;
    *) echo "Unknown host OS: $(uname -s)" >&2; exit 1 ;;
  esac
fi

build_windows() {
  echo "==> Building Windows desktop app"
  (cd backend-go && CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath \
    -tags desktop \
    -ldflags "-s -w -H windowsgui -X main.version=${VERSION}" \
    -o "../${DIST}/SkyLog.exe" .)
  (cd "$DIST" && zip -q -j "skylog-${VERSION}-windows-amd64.zip" SkyLog.exe)
  rm -f "${DIST}/SkyLog.exe"
}

build_macos() {
  echo "==> Building macOS desktop app"
  local app="${DIST}/SkyLog.app"
  local bundle_version="${VERSION#v}"
  rm -rf "$app"
  mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
  (cd backend-go
    for arch in amd64 arm64; do
      CGO_ENABLED=1 GOOS=darwin GOARCH="$arch" go build -trimpath \
        -tags desktop -ldflags "-s -w -X main.version=${VERSION}" \
        -o "../${DIST}/skylog-darwin-${arch}" .
    done
    lipo -create -output "../${app}/Contents/MacOS/SkyLog" \
      "../${DIST}/skylog-darwin-amd64" "../${DIST}/skylog-darwin-arm64")
  rm -f "${DIST}/skylog-darwin-amd64" "${DIST}/skylog-darwin-arm64"
  cp assets/icons/SkyLog.icns "$app/Contents/Resources/SkyLog.icns"
  cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>SkyLog</string>
  <key>CFBundleDisplayName</key><string>SkyLog</string>
  <key>CFBundleIdentifier</key><string>com.rylinsbuilds.skylog</string>
  <key>CFBundleVersion</key><string>${bundle_version}</string>
  <key>CFBundleShortVersionString</key><string>${bundle_version}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>SkyLog</string>
  <key>CFBundleIconFile</key><string>SkyLog</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
</dict>
</plist>
PLIST
  (cd "$DIST" && zip -q -r "skylog-${VERSION}-macos-universal.zip" SkyLog.app)
  rm -rf "$app"
}

build_linux() {
  echo "==> Building Linux desktop app"
  (cd backend-go && CGO_ENABLED=1 GOOS=linux GOARCH=amd64 go build -trimpath \
    -tags desktop -ldflags "-s -w -X main.version=${VERSION}" \
    -o "../${DIST}/skylog" .)
  local pkg="${DIST}/linux-package"
  rm -rf "$pkg"
  mkdir -p "$pkg/share/applications" "$pkg/share/icons/hicolor/256x256/apps" "$pkg/bin"
  cp "${DIST}/skylog" "$pkg/bin/skylog"
  cp assets/icons/skylog-256.png "$pkg/share/icons/hicolor/256x256/apps/skylog.png"
  cat > "$pkg/share/applications/skylog.desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=SkyLog
Comment=Privacy-first digital flight logbook
Exec=skylog
Icon=skylog
Terminal=false
Categories=Office;Utility;
StartupWMClass=skylog
DESKTOP
  cat > "$pkg/install.sh" <<'INSTALL'
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
PREFIX="${PREFIX:-$HOME/.local}"
install -Dm755 bin/skylog "$PREFIX/bin/skylog"
install -Dm644 share/applications/skylog.desktop "$PREFIX/share/applications/skylog.desktop"
install -Dm644 share/icons/hicolor/256x256/apps/skylog.png "$PREFIX/share/icons/hicolor/256x256/apps/skylog.png"
echo "SkyLog installed to $PREFIX. Launch it from your app menu or run: $PREFIX/bin/skylog"
INSTALL
  chmod +x "$pkg/install.sh"
  tar -czf "${DIST}/skylog-${VERSION}-linux-amd64.tar.gz" -C "$pkg" .
  rm -rf "${DIST}/skylog" "$pkg"
}

case "$TARGET" in
  windows) build_windows ;;
  macos)   build_macos ;;
  linux)   build_linux ;;
  all)
    build_windows
    build_macos
    build_linux
    ;;
  *) echo "Unknown target: $TARGET" >&2; exit 1 ;;
esac

echo "==> Done:"
ls -lh "$DIST"
