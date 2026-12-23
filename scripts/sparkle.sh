#!/bin/bash
# Source from the checkout root. Only build machines need the release tools.
sparkle_version=2.11.0
sparkle_sha=34940e60a4f8a0b1c3bcbb8a6ecc15a0708b55d0b667e9a3bfc732df354bb89e
sparkle="$PWD/build/Sparkle-$sparkle_version"
sparkle_account=local.amiga.SocialClipper
sparkle_public_key='rdAYPt4T4Pr8Or4+FXyCgSpsgqPynJbj8OxkpWKqv8Q='
releases=https://github.com/jorgegalician/social-clipper/releases
feed="$releases/latest/download/appcast.xml"

prepare_sparkle() (
    mkdir -p build
    tmp=$(mktemp -d build/sparkle.XXXXXX)
    trap 'rm -rf "$tmp"' EXIT
    archive="$sparkle.tar.xz"
    if [ ! -f "$archive" ]; then
        curl --fail --location --silent --show-error --retry 3 \
          "https://github.com/sparkle-project/Sparkle/releases/download/$sparkle_version/Sparkle-$sparkle_version.tar.xz" -o "$tmp/download"
        archive="$tmp/download"
    fi
    if [ "$(shasum -a 256 "$archive" | cut -d' ' -f1)" != "$sparkle_sha" ]; then
        echo "Invalid Sparkle checksum for $archive" >&2
        exit 1
    fi
    if [ "$archive" = "$tmp/download" ]; then mv "$archive" "$sparkle.tar.xz"; fi
    if [ ! -d "$sparkle" ]; then
        mkdir "$tmp/sdk"
        tar -xJf "$sparkle.tar.xz" -C "$tmp/sdk" ./Sparkle.framework ./bin ./LICENSE
        mv "$tmp/sdk" "$sparkle"
    fi
)
