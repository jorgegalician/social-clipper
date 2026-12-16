#!/bin/bash
set -eu
cd "$(dirname "$0")"
target="../Caption Studio.app"
if [ -e "$target" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$target/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.CaptionStudio ]; then
  echo "Error: $target belongs to another app; refusing to overwrite." >&2
  exit 1
fi
stage="$(mktemp -d "../.Caption Studio.app.stage.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
chmod 755 "$stage"
app="$stage/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>CaptionStudio</string>
<key>CFBundleIdentifier</key><string>local.amiga.CaptionStudio</string>
<key>CFBundleName</key><string>Caption Studio</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleLocalizations</key><array><string>en</string><string>es</string></array>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
swiftc -O -module-cache-path /tmp/caption-studio-cache main.swift -o "$app/MacOS/CaptionStudio"
swiftc -O -module-cache-path /tmp/caption-studio-cache faces.swift -o "$app/Resources/faces"
cp render.py framing.py bridge.py studio.html "$app/Resources/"
codesign --force -s - "$stage"
rm -rf "$target"
mv "$stage" "$target"
