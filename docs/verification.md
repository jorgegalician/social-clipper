# Verification

Run `bash scripts/verify.sh` in a logged-in macOS desktop session. The full suite includes a brief audible test. To run the playback, editor and media checks together, use `bash tests/e2e/run.sh`. Add `--self-test` to also confirm that deliberately broken copies fail.

When a fix gets a new check, add its broken copy to `tests/e2e/mutations.py`.

The probe needs macOS Screen & System Audio Recording access for the runner, Swift, Python 3 and `/opt/homebrew/bin/ffmpeg`. It reads no microphone or screen frames, saves no captured audio and reports counts and timings. It leaves the installed app, drafts and Resolve untouched.

## Reading a failure

- Inspect the phase, time, fps, draws per second and both tone counts. Repeat the focused probe in isolation, then rerun the full suite after fixing the cause.
- `OUTSIDE INTERFERENCE` means the window was hidden, the sound output changed or macOS sent a media command during the test. Leave the Mac alone and rerun. The check still counts as failed.
- A zero tone count during playback can indicate silent output or failed system capture.

## Measurements behind the thresholds

- After a ruler click, the video element's own sound took 288–320 ms to arrive. Capture happens before the output device, so the 100 ms tone limit has no allowance for it.
- On a 30 fps fixture, WebKit took about 470 ms to present the first moving picture and then delivered 30 fps. Counting startup in the same second made smooth playback fail the old 22 fps check.

## What the default checks leave out

The probe does not test the physical speakers, the installed bundle or every device transition.

| Area | Not covered |
|---|---|
| Undo and redo | Physical Mac keyboard shortcuts and native menu routing |
| Distribution | Gatekeeper, an installed upgrade and whether macOS keeps permissions after one. `scripts/publish.sh --dry-run patch` tests local signing and packaging, and searches the DMG for private email addresses. Publication checks live downloads |
| Bundled runtime | Clean-machine installation, first-launch menu setup and live Resolve integration |
| Cancel, progress and quitting | Cancelling Resolve transcription and Quick Export uses doubles. The quit confirmation needs a manual check |
| Storage | Estimates come from sample captions and typical bitrates |
| Reel media | Uses Resolve doubles and a stand-in for the Trash |
| Speaker selection | Detection accuracy on real interviews. Suggestions use seating order and lip motion, so review identity changes by hand |
| Group framing | Speaker choices on real footage and live group exports |
| Shots | Live Resolve export of a zoomed single shot, unless `--resolve` is run |
| Single shot | Vertical phone footage and live Resolve output. Playback uses synthetic landscape footage |
| Timeline | Trackpad pinch. DOM events bypass native pointer capture and OS keyboard dispatch |
| Captions | Exact typography. Pixel assertions cover selected times and properties |
| Safe zones | Devices other than iPhone 16 Pro and expanded descriptions |
| Editing and persistence | Resolve metadata, which only the live check reads back |
| Reel creation | Resolve timeline operations use fixtures and Python doubles |
| Export | Live Resolve Quick Export, unless `--resolve` is run. HDR tone mapping is checked on flat gray only. The slower ProRes 422 HQ encoder for Macs without Apple’s hardware one is not exercised on Macs that have it |
| Existing vertical Reels | Uses Resolve doubles. Preview accuracy against a live Resolve Reel is unverified |
| Sections with several clips | Uses Resolve doubles and FFmpeg files. The live check covers a single clip only |

## Live Resolve integration (opt-in)

Only run `bash tests/e2e/run.sh --resolve` with authorization to create and export test timelines. Use an **empty local disk project named Social Clipper Verification** in Resolve Studio with scripting enabled and all three Quick Export presets available. Leave that project active throughout the run. A failed preflight means live coverage is unverified. Speech recognition requires a separate spoken clip.
