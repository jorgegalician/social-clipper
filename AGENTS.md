# Default branch

When the user says “push to master” in this repository, treat it as “push to main” unless they explicitly intend to create or use a separate branch named `master`.

# Verification before handing off Social Clipper changes

- Run `bash scripts/verify.sh` from the checkout after the last code change and before pushing or installing. Require exit 0 and the final captured-audio success message. Fix failures and rerun. Keep the playback window visible and avoid concurrent media tests.
- For changes to playback, preview encoding, the web view or the verifier, also run `bash tests/e2e/run.sh --self-test`. Add a regression case for any newly discovered failure. Preserve the thresholds unless measurements justify changing them.
- Report which checks ran, failures, and any unverified behavior. A moving playhead, a populated audio track or a JavaScript mock alone cannot confirm audible playback. If macOS capture or a graphical session is unavailable, run `bash scripts/verify.sh --core` for partial evidence and explicitly report the missing playback verification. Never turn a blocked check into a pass.
- For reports specific to the installed app, Resolve, a particular clip or an output device, also reproduce in the affected environment and verify the actual output after the fix. Preserve system volume, mute and routing. Do not overwrite projects or export timelines for the synthetic test.

See docs/verification.md for prerequisites, measurements and troubleshooting.

- Keep the table of untested areas in docs/verification.md current when adding features. Report local composites and live Resolve exports separately. Only use the opt-in live workflow with explicit authorization and its dedicated empty project.

# Publishing Social Clipper

- Only publish when the user explicitly requests a release. Use `scripts/publish.sh patch` for "publish a new release" unless they specify `minor`, `major` or an explicit X.Y.Z. For testing only, use `scripts/publish.sh --dry-run patch`.
- Review the commits since the latest release. Publish from a clean main matching origin/main with the intended changes already pushed. Preserve unrelated work.
- Do not bypass the publisher's checks or substitute a new signing key.
- On failure, check GitHub for a draft or an already published release before retrying. Do not overwrite assets or delete tags automatically. Report the version, build, release and download links, checks and any unverified behavior.
