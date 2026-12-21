# Social Clipper for Mac

Turn a marked section of a DaVinci Resolve interview into a vertical Reel. Review the suggested shots, edit the captions, then send the result back to Resolve on a new timeline.

[Download Social Clipper for Mac](https://github.com/jorgegalician/social-clipper/releases/latest) · [Installation and Resolve setup](#using-the-mac-app)

### Add captions to one continuous shot

Choose **Framing → Single shot**. A 9:16 selfie fills a 9:16 Reel at 100%. For a wider source, drag the crop on the original image or pan the paused preview. Adjust **Zoom** to crop more tightly. **Reset framing** returns to the centered view at 100%. The same framing applies from start to finish. Use **Styles** and **Transcript** as usual. **Multiple shots** brings back your previous speaker choices and cuts. Both setups are saved with the clip.

### Choose the speaker

Open **People** to review suggested participants. Click a name to rename it. Choose **+ Add speaker** and click a face in the original frame. The wide image stays still during playback for identification. Pause or scrub to update it. The vertical preview keeps playing.

Use the time buttons to switch camera views. The app initially matches seats in left-to-right order across views. For example, [Amiga, hablemos](https://www.youtube.com/watch?v=tFtmx5T4V10&t=65s) widens from two to three seats around 1:14. Choose **Reframe** (or click a person’s portrait) to adjust their 9:16 crop on the original frame: drag the box to pan, drag the corners or scroll to zoom, use the sliders, or click a face to recenter. The vertical preview shows that person live while you reframe, and you can also drag directly on the preview. Click another name on the video to swap identities in that view. **Place here** links an existing person to another view. Each person’s framing is kept across all of their shots in the clip (or camera view), saved in drafts and Resolve metadata, and exported with zoom, pan and tilt; **Reset framing** reverts a person back to automatic detection.

**Remove** excludes a person throughout the clip. Review affected shots in **Framing**. A missing person falls back to the first available seat or a center crop when nobody is active. **Restore** brings the person back without undoing other edits. Exclusion leaves the source audio and transcript intact. **Reset to auto** resets cuts and keeps people, custom framing and exclusions.

Choose a name for each shot in **Framing**. For **Split**, choose any ordered top and bottom pair (e.g. `Ana / Luna`, `Luna / Ana`, or `P1 / P3`) and use **⇅** to flip top and bottom. **Full split** lets you set the pair per camera view. With fewer than two active people the preview and Reel use one crop.

![Switching a shot from MrBeast to Joe Rogan and then showing both speakers](docs/demo/speakers.gif)

### Check social overlays

Below the preview, choose Instagram Reels, TikTok, YouTube Shorts or **All three** (the intersection). **Show guides** displays a dashed boundary and shades the margins. Individual platforms also show sample controls. Guides start hidden, never export and can be toggled without moving text.

**Fit captions** balances up to two lines before reducing size and fits them to the selected area. **Upper** stays centered above the right-side icons, while **Middle** and **Lower** clear the right icon column and **Lower** aligns above the bottom margin. The platform and fit setting are saved with the clip and affect both preview and export. New clips start with fitting on for all three platforms. Existing saved edits retain their original layout until you enable fitting.

The margins are calibrated from iPhone 16 Pro captures mapped back to 1080×1920, with a small buffer for two-line captions and the Reels tab header. From top, right, bottom and left they are 10/16/16/5% for Reels, 14/17/18/5% for TikTok and 6/13/15/4% for Shorts, with right-side buttons starting near 49–51% height and a 4.7% side-crop guide on Reels and TikTok. Other phones, expanded descriptions and extra controls can still change the space available.

### Style the captions

Switch styles during playback to see how each one animates the spoken words. For stacked shots, try **Middle** and a smaller size to keep the words between the speakers’ faces.

Under **Energetic**, **Pow** punches each word forward, **Jelly** stretches a candy-colored pill, **Arcade** drops letters in pixel steps and **Confetti** throws a small burst around each beat. Under **Editorial**, **Marker** sweeps a highlighter across the word, **Singalong** fills the letters with color, **Skip** bounces a dot over the text and **Flipboard** flips a tile into place.

![The interview keeps playing as captions switch between Bounce, Sticker, Punch, and Typewriter](docs/demo/styles.gif)

<details>
<summary>Time a brief split screen</summary>

Move the cut five frames earlier, then add a second cut and play the next speaker’s close-up.

![Nudging the start of a split screen and cutting back to a close-up](docs/demo/cuts.gif)

</details>

<details>
<summary>Correct a line in the transcript</summary>

Select a phrase to jump to its start. Edit the punctuation and replay the line to check it in context.

![Adding punctuation to a question and replaying the corrected caption](docs/demo/transcript.gif)

</details>

Demo footage from [The Joe Rogan Experience #2527 with MrBeast](https://www.youtube.com/watch?v=rTKu9wxEFFo&t=1541s). The ten-minute demo source starts at 21:00 in the episode. It pairs alternating close-ups and holds a still frame for the person off camera. For automatic speaker framing, use a continuous wide shot with speakers visible.

## Source and timing

In Resolve, press **I** at the start of the exchange and **O** on its last frame. Here the selection runs from 04:41 to 05:20 in a ten-minute timeline. Social Clipper loads just those 39 seconds.

![Resolve playhead before, inside, and after the highlighted 39-second selection](docs/demo/range.gif)

Use **Source** to open a timeline in Resolve and load it in Social Clipper. The selector shows the duration of marked ranges. **Load active** follows the timeline currently open in Resolve.

Automatic framing runs first and shows all shots on a horizontal timeline with a speech activity strip underneath. Drag any handle between two blocks to stretch one shot and shorten its neighbor without creating gaps. Click the ruler to scrub, click a shot to select it in the Shot Inspector (to choose a speaker or **Split**, nudge its cut, or remove it), or double-click a shot (or press **X**) to split it. Use **Full split** to apply top/bottom split screen to the whole clip, and toggle **Suggest split screen when both speak** in Settings to include or disable automatic split-screen suggestions (saved in `config.json`; takes effect on next load or **Reset to auto**). With a fixed two-seat camera, auto framing favors the visible host if only one seat has a detectable face for at least 1.2 seconds; manual shot edits override the automatic suggestion. Check the preview when hosts turn away or leave the picture.

Video preview loops automatically. Language follows macOS by default and can be switched between System, Spanish, and English in Settings. Preferences are saved in `~/Movies/Social Clipper/config.json`.

## Export

Select **Export**. Choose a filename, folder, format and bitrate. H.264 MP4 with automatic bitrate is the default. H.265 MP4 and ProRes 422 HQ MOV are also available. **Save & export current timeline** renders what Resolve already shows. To include companion edits, check **Save and export after creating the Reel** and use the bottom button. This saves the whole Resolve project. Files go to your Desktop by default (configurable in Export or Settings). Existing files are preserved. No uploads are enabled.

New Reels carry their applied transcript, style and framing settings in Resolve timeline metadata. Unapplied changes are local drafts. Keep the source footage and caption overlay media linked.

## Make a Reel from an episode

1. On the Resolve Edit page, click the episode timeline. Press **I** on the first frame you want and **O** on the last.
2. Open Social Clipper from Applications or Workspace → Scripts. If it is already open, click **Load I/O**. The app reads timeline marks, not the source viewer.
3. In **Framing**, check **Follow the speaker**. Click a shot to select it, then use the Shot Inspector to choose a speaker or **Split**, or nudge/remove the cut. Drag the playhead and choose **+ Cut at playhead (X)** to add a cut. **Reset to auto** regenerates the cuts.
4. Choose a style and review the transcript, or uncheck **Captions**. Click **Create Reel**. Keep the same timeline and marks until the app finishes.
5. Your new vertical timeline opens in Resolve. The first video track and audio are continuous. **SC · Framing** contains editable video cuts. **Social Clipper** contains the caption overlay. Save your project. To make another Reel, reopen the full episode and repeat.

For an existing vertical Reel, clear the timeline marks and click **Load active**. Use **Apply to copy** to try another look. Previous generated tracks are disabled on the copy.

## Scope

Mark up to three minutes inside one continuous normal-speed camera clip with embedded speech. The Reel uses original camera audio and video. Additional audio, effects, grading, transitions and edits from the episode timeline are not copied. Use a project with the same frame rate as its source timeline. Framing estimates who is talking from mouth movement and transcript timing. Use clearly separated seated speakers in a wide shot. Group framing follows sustained lip movement and detects persistent changes in seating. Check suggested identities after camera changes. People crossing, stacked grids and moving cameras may need manual corrections. Check cuts around laughter, overlapping voices, profile views and pauses. Transcription can mishear words. Corrections persist by source range. Changing the word count redistributes timing within a phrase.

Keep the .mov files under ~/Movies/Social Clipper. Resolve links to them. Drafts there include a local video preview and timeline-specific edits. A 24-second Reel used about 110 MB per style. To archive or move the project, include the overlay media.

## Using the Mac app

Open the downloaded DMG and drag **Social Clipper.app** to **Applications** and open it there. This build targets Apple silicon on macOS 15 or later. It contains Python, FFmpeg, FFprobe, their libraries and the face helper. Editors do not need Homebrew, Swift, Python or a network connection to load the runtime. The app is ad-hoc signed and has not been notarized by Apple. If macOS cannot verify the developer, review [Apple’s first-launch instructions](https://support.apple.com/en-us/102445) and proceed only if you trust the download.

Install DaVinci Resolve Studio separately. Enable local scripting under **Preferences → System → General**, install the speech model in Extras Download Manager, and open a project on the Edit page. The app uses Resolve's installed scripting module and transcription service. On launch from `/Applications/Social Clipper.app`, it adds the optional Workspace → Scripts launcher for the current account if missing. Restart Resolve if the menu has not refreshed. Existing launchers are left alone.

## Updates and local releases

Use **Social Clipper → Check for Updates…** to check manually. Sparkle asks on the second launch whether to check automatically. Users choose when to install an available update. Run the app from Applications after ejecting the DMG. An ad-hoc build may require macOS approval on first launch. Sparkle signatures do not provide Apple notarization.

### Publish from your Mac

Run `./publish.sh patch` to publish the next bug-fix release. Use `minor` for new features, `major` for a breaking change, or a specific higher version such as `./publish.sh 1.2.3`. Running the command authorizes publication. No job runs on push.

Start on a clean, already pushed `main` with new commits since the latest release. Review their subjects first. The publisher uses non-merge commit subjects for GitHub and Sparkle notes. It needs the build tools below, Python 3.11+, an authenticated GitHub CLI with release access, network access, and the original signing key. Keep the logged-in desktop visible and pause other media.

**Rehearse without uploading** with `./publish.sh --dry-run patch`. This allows uncommitted changes, reads the live feed and signs real local artifacts. It never writes to GitHub. Each run prints a separate output directory under `build/`.

1. The publisher checks the latest GitHub release against the [signed Sparkle feed](https://github.com/jorgegalician/social-clipper/releases/latest/download/appcast.xml), increments its build number and computes the next version. From 1.0.0 build 2, a patch gives 1.0.1 build 3.
2. It runs `bash verify.sh` and `bash checks/playback.sh --self-test` in sequence. It builds and signs a DMG and feed and prepares the media source archive from the packaged dependency list. Upstream downloads are checksum-checked and cached in `build/source-cache/`. Changes to the pinned Python build or x264 revision require reviewing the corresponding sources and notices in `release_sources.py`.
3. It uploads all three assets to a draft targeting the verified commit. It checks the tag, target and every SHA-256 digest before marking the release latest. It then downloads the public feed and DMG without credentials and compares their hashes to the local files.

If a check fails, inspect the printed error and the [release list](https://github.com/jorgegalician/social-clipper/releases). A failed upload may leave a draft. A failed public download check may mean the release is already live. The command never rolls back a public release or silently replaces a draft. Keep versioned downloads available for existing users.

For manual local packaging only, `bash release.sh 1.0.1 3 notes.txt` writes a DMG and appcast under `build/releases/1.0.1/`. The notes file is optional. This lower-level command does not run the test suites or publish.

The release tools use the `local.amiga.SocialClipper` account in the login Keychain. Keep a secure backup of that signing key outside the checkout. Never put it in the app, logs or release assets. Losing it can prevent existing users from receiving updates. The app requires signed feeds with a matching bundle ID and checks update signatures before extraction.

## Development

Built against the local Resolve Studio 21.1.1 Python SDK on Apple silicon. The build machine needs the macOS Swift toolchain, Homebrew FFmpeg with libx264 and FFprobe under `/opt/homebrew/bin`, and uv with a managed standalone CPython (`uv python install 3.12`). Verification also uses Python 3, FFmpeg and FFprobe on PATH and Node.js. Run `bash verify.sh` before installing. Quit Social Clipper, run `bash build.sh`, then `bash install.sh`. Both scripts default to the app one level above the checkout. Set `BUILD_DIR=build` on both commands to use a local output directory instead.

The build copies the managed interpreter and standard library without site packages, rewrites non-system media library references relative to each binary, checks arm64 dependencies and signs the result. It includes Python's license and available Homebrew license files under `Contents/Resources/runtime`. Before public distribution, review all third-party notices and prepare matching source and build materials for the exact FFmpeg and codec versions shipped. The 1.0.0 release includes a separate media source archive with the FFmpeg and library sources, Homebrew build recipes and license files. Only the DMG is needed to install the app.

When a two-up edit freezes one camera while the other plays, automatic framing looks for the incoming panel to resume within one second of each suggested speaker change. It also aligns nearby automatic cuts, including split entry and exit, with isolated jumps on both sides of the source within about 100 ms. It checks the preview during loading. Existing marked drafts get the correction only when the saved cuts still match the old automatic list. Manual cuts, forced split views and applied Reel timelines keep their timing.

## Playback verification

Run `bash verify.sh` in a logged-in macOS desktop session. The full suite includes a brief audible test. To run the playback, editor and media checks together, use `bash checks/playback.sh`. Use `bash checks/playback.sh --self-test` to also confirm that silent playback, injected clicks, incorrect third-speaker mapping, missing canvas draws, a delayed start, a stalled seek, reversed speaker crops, cuts to a held camera and broken media-key sync fail independently. The injected faults affect only temporary copies.

Only the main playback and audio fault checks start capture. The other phases inspect editor state or pixels. The probe needs macOS Screen & System Audio Recording access for the runner, Swift, Python 3 and `/opt/homebrew/bin/ffmpeg`. ScreenCaptureKit excludes other applications listed when the probe starts. It keeps WebKit processes because the GPU process can supply the preview audio. Capturing the whole mix can bury the test tones under unrelated playback. Capturing only the host can miss them entirely. The probe reads no microphone or screen frames, saves no captured audio and reports only aggregate counts. Pause other media and keep the test window visible. A denied capture, missing dependency or timeout fails the full suite. On a headless machine, `bash verify.sh --core` runs a partial suite.

The test generates six seconds of moving video at 30 fps, with 500 Hz in the first half and 1000 Hz in the second. It runs the preview encoder in `bridge.load`, then loads the checkout's unmodified HTML in a temporary WKWebView. The host supplies synthetic Resolve data. It leaves the installed app, drafts and Resolve untouched.

- Each one-second playback sample needs at least 60 matching 10 ms tone blocks and fewer than 10 wrong ones. Pause allows fewer than five of either tone. A zero count during playback can indicate silent output or failed system capture.
- Start, resume, loop sampling and media-key play must present a frame past the requested position within 500 ms. Ruler release allows another 200 ms for seeking. The probe then measures a full second and requires at least 25 presented frames and 25 canvas draws per second. On a 30 fps fixture, WebKit took about 470 ms to present the first moving picture and then delivered 30 fps. Counting startup in the same second made smooth playback fail the old 22 fps check. A seek can also advance the playback clock before the picture changes. The test also checks the initial position, playhead progress and agreement with media time.
- A separate four-second two-up clip moves one panel at a time. Speech suggests switching at frame 36, but the second panel starts moving at frame 60. The probe requires the cut at 60 and samples the visible canvas for 3.4 seconds starting when a frame at or after 0.2 seconds appears. It requires at least 75 picture changes and rejects any hold of 125 ms or more. Every canvas draw must show the wave. Even one frame of the idle grey panel fails. The self-test moves the cut back to frame 36 to reproduce a long hold and separately to frame 59 to reproduce a one-frame flash.
- For a failure, inspect the phase, time, fps, draws per second and both tone counts. Repeat the focused probe in isolation, then rerun the full suite after fixing the cause. The probe does not test the physical speakers, the installed bundle or every device transition.

### Verification coverage

The editor probe compiles the checkout's Swift host with `VERIFICATION`. Drafts and configuration use a temporary root. The host replaces the external Resolve bridge with fixture responses and injects test actions into the page. A second process reopens the draft. The production build has no test command or test directory override.

| Area | Default checks in `bash verify.sh` | Limits or additional checks |
|---|---|---|
| Distribution | Version selection, feed identity, checkout and draft guards, incomplete verification rejection, updater linking and bundle signing | `./publish.sh --dry-run patch` tests local signing and packaging. Publication checks live downloads. Gatekeeper and an installed upgrade need separate tests |
| Bundled runtime | Build and verify a temporary app, check Python search paths, encode the preview and run FFprobe with system-only PATH, use bundled FFmpeg for the caption overlay | Requires the build tools above. Clean-machine installation, first-launch menu setup and live Resolve integration need separate checks |
| Preview audio | Decoded AAC levels at both ends of a 500 Hz tone cut at peak amplitude, with zero, short and long seeks. Checks attenuation through 15 ms, full level after the 35 ms cubic fade-in and the 5 ms fade-out | Preview only. Resolve uses the source audio |
| Playback | Captured tones with unrelated applications filtered out, startup delay, clicks (sample steps above 0.015), mid-tone dropouts and distortion (at most one block above 25% residual), pause between ticks, resume, ruler drag, loop, external/media-key play and pause sync, frame callbacks, canvas draws, clocks, longest visible hold and single-frame flashes during a live speaker change, caption timing against the displayed frame, exact paused frame pixels and sub-10 ms seeks across cuts | Physical speakers and device changes need a separate check |
| Speaker selection | Simulated mouth movement through the production detector, including overlapping speech, plus face helper smoke test | Checks automatic timing against a frozen panel, split entry and exit around source edits, and preservation of custom cuts. Detection accuracy on real interviews needs representative footage |
| Group framing | Synthetic two-to-three-to-four seat changes, transient faces, canvas pixels immediately before and after the two-to-three camera change and on the guest, edited guest position and cut data after reopening in a new process, and manually added third and fourth crops | Check speaker choices on real footage. Live group exports are unverified. |
| People | Leftmost tab, click to add, per-view identity swaps, per-person visual reframing (crop overlay, live preview, horizontal/vertical/zoom controls, reset and clip-wide application), rename, exclude, restore, reset, choose and swap split pairs with `Name / Name` or `P1 / P2` labels, new-process persistence | Automatic suggestions use seating order and lip motion. Review identity changes by hand. |
| Shots | Pixels for left, right, split, full split, follow toggle, zoomed single-shot crops and frame before/after a cut. At minimum and default zoom, neither panel may show the opposite speaker’s color. White marker widths measure split and single-shot zoom. Resolve crop bounds and zoomed pan/tilt clamping are checked in unit tests. | Live check samples rendered shot colors; live Resolve zoomed single-shot export is unverified unless `--resolve` is run |
| Single shot | Drag and zoom on the source, preview pixels across a split, one outgoing crop, reset, restoring multiple shots and draft data | Synthetic landscape playback. Vertical phone footage and live Resolve output need a separate check. |
| Timeline | X, Space, cut buttons, delete, reset, boundary drag, fit, 2× and 4× | DOM events bypass native pointer capture and OS keyboard dispatch |
| Captions | All 32 styles, distinct pixels, entry motion including all eight new styles past 150 ms, word transitions, active color, size, position, visibility, blank gaps and continuous gallery thumbnail animations when visible | Pixel assertions cover selected times and properties, not exact typography |
| Safe zones | Calibrated platform guides and stepped safe-area polygon, wide caption pixels across 32 styles, guide toggle, legacy defaults, draft restore and transparent export gaps with guides visible | Synthetic footage. Calibrated from iPhone 16 Pro captures; other devices and expanded descriptions vary |
| Editing and persistence | Transcript input, shortcut suppression, autosave and restart with restored transcript, shots, zoom and styling | Local draft only. Live check reads back Resolve metadata |
| Reel creation | Busy state, visible progress without resizing the fill, cancel, retry, Swift PNG transport, 180-frame ProRes 4444 overlay, alpha and highlights, outgoing cut list | Default Resolve timeline operations use fixtures and Python doubles |
| Export | Real 180×320 FFmpeg composites in H.264, HEVC and ProRes HQ, decoded caption pixels and tone frequencies, publication tests | Live Quick Export is separate |
| Resolve | Unit tests for marks, project identity, timeline creation and rollback | Live check imports media, loads marks, creates a reel and checks tracks and all three exported files |

Keep this table current when adding features. For a new regression, add a failing example that observes the output affected by the bug, then demonstrate that the corrected build passes.

### Live Resolve integration (opt-in)

Only run `bash checks/playback.sh --resolve` with authorization to create and export test timelines. Use an **empty local disk project named Social Clipper Verification** in Resolve Studio with scripting enabled and all three Quick Export presets available. Leave that project active throughout the run. The command checks the project before running the probe and again before importing anything. It never switches projects. A failed preflight means live coverage is unverified.

This command sets the empty project to 30 fps, imports a six-second fixture, creates a source timeline and a vertical reel, saves the scratch project and runs Quick Export. It checks cuts, split and caption tracks, metadata, rendered speaker colors, caption visibility, audio tones and file properties. The test supplies a transcript for the tones. Speech recognition requires a separate spoken clip. Media and exports remain in a unique folder under `~/Movies` so Resolve can reopen them. Use a fresh empty scratch project for each run. The default suite never calls this workflow.
