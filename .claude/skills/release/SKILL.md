---
name: release
description: Publish a new version of Social Clipper, or rehearse one. Use only when the user asks to publish, release or ship a version, or to do a release dry run.
---

# Release Social Clipper

The result is a public GitHub release that installed apps offer as a Sparkle update. `scripts/publish.sh` runs both verification suites and checks the branch, remote, draft and public downloads itself. `docs/releasing.md` covers its requirements.

- **Version:** use `scripts/publish.sh patch` unless the user asks for `minor`, `major` or an exact X.Y.Z. If they only want a rehearsal, use `scripts/publish.sh --dry-run patch`.
- **Before starting:** read the commit subjects since the latest release and tell the user about any that would read badly, because they become the public notes. To replace them, pass a text file with `--notes FILE` once the user agrees on the wording. The publisher needs a clean `main` that is already pushed. If unrelated work is in the way, leave it alone and ask.
- **While it runs:** keep the playback window visible and other media paused.
- **If a check fails:** fix the cause instead of working around the check. Keep the existing update key, because installed apps reject updates signed with another one. Keep the certificate too, because macOS asks users for permissions again when it changes.
- **Before retrying a failure:** look at the GitHub releases for a draft or a version that already went live. Ask before deleting a draft or tag or replacing an asset, since users may already have the download.
- **Afterwards:** report the version, build number, release and download links, which checks ran, and any that failed or were blocked.
