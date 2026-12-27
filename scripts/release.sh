#!/bin/bash
# Prepare a local GitHub release. This never publishes, pushes or installs.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/sparkle.sh
source scripts/signing.sh
if [ "$#" -lt 2 ] || [ "$#" -gt 3 ] || ! [[ "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$2" =~ ^[1-9][0-9]*$ ]]; then
    echo "Usage: bash scripts/release.sh VERSION BUILD_NUMBER [notes.txt]" >&2
    exit 2
fi
version=$1
number=$2
root="${RELEASE_DIR:-$PWD/build/releases}"
dest="$root/$version"
if [ -e "$dest" ]; then echo "Release already exists: $dest" >&2; exit 1; fi
prepare_sparkle
bin="$sparkle/bin"
if [ "$("$bin/generate_keys" --account "$sparkle_account" -p)" != "$sparkle_public_key" ]; then
    echo "Missing or mismatched Social Clipper signing key in Keychain" >&2
    exit 1
fi
if [ "$(signing_identity)" != "$certificate" ]; then
    echo "Missing Social Clipper certificate in Keychain. Import it as docs/releasing.md describes" >&2
    exit 1
fi
mkdir -p "$root"
work=$(mktemp -d "$root/.package.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/assets"
VERSION="$version" BUILD_NUMBER="$number" BUILD_DIR="$work/disk" bash scripts/build.sh
ln -s /Applications "$work/disk/Applications"
name="Social-Clipper-$version"
dmg="$work/assets/$name.dmg"
xml="$work/assets/appcast.xml"
hdiutil create -quiet -volname "Social Clipper" -fs HFS+ -format UDZO -srcfolder "$work/disk" "$dmg"
hdiutil verify -quiet "$dmg"
# Check what people download, not the folder it was made from.
mkdir "$work/mount"
hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/mount" "$dmg"
trap 'hdiutil detach -quiet "$work/mount" || true; rm -rf "$work"' EXIT
check_release_signature "$work/mount/Social Clipper.app"
python3 scripts/check_private.py "$work/mount"
hdiutil detach -quiet "$work/mount"
trap 'rm -rf "$work"' EXIT
prefix="$releases/download/v$version/"
if [ "$#" = 3 ]; then cp "$3" "$work/assets/$name.txt"; fi
"$bin/generate_appcast" --account "$sparkle_account" --maximum-deltas 0 \
    --download-url-prefix "$prefix" --embed-release-notes "$work/assets"
"$bin/sign_update" --account "$sparkle_account" --verify "$xml"
signature=$(python3 scripts/check_appcast.py "$xml" "$dmg" "$prefix" "$version" "$number")
"$bin/sign_update" --account "$sparkle_account" --verify "$dmg" "$signature"
mkdir "$work/verified"
mv "$dmg" "$xml" "$work/verified/"
if [ "${INCLUDE_SOURCES:-0}" = 1 ]; then
    python3 scripts/release_sources.py "$work/disk/Social Clipper.app/Contents/Resources" \
        "$work/verified/Media-Sources-$version.tar" "$version" "$number"
fi
mv "$work/verified" "$dest"
echo "Verified local release for tag v$version in $dest"
