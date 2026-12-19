#!/bin/bash
set -eu
cd "$(dirname "$0")"
src="../Video Clip Studio.app"
target="/Applications/Video Clip Studio.app"
scripts="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility"
launcher="$scripts/Video Clip Studio.lua"
if [ ! -d "$src" ] || [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$src/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.VideoClipStudio ]; then
  echo "Error: valid $src not found. Run build.sh first." >&2
  exit 1
fi
if [ -e "$target" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$target/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.VideoClipStudio ]; then
  echo "Error: $target belongs to another app; refusing to overwrite." >&2
  exit 1
fi
if [ -e "$launcher" ] && ! grep -q 'local.amiga.VideoClipStudio' "$launcher"; then
  echo "Error: $launcher is not owned by Video Clip Studio; refusing to overwrite." >&2
  exit 1
fi
mkdir -p "$scripts"
pkill -x VideoClipStudio 2>/dev/null || true
sleep 0.3
stage="$(mktemp -d "/Applications/.Video Clip Studio.app.stage.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
chmod 755 "$stage"
ditto "$src" "$stage"
rm -rf "$target"
mv "$stage" "$target"
cat > "$launcher" <<'LUA'
-- local.amiga.VideoClipStudio
os.execute('open "/Applications/Video Clip Studio.app"')
LUA
open "$target"
