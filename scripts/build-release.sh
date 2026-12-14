#!/usr/bin/env bash
#
# Build self-contained SkyLog executables for Windows, macOS and Linux.
#
# Each executable embeds the frontend and the SQLite database (via the pure-Go
# modernc.org/sqlite driver), so no runtime dependencies are needed.
#
# Usage:
#   ./scripts/build-release.sh [version]
#
# Output (dist/):
#   skylog-<version>-windows-amd64.zip    (SkyLog.exe)
#   skylog-<version>-macos-universal.zip  (SkyLog, Apple Silicon + Intel)
#   skylog-<version>-linux-amd64.tar.gz   (skylog)
#
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION="${1:-v0.1.0}"
DIST="dist"

echo "==> Building frontend"
(cd frontend && npm ci && npm run build)

echo "==> Embedding frontend into backend"
rm -rf backend-go/webdist
mkdir -p backend-go/webdist
cp -R frontend/dist/. backend-go/webdist/

echo "==> Building executables"
mkdir -p "$DIST"
cd backend-go

LDFLAGS="-s -w -X main.version=${VERSION}"

CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "$LDFLAGS" -o "../${DIST}/SkyLog.exe" .
CGO_ENABLED=0 GOOS=linux   GOARCH=amd64 go build -trimpath -ldflags "$LDFLAGS" -o "../${DIST}/skylog-linux-amd64" .

# macOS: build both architectures and produce a universal binary with lipo.
CGO_ENABLED=0 GOOS=darwin GOARCH=amd64 go build -trimpath -ldflags "$LDFLAGS" -o "../${DIST}/skylog-darwin-amd64" .
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -trimpath -ldflags "$LDFLAGS" -o "../${DIST}/skylog-darwin-arm64" .
MAC_BIN="SkyLog"
if command -v lipo >/dev/null 2>&1; then
  lipo -create -output "../${DIST}/SkyLog" "../${DIST}/skylog-darwin-amd64" "../${DIST}/skylog-darwin-arm64"
else
  echo "   (lipo not available - shipping Apple Silicon binary only)"
  cp "../${DIST}/skylog-darwin-arm64" "../${DIST}/SkyLog"
fi

cd ..

echo "==> Packaging archives"
(cd "$DIST" && zip -q -j "skylog-${VERSION}-windows-amd64.zip" "SkyLog.exe")
(cd "$DIST" && zip -q -j "skylog-${VERSION}-macos-universal.zip" "$MAC_BIN")
tar -czf "${DIST}/skylog-${VERSION}-linux-amd64.tar.gz" -C "$DIST" skylog-linux-amd64

rm -f "${DIST}/SkyLog.exe" "${DIST}/SkyLog" \
      "${DIST}/skylog-linux-amd64" \
      "${DIST}/skylog-darwin-amd64" "${DIST}/skylog-darwin-arm64"

echo "==> Done:"
ls -lh "$DIST"
