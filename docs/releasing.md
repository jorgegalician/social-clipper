# Releasing

Run `scripts/publish.sh patch` to publish the next bug-fix release. Use `minor` for new features, `major` for a breaking change, or a specific higher version such as `scripts/publish.sh 1.2.3`. Running the command authorizes publication. No job runs on push.

The publisher uses non-merge commit subjects for GitHub and Sparkle notes. If they would mean little to people using the app, write the notes in a text file and add `--notes FILE`. It needs the [build tools](development.md#build), Python 3.11+, an authenticated GitHub CLI with release access, network access, and the original signing key.

**Rehearse without uploading** with `scripts/publish.sh --dry-run patch`.

If a check fails, inspect the printed error and the [release list](https://github.com/jorgegalician/social-clipper/releases). A failed upload may leave a draft. The command never rolls back a public release or silently replaces a draft. Keep versioned downloads available for existing users.

For manual local packaging only, `bash scripts/release.sh 1.0.1 3 notes.txt` writes a DMG and appcast under `build/releases/1.0.1/`.

Keep a secure backup of the signing key outside the checkout. Never put it in the app, logs or release assets. Losing it can prevent existing users from receiving updates.
