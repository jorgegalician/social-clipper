#!/bin/bash
set -eu
cd "$(dirname "$0")"
src="../Caption Studio.app"
target="/Applications/Caption Studio.app"
scripts="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility"
launcher="$scripts/Caption Studio.lua"
if [ ! -d "$src" ] || [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$src/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.CaptionStudio ]; then
  echo "Error: valid $src not found. Run build.sh first." >&2
  exit 1
fi
if [ -e "$target" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$target/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.CaptionStudio ]; then
  echo "Error: $target belongs to another app; refusing to overwrite." >&2
  exit 1
fi
if [ -e "$launcher" ] && ! grep -q 'local.amiga.CaptionStudio' "$launcher"; then
  echo "Error: $launcher is not owned by Caption Studio; refusing to overwrite." >&2
  exit 1
fi
mkdir -p "$scripts"
pkill -x CaptionStudio 2>/dev/null || true
sleep 0.3
stage="$(mktemp -d "/Applications/.Caption Studio.app.stage.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
chmod 755 "$stage"
ditto "$src" "$stage"
rm -rf "$target"
mv "$stage" "$target"
cat > "$launcher" <<'LUA'
-- local.amiga.CaptionStudio
os.execute('open "/Applications/Caption Studio.app"')
LUA
open "$target"
