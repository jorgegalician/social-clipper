#!/bin/bash
set -eu
cd "$(dirname "$0")"
target="../Video Clip Studio.app"
if [ -e "$target" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$target/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.VideoClipStudio ]; then
  echo "Error: $target belongs to another app; refusing to overwrite." >&2
  exit 1
fi
stage="$(mktemp -d "../.Video Clip Studio.app.stage.XXXXXX")"
icontmp="$(mktemp -d "/tmp/video-clip-studio-icon.XXXXXX")"
trap 'rm -rf "$stage" "$icontmp"' EXIT
chmod 755 "$stage"
app="$stage/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>VideoClipStudio</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleIdentifier</key><string>local.amiga.VideoClipStudio</string>
<key>CFBundleName</key><string>Video Clip Studio</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleLocalizations</key><array><string>en</string><string>es</string></array>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
swiftc -O -module-cache-path /tmp/video-clip-studio-cache main.swift -o "$app/MacOS/VideoClipStudio"
swiftc -O -module-cache-path /tmp/video-clip-studio-cache faces.swift -o "$app/Resources/faces"
cp render.py framing.py bridge.py studio.html "$app/Resources/"
iconset="$icontmp/AppIcon.iconset"
mkdir -p "$iconset"
for sz in 16 32 128 256 512; do
  sips -s format png -z "$sz" "$sz" AppIcon.png --out "$iconset/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -s format png -z "$sz2" "$sz2" AppIcon.png --out "$iconset/icon_${sz}x${sz}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$app/Resources/AppIcon.icns"
codesign --force -s - "$stage"
rm -rf "$target"
mv "$stage" "$target"
