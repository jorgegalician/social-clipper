# Development

## Layout

- `src/web`: the scripts share one global scope and run in the order listed in `studio.html`. `scripts/bundle_page.py` inlines them and the styles into one file, because the page's security policy blocks external files.
- `src/bridge`: copied flat into the app's `Resources`, next to the bundled Python runtime.
- `tests/e2e`: drives the real page and host. See [verification](verification.md).

## Build

Built against the local Resolve Studio 21.1.1 Python SDK on Apple silicon. The build machine needs the macOS Swift toolchain, Homebrew FFmpeg with libx264 and FFprobe under `/opt/homebrew/bin`, and uv with a managed standalone CPython (`uv python install 3.12`). Verification also uses Python 3, FFmpeg and FFprobe on PATH and Node.js. Run `bash scripts/verify.sh` before installing. Quit Social Clipper, run `bash scripts/build.sh`, then `bash scripts/install.sh`. The app is built in `build/`. Set `BUILD_DIR` on both commands to use another directory. A local build takes its version from the latest release tag it contains. Its build number adds the commits since then, such as 3.4, so it sorts between two releases. Run `bash scripts/build.sh --print-version` to see it.

The build copies the managed interpreter and standard library without site packages, rewrites non-system media library references relative to each binary, checks arm64 dependencies and signs the result. It includes Python's license and available Homebrew license files under `Contents/Resources/runtime`. Before public distribution, review all third-party notices and prepare matching source and build materials for the exact FFmpeg and codec versions shipped. The 1.0.0 release includes a separate media source archive with the FFmpeg and library sources, Homebrew build recipes and license files. Only the DMG is needed to install the app.

When a two-up edit freezes one camera while the other plays, automatic framing looks for the incoming panel to resume within one second of each suggested speaker change. It also aligns nearby automatic cuts, including split entry and exit, with isolated jumps on both sides of the source within about 100 ms. It checks the preview during loading. Existing marked drafts get the correction only when the saved cuts still match the old automatic list. Manual cuts, forced split views and applied Reel timelines keep their timing.
