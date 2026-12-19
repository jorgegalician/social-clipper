# Verification before handing off Video Clip Studio changes

- Run `bash verify.sh` from the checkout after the last code change and before pushing or installing. Require exit 0 and the final captured-audio success message. Fix failures and rerun. Keep the playback window visible and avoid concurrent media tests.
- For changes to playback, preview encoding, the web view or the verifier, also run `bash checks/playback.sh --self-test`. It must reject both the silent and the frozen temporary copies for the expected reasons. Add a regression case for any newly discovered failure. Preserve the thresholds unless measurements justify changing them.
- Report which checks ran, failures, and any unverified behavior. A moving playhead, a populated audio track or a JavaScript mock alone cannot confirm audible playback. If macOS capture or a graphical session is unavailable, run `bash verify.sh --core` for partial evidence and explicitly report the missing playback verification. Never turn a blocked check into a pass.
- The probe tests the checkout with a synthetic clip and a test host. For reports specific to the installed app, Resolve, a particular clip or an output device, also reproduce in the affected environment and verify the actual output after the fix. Preserve system volume, mute and routing. Do not overwrite projects or export timelines for the synthetic test.

See README.md under Playback verification for prerequisites, measurements and troubleshooting.

- Maintain the coverage matrix in README.md. The self-test must also reject the reversed speaker crop. Report local composites and live Resolve exports separately. Only use the opt-in live workflow with explicit authorization and its dedicated empty project.
