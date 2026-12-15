#!/usr/bin/env bash
#
# Build platform app icons from the frontend favicon (frontend/public/favicon.svg).
#
# Requires macOS tools (qlmanage, sips, iconutil) for the source PNG; this is
# how the committed assets under assets/ were generated. The results are
# committed, so this script only needs to be re-run when the logo changes.
#
set -euo pipefail
cd "$(dirname "$0")/.."

SRC="frontend/public/favicon.svg"
OUT="assets/icons"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$OUT"
qlmanage -t -s 1024 -o "$TMP" "$SRC" >/dev/null 2>&1
MASTER="$TMP/$(basename "$SRC").png"

# ── macOS .icns ──
ICONSET="$TMP/SkyLog.iconset"
mkdir -p "$ICONSET"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$MASTER" --out "$ICONSET/icon_${size}x${size}.png" >/dev/null
  double=$((size * 2))
  sips -z "$double" "$double" "$MASTER" --out "$ICONSET/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns -o "$OUT/SkyLog.icns" "$ICONSET"

# ── Linux PNG ──
sips -z 256 256 "$MASTER" --out "$OUT/skylog-256.png" >/dev/null

# ── Windows ICO (PNG-in-ICO container; accepted by Windows Vista+) ──
python3 - "$MASTER" "$OUT/SkyLog.ico" <<'PY'
import struct, sys
from pathlib import Path

src, dst = sys.argv[1], sys.argv[2]
png = Path(src).read_bytes()
header = struct.pack("<HHH", 0, 1, 1)
entry = struct.pack("<BBBBHHII", 0, 0, 0, 0, 1, 32, len(png), 22)
Path(dst).write_bytes(header + entry + png)
PY

echo "Icons written to $OUT"
