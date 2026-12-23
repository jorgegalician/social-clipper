#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
src="${BUILD_DIR:-build}/Social Clipper.app"
target="/Applications/Social Clipper.app"
scripts="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility"
launcher="$scripts/Social Clipper.lua"
if [ ! -d "$src" ] || [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$src/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.SocialClipper ]; then
  echo "Error: valid $src not found. Run scripts/build.sh first." >&2
  exit 1
fi
if [ -e "$target" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$target/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.SocialClipper ]; then
  echo "Error: $target belongs to another app; refusing to overwrite." >&2
  exit 1
fi
if [ -e "$launcher" ] && ! grep -q 'local.amiga.SocialClipper' "$launcher"; then
  echo "Error: $launcher is not owned by Social Clipper; refusing to overwrite." >&2
  exit 1
fi
mkdir -p "$scripts"
pkill -x SocialClipper 2>/dev/null || true
sleep 0.3
stage="$(mktemp -d "/Applications/.Social Clipper.app.stage.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
chmod 755 "$stage"
ditto "$src" "$stage"
rm -rf "$target"
mv "$stage" "$target"
cp "$target/Contents/Resources/Social Clipper.lua" "$launcher"
open "$target"
