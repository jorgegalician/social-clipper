# Development

## Layout

- `src/web`: the scripts share one global scope and run in the order listed in `studio.html`. `scripts/bundle_page.py` inlines them and the styles into one file, because the page's security policy blocks external files.
- `src/bridge`: copied flat into the app's `Resources`, next to the bundled Python runtime.
- `tests/e2e`: drives the real page and host. See [verification](verification.md).

## Build

Built against the local Resolve Studio 21.1.1 Python SDK on Apple silicon. The build machine needs the macOS Swift toolchain, Homebrew FFmpeg with libx264 and FFprobe under `/opt/homebrew/bin`, and uv with a managed standalone CPython (`uv python install 3.12`). Verification also uses Python 3, FFmpeg and FFprobe on PATH and Node.js. Run `bash scripts/verify.sh` before installing. Quit Social Clipper, run `bash scripts/build.sh`, then `bash scripts/install.sh`. The app is built in `build/`. Without the [release certificate](releasing.md#code-signing-certificate) the build is signed ad-hoc, which is enough for local use.

Before public distribution, review all third-party notices and prepare matching source and build materials for the exact FFmpeg and codec versions shipped. The 1.0.0 release includes a separate media source archive with the FFmpeg and library sources, Homebrew build recipes and license files.
