#!/usr/bin/env bash
#
# Generate backend-go/skylog_windows_windows_*.syso so the Windows executable
# carries the SkyLog icon and version metadata. Requires go-winres:
#   go install github.com/tc-hib/go-winres@latest
#
# The generated .syso files are committed, so normal builds do not need this
# tool. Re-run it only when the icon or version metadata changes.
#
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v go-winres >/dev/null 2>&1; then
  echo "go-winres not found. Install with: go install github.com/tc-hib/go-winres@latest" >&2
  exit 1
fi

go-winres simply --icon assets/icons/SkyLog.ico \
  --out backend-go/skylog_windows \
  --product-name "SkyLog" \
  --product-version "0.1.2" \
  --file-description "SkyLog Flight Logbook" \
  --copyright "SkyLog contributors"

echo "Wrote backend-go/skylog_windows_windows_amd64.syso"
