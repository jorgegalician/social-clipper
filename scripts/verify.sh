#!/bin/bash
set -eu
cd "$(dirname "$0")/.."

case "${1:-}" in
  ""|--core) ;;
  *) echo "Usage: bash scripts/verify.sh [--core]" >&2; exit 2 ;;
esac
echo "==> Shell syntax"
for s in scripts/*.sh tests/e2e/run.sh; do
  bash -n "$s"
done

echo "==> Python unit tests"
python3 -m unittest discover -v

echo "==> Page JS syntax & logic tests"
node tests/test_studio_js.mjs

echo "==> Swift typecheck"
source scripts/sparkle.sh
prepare_sparkle
swiftc -typecheck -F "$sparkle" -module-cache-path /tmp/social-clipper-cache src/app/*.swift
swiftc -typecheck -module-cache-path /tmp/social-clipper-cache src/faces/faces.swift

echo "==> Build and install guards"
guard="$(mktemp -d)"
trap 'rm -rf "$guard"' EXIT
mkdir -p "$guard/Social Clipper.app/Contents"
cat > "$guard/Social Clipper.app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>example.other</string></dict></plist>
PLIST
refuses() {
  if BUILD_DIR="$guard" bash "$1" >"$guard/log" 2>&1 || ! grep -Fq "$2" "$guard/log"; then
    cat "$guard/log" >&2
    echo "FAIL: $1 accepted another app's bundle" >&2
    exit 1
  fi
}
refuses scripts/build.sh 'belongs to another app'
refuses scripts/install.sh 'Run scripts/build.sh first'
[ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$guard/Social Clipper.app/Contents/Info.plist")" = example.other ]
[ "$(VERSION=1.2.3 BUILD_NUMBER=9 bash scripts/build.sh --print-version)" = "1.2.3 9" ]
if VERSION=1.2 bash scripts/build.sh --print-version 2>/dev/null; then
  echo "FAIL: build.sh accepted an invalid version" >&2; exit 1
fi
rm -rf "$guard"
trap - EXIT

if [ -x /opt/homebrew/bin/ffmpeg ]; then
  echo "==> faces.swift & ProRes verify smoke test"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  swiftc -O -module-cache-path /tmp/social-clipper-cache src/faces/faces.swift -o "$tmp/faces"
  /opt/homebrew/bin/ffmpeg -nostdin -loglevel error -y \
    -f lavfi -i color=c=black:s=320x180:r=30:d=1 \
    -f lavfi -i sine=frequency=440:sample_rate=48000:duration=1 \
    -c:v libx264 -pix_fmt yuv420p -c:a aac "$tmp/test.mp4"
  "$tmp/faces" "$tmp/test.mp4" > "$tmp/out.json"
  /opt/homebrew/bin/ffmpeg -nostdin -loglevel error -y \
    -f lavfi -i color=c=black:s=1080x1920:r=24:d=0.5 \
    -f lavfi -i sine=frequency=440:sample_rate=48000:duration=0.5 \
    -c:v prores_ks -profile:v 3 -pix_fmt yuv422p10le -c:a pcm_s16le "$tmp/hq.mov"
  PYTHONPATH=src/bridge python3 - "$tmp/out.json" "$tmp/hq.mov" <<'PY'
import json, sys
from pathlib import Path
import render
data = json.load(open(sys.argv[1]))
assert data['rate'] == 15.0, data['rate']
assert isinstance(data['faces'], list) and len(data['faces']) >= 10, len(data['faces'])
assert isinstance(data['audio'], list) and len(data['audio']) == len(data['faces']), (len(data['audio']), len(data['faces']))
assert all(len(row) == 13 for row in data['audio']), 'Expected 13 audio features per tick'
render.verify(Path(sys.argv[2]), {'w': 1080, 'h': 1920, 'frames': 12, 'fps': 24.0}, 'prores')
print(f"faces & ProRes 422 HQ smoke OK: {len(data['faces'])} ticks, 13 audio features/tick")
PY

else
  echo "SKIP: ffmpeg media smoke test (missing /opt/homebrew/bin/ffmpeg)"
fi

if [ "${1:-}" = --core ]; then
  echo "PARTIAL: core checks passed. Playback and audio output were NOT verified."
else
  bash tests/e2e/run.sh
  echo "==> All checks passed, including captured playback audio"
fi
