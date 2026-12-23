#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/sparkle.sh
export RELEASES_URL="$releases" SPARKLE_ACCOUNT="$sparkle_account" SPARKLE_BIN="$sparkle/bin"
if [ "$#" -gt 0 ] && [ "$1" != --help ] && [ "$1" != -h ]; then
    prepare_sparkle
fi
exec python3 -u scripts/publish.py "$@"
