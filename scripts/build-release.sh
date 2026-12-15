#!/usr/bin/env bash
#
# Build a self-contained SkyLog desktop app for the current platform.
#
# Usage:
#   ./scripts/build-release.sh [version] [target]
#
# target: windows | macos | linux | native   (default: current platform)
# version defaults to "v0.1.0".
#
# The frontend is built and embedded into the Go binary, then the platform
# package is written to dist/. To build all three platforms, run the script on
# each matching OS (or use the GitHub release workflow).
#
set -euo pipefail

cd "$(dirname "$0")/.."

VERSION="${1:-v0.1.0}"
TARGET="${2:-native}"

echo "==> Building frontend"
(cd frontend && npm ci && npm run build)

echo "==> Embedding frontend into backend"
rm -rf backend-go/webdist
mkdir -p backend-go/webdist
cp -R frontend/dist/. backend-go/webdist/

chmod +x scripts/package-desktop.sh
./scripts/package-desktop.sh "$VERSION" "$TARGET"
