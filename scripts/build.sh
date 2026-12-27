#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
source scripts/sparkle.sh
version=${VERSION:-1.0.0}
number=${BUILD_NUMBER:-2}
if ! [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$number" =~ ^[1-9][0-9]*$ ]]; then
    echo "Expected VERSION=x.y.z and a positive integer BUILD_NUMBER" >&2
    exit 1
fi
if [ -z "${VERSION:-}${BUILD_NUMBER:-}" ]; then
  # Local builds sort after the release they contain and before the next one.
  # Release 1.0.0 was build 2 and each later release adds one.
  tags="$(git tag --merged HEAD --sort=-v:refname 'v[0-9]*' 2>/dev/null || true)"
  if [ -n "$tags" ]; then
    latest="${tags%%$'\n'*}"
    version="${latest#v}"
    number="$(($(wc -l <<<"$tags") + 1))"
    ahead="$(git rev-list --count "$latest..HEAD")"
    if [ "$ahead" -gt 0 ]; then number="$number.$ahead"; fi
  fi
fi
if [ "${1:-}" = --print-version ]; then
  echo "$version $number"
  exit 0
fi
source scripts/signing.sh
identity="$(signing_identity)"
if [ "$identity" = - ]; then
  echo "NOTE: signing ad-hoc, because the Social Clipper certificate is not in the Keychain" >&2
fi
prepare_sparkle
out="${BUILD_DIR:-build}"
mkdir -p "$out"
target="$out/Social Clipper.app"
if [ -e "$target" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$target/Contents/Info.plist" 2>/dev/null || true)" != local.amiga.SocialClipper ]; then
  echo "Error: $target belongs to another app; refusing to overwrite." >&2
  exit 1
fi
stage="$(mktemp -d "$out/.Social Clipper.app.stage.XXXXXX")"
icontmp="$(mktemp -d "/tmp/social-clipper-icon.XXXXXX")"
trap 'rm -rf "$stage" "$icontmp"' EXIT
chmod 755 "$stage"
app="$stage/Contents"
mkdir -p "$app/MacOS" "$app/Resources"
cat > "$app/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>SocialClipper</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundleIdentifier</key><string>local.amiga.SocialClipper</string>
<key>CFBundleName</key><string>Social Clipper</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>$number</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>LSMinimumSystemVersion</key><string>15.0</string>
<key>SUFeedURL</key><string>$feed</string>
<key>SUPublicEDKey</key><string>$sparkle_public_key</string>
<key>SUVerifyUpdateBeforeExtraction</key><true/>
<key>SURequireSignedFeed</key><true/>
<key>SURequireFeedBundleIdentifier</key><true/>
<key>SUAllowsAutomaticUpdates</key><false/>
<key>CFBundleLocalizations</key><array><string>en</string><string>es</string></array>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
mkdir -p "$app/Frameworks"
ditto "$sparkle/Sparkle.framework" "$app/Frameworks/Sparkle.framework"
cp "$sparkle/LICENSE" "$app/Resources/Sparkle-LICENSE.txt"
swiftc -O -wmo -F "$sparkle" -framework Sparkle -Xlinker -rpath -Xlinker @executable_path/../Frameworks \
  -module-cache-path /tmp/social-clipper-cache src/app/*.swift -o "$app/MacOS/SocialClipper"
swiftc -O -module-cache-path /tmp/social-clipper-cache src/faces/faces.swift -o "$app/Resources/faces"
python="$(uv --no-cache python find --managed-python 3.12)"
"$python" -I -B scripts/bundle_runtime.py "$app/Resources" "$identity"
python3 scripts/bundle_page.py "$app/Resources/studio.html"
cp "src/launcher/Social Clipper.lua" src/bridge/*.py "$app/Resources/"
cp -R assets/fonts "$app/Resources/Fonts"
iconset="$icontmp/AppIcon.iconset"
mkdir -p "$iconset"
for sz in 16 32 128 256 512; do
  sips -s format png -z "$sz" "$sz" assets/AppIcon.png --out "$iconset/icon_${sz}x${sz}.png" >/dev/null
  sz2=$((sz * 2))
  sips -s format png -z "$sz2" "$sz2" assets/AppIcon.png --out "$iconset/icon_${sz}x${sz}@2x.png" >/dev/null
done
iconutil -c icns "$iconset" -o "$app/Resources/AppIcon.icns"
codesign --force -s "$identity" "$app/Resources/faces"
codesign --force -s "$identity" "$stage"
codesign --verify --deep --strict "$stage"
rm -rf "$target"
mv "$stage" "$target"
