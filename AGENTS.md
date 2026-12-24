# Working on Social Clipper

- "Push to master" means push to `main`, the default branch.
- Run `bash scripts/verify.sh` after the last code change and before pushing or installing. Keep its window visible and other media paused: it captures real audio, and a moving playhead or a passing JavaScript mock doesn't show that sound came out.
- After changing playback, preview encoding, the web view or the verifier, also run `bash tests/e2e/run.sh --self-test`. It confirms the probe still catches broken copies.
- If capture is unavailable, run `bash scripts/verify.sh --core` and say playback was not verified. Report which checks ran and any that failed or were blocked.
- When you fix a bug the checks missed, add a case that fails without the fix. Change a threshold only with a measurement, because loosening one can hide a regression.
- Keep the table of untested areas in `docs/verification.md` current when adding features. That file also covers prerequisites and how to read a failure.
- `bash tests/e2e/run.sh --resolve` creates and exports timelines in the open Resolve project, so run it only when asked and in its dedicated empty project. Otherwise leave Resolve projects and the Mac's volume, mute and output device alone.
- Mention live Resolve, installed-app or physical speaker checks only when the task concerns them. Repeating them as caveats on routine work is noise.
- Publish only when asked, following `.claude/skills/release/SKILL.md`. Releases reach users through Sparkle and are not rolled back.
