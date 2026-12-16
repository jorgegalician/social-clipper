#!/bin/bash
set -eu
cd "$(dirname "$0")"
target="/Applications/Caption Studio.app"
scripts="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility"
mkdir -p "$scripts"
if [ -e "$target" ] && [ "$(defaults read "$target/Contents/Info.plist" CFBundleIdentifier)" != local.amiga.CaptionStudio ]; then exit 1; fi
pkill -x CaptionStudio 2>/dev/null || true
sleep 0.3
ditto "../Caption Studio.app" "$target"
launcher="$scripts/Caption Studio.lua"
if [ -e "$launcher" ] && ! grep -q 'local.amiga.CaptionStudio' "$launcher"; then exit 1; fi
cat > "$launcher" <<'LUA'
-- local.amiga.CaptionStudio
os.execute('open "/Applications/Caption Studio.app"')
LUA
open "$target"
