# Releasing

Run `scripts/publish.sh patch` to publish the next bug-fix release. Use `minor` for new features, `major` for a breaking change, or a specific higher version such as `scripts/publish.sh 1.2.3`. Running the command authorizes publication. No job runs on push.

Start on a clean, already pushed `main` with new commits since the latest release. Review their subjects first. The publisher uses non-merge commit subjects for GitHub and Sparkle notes. It needs the [build tools](development.md#build), Python 3.11+, an authenticated GitHub CLI with release access, network access, and the original signing key. Keep the logged-in desktop visible and pause other media.

**Rehearse without uploading** with `scripts/publish.sh --dry-run patch`. This allows uncommitted changes, reads the live feed and signs real local artifacts. It never writes to GitHub. Each run prints a separate output directory under `build/`.

1. The publisher checks the latest GitHub release against the [signed Sparkle feed](https://github.com/jorgegalician/social-clipper/releases/latest/download/appcast.xml), increments its build number and computes the next version. From 1.0.0 build 2, a patch gives 1.0.1 build 3.
2. It runs `bash scripts/verify.sh` and `bash tests/e2e/run.sh --self-test` in sequence. It builds and signs a DMG and feed and prepares the media source archive from the packaged dependency list. Upstream downloads are checksum-checked and cached in `build/source-cache/`. Changes to the pinned Python build or x264 revision require reviewing the corresponding sources and notices in `scripts/release_sources.py`.
3. It uploads all three assets to a draft targeting the verified commit. It checks the tag, target and every SHA-256 digest before marking the release latest. It then downloads the public feed and DMG without credentials and compares their hashes to the local files.

If a check fails, inspect the printed error and the [release list](https://github.com/jorgegalician/social-clipper/releases). A failed upload may leave a draft. A failed public download check may mean the release is already live. The command never rolls back a public release or silently replaces a draft. Keep versioned downloads available for existing users.

For manual local packaging only, `bash scripts/release.sh 1.0.1 3 notes.txt` writes a DMG and appcast under `build/releases/1.0.1/`. The notes file is optional. This lower-level command does not run the test suites or publish.

The release tools use the `local.amiga.SocialClipper` account in the login Keychain. Keep a secure backup of that signing key outside the checkout. Never put it in the app, logs or release assets. Losing it can prevent existing users from receiving updates. The app requires signed feeds with a matching bundle ID and checks update signatures before extraction.
