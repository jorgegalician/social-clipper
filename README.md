# Social Clipper for Mac

Turn a marked section of a DaVinci Resolve interview into a vertical Reel. Review the suggested shots, edit the captions, then send the result back to Resolve on a new timeline.

[Download Social Clipper for Mac](https://github.com/jorgegalician/social-clipper/releases/latest) · [Installation and Resolve setup](#using-the-mac-app)

### Undo and redo

Use the arrows beside the app name or press **⌘Z** and **⇧⌘Z** to undo and redo clip edits. In a text field the shortcuts edit the text. The arrows always apply to the clip. Social Clipper remembers up to 100 changes until you reload or switch clips. Making a new edit clears redo. Undo updates the draft and leaves previous exports untouched.

### Add captions to one continuous shot

Choose **Edit → Single shot**. A 9:16 selfie fills a 9:16 Reel at 100%. For a wider source, drag the crop on the original image or pan the paused preview. Adjust **Zoom** to crop more tightly. **Reset framing** returns to the centered view at 100%. The same framing applies from start to finish. Use **Styles** and **Transcript** as usual. **Multiple shots** brings back your previous speaker choices and cuts. Both setups are saved with the clip.

### Choose the speaker

Open **Framing** to review suggested participants. Click a name to rename it. Choose **+ Add speaker** and click a face in the original frame. The wide image stays still during playback for identification. Pause or scrub to update it. The vertical preview keeps playing.

Use the time buttons to switch camera views. The app initially matches seats in left-to-right order across views. For example, [Amiga, hablemos](https://www.youtube.com/watch?v=tFtmx5T4V10&t=65s) widens from two to three seats around 1:14. Choose **Reframe** (or click a person’s portrait) to adjust their 9:16 crop on the original frame: drag the box to pan, drag the corners or scroll to zoom, use the sliders, or click a face to recenter. The vertical preview shows that person live while you reframe, and you can also drag directly on the preview. If the app splits one continuous shot into two views, open the later one and click **Merge with previous**. The earlier framing is kept and each shot stays on the same person. A dashed line on the timeline marks a view change inside a shot. Click another name on the video to swap identities in that view. **Place here** links an existing person to another view. Each person’s framing is kept across all of their shots in the clip (or camera view), saved in drafts and Resolve metadata, and exported with zoom, pan and tilt; **Reset framing** reverts a person back to automatic detection.

**Remove** excludes a person throughout the clip. Review affected shots in **Edit**. A missing person falls back to the first available seat or a center crop when nobody is active. **Restore** brings the person back without undoing other edits. Exclusion leaves the source audio and transcript intact. **Reset to auto** resets cuts and keeps people, custom framing and exclusions.

Choose a name for each shot in **Edit**. Choose either ordering of a pair directly, or use **⇅** in **Split** to swap top and bottom. Click **Edit framing** to open the selected crop in **Framing**. You can also preview any individual or split arrangement there without changing the edit. For split shots, select **Top** or **Bottom** (or click the dashed outline on the wide video) and drag the crop box or its corners on the original video—or drag directly on the paused vertical preview—to adjust each split panel’s framing without changing each person’s individual 9:16 framing. **Full split** lets you set the pair and split framing per camera view. With fewer than two active people the preview and Reel use one crop.

![Switching a shot from MrBeast to Joe Rogan and then showing both speakers](docs/demo/speakers.gif)

### Check social overlays

Below the preview, toggle **Safe area** to shade margins and show the dashed safe-area boundary, or **Interface** to preview sample platform controls. When either toggle is enabled, choose **Instagram Reels** (default), **TikTok**, or **YouTube Shorts** from the platform selector. Both overlays stay hidden by default, never export, and never move captions.

Captions stay horizontally centered in both preview and export at **Upper**, **Middle**, or **Lower**, balancing up to two lines before reducing size instead of shifting to fit a platform safe area. The selected preview platform is saved with the clip.

The margins are calibrated from iPhone 16 Pro captures mapped back to 1080×1920, with a small buffer for two-line captions and the Reels tab header. From top, right, bottom and left they are 10/16/16/5% for Reels, 14/17/18/5% for TikTok and 6/13/15/4% for Shorts, with right-side buttons starting near 49–51% height and a 4.7% side-crop guide on Reels and TikTok. Other phones, expanded descriptions and extra controls can still change the space available.

### Style the captions

Switch styles during playback to see how each one animates the spoken words. Filter the gallery by **Energetic**, **Editorial**, **Single word**, **Highlight**, **Boxed**, or **Reveal**. For stacked shots, try **Middle** and a smaller size to keep the words between the speakers’ faces.

In **Styles**, drag the caption in the preview to move it for the whole clip. Drag an edge or corner to resize the box. Hold Option to bypass center snapping. Arrow keys move the selected box one output pixel, or ten with Shift. Double-click to reset the box to **Lower**. The chosen **Size** is a maximum. Longer phrases wrap to two lines and shrink as needed. Short phrases return to the selected size.

**Edit style…** changes the font, letter case, alignment and accent. **Save as default** remembers those choices for this style on this Mac. **Restore style defaults** removes that preference and restores the original appearance on the current clip. Neither button changes size or placement. Existing drafts retain their saved look.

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

Automatic framing runs first and shows all shots on a horizontal timeline with a speech activity strip underneath. Drag any handle between two blocks to stretch one shot and shorten its neighbor without creating gaps. Click the ruler to seek immediately or drag it to scrub, click a shot to select it in the Shot Inspector (to choose a speaker, a split arrangement, or nudge its cut), or double-click a shot (or press **X**) to split it. Timeline toolbar icons map to shortcuts: `Space` (play/pause), `S` (full split), `X` (cut), `Backspace` (remove shot), `R` (reset to auto), and `−` / `+` (zoom, alongside trackpad pinch). With **Tab**, move to a shot and press **Enter** or **Space** to select it, or move to a cut and press the arrow keys to shift it one frame (five with **Shift**). Toggle **Suggest split screen when both speak** in Settings to include or disable automatic split-screen suggestions (saved in `config.json`; takes effect on next load or **Reset to auto**). With a fixed two-seat camera, auto framing favors the visible host if only one seat has a detectable face for at least 1.2 seconds; manual shot edits override the automatic suggestion. Check the preview when hosts turn away or leave the picture.

Video preview loops automatically. Language follows macOS by default and can be switched between System, Spanish, and English in Settings. Preferences are saved in `~/Movies/Social Clipper/config.json`.

## Save or export

Click **Save or export…** in the footer to open the output dialog while keeping your active editing tab in view. Both **Save to new timeline** and **Export video** are checked by default, and your choices are remembered in `config.json`:

- **Export video only** renders your current Social Clipper cuts and captions locally from the original camera media, or from the rendered section when it has several clips, without creating or changing any Resolve timeline (Resolve timeline effects are not included). Video is converted to Rec.709, including HLG and PQ sources.
- **Save to new timeline only** creates a new vertical timeline in Resolve with your cuts and caption overlay, leaving the original timeline untouched.
- **Both** creates the new vertical timeline in Resolve, saves the open Resolve project, and renders the file through Resolve Quick Export.

Choose a name for the output timeline and/or video file; by default it uses `SC YYYY-MM-DD HH-MM-SS`, and duplicate timeline or file names get a numeric suffix instead of failing or overwriting. When exporting video, choose a folder, format and bitrate. H.264 MP4 with automatic bitrate is the default; H.265 MP4 and ProRes 422 HQ MOV are also available. Files go to your Desktop by default (configurable in the dialog or Settings). Existing files are preserved. No uploads are enabled.

Before rendering, the app estimates the space needed for captions and video and stops if the working or export disk is too full. **Cancel** works while a clip loads, transcribes, renders or exports. A cancelled timeline is removed. If you cancel a video export after its timeline was created, the timeline stays. If Resolve does not answer within ten seconds, the job is stopped by force and you are asked to check the project for leftovers. Closing the window during a job asks first, and pending edits are saved before the app quits.

New Reels carry their applied transcript, style and framing settings in Resolve timeline metadata. Unapplied changes are local drafts. Keep the source footage and caption overlay media linked.

## Make a Reel from an episode

1. On the Resolve Edit page, click the episode timeline. Press **I** on the first frame you want and **O** on the last.
2. Open Social Clipper from Applications or Workspace → Scripts. If it is already open, click **Load I/O**. The app reads timeline marks, not the source viewer.
3. In **Edit**, click a shot to select it, then use the Shot Inspector to choose a speaker, a split arrangement, or nudge the cut. Drag the playhead and press **X** (or click the cut icon) to add a cut. Press **R** (or click reset) to regenerate automatic cuts.
4. Choose a style and review the transcript, or uncheck **Captions**. Click **Save or export…**, choose whether to save a new timeline, export video, or both, and confirm. Keep the same timeline and marks until the app finishes.
5. Your new vertical timeline opens in Resolve. The first video track and audio are continuous. **SC · Framing** contains editable video cuts. **Social Clipper** contains the caption overlay. Save your project. To make another Reel, reopen the full episode and repeat.

For an existing vertical Reel, clear the timeline marks and click **Load active**. A Reel without Social Clipper edits keeps its framing from Resolve, shown as **Original framing** in **Edit**. Choose **Use automatic cuts**, **Single shot** or a framing to replace it. Choose **Save to new timeline** to put the changes on a copy. Previous generated caption tracks are disabled there. Generated framing tracks are disabled only when you choose new framing. The preview is approximate for rotated, cropped, letterboxed or otherwise complex framing, and exporting that video requires **Save to new timeline**.

### Sections with several clips

The section between I and O can contain cuts, several cameras, B-roll, titles, speed changes, transitions and compound clips. Resolve first renders it to one ProRes 422 HQ file with Quick Export, and the Reel is made from that file. It includes every enabled video and audio track, so disable title or logo tracks first if the vertical crop would cut them off.

- The cuts are part of the picture. You can change framing and captions, but not trim the original clips in the Reel. If you edit the episode afterwards, click **Load I/O** again.
- Cancelling a load discards the new render. Resolve may finish rendering first. If it is still busy after seven seconds, wait for Quick Export to finish before loading again. The next multi-clip load removes leftover temporary files.
- Loading an unchanged section finds the same draft, even though Resolve renders it again.
- Framing uses the edit points to find who is visible in each camera angle. A close-up of one person follows that person.
- The file takes about 1.4 GB per minute at 1080p and 30 fps, and four times that in 4K. Once a Reel uses it, it stays in `~/Movies/Social Clipper` as `Range-….mov`. Keep it with the project. Only the latest unused one is kept, in `Ranges`, and **Settings → Preview files** can clear it. After you delete a Reel, see [Reel media](#reel-media).
- Resolve moves to the Edit page if you were on Fusion, Color, Fairlight or Deliver. It may switch pages briefly to restore sound, because Resolve 21.1 renders the open timeline silently after a transcription.

## Scope

Mark a section with speech. When one normal-speed camera clip covers all of it, the Reel uses the original camera audio and video directly. Additional audio, effects and grading from the episode timeline are not copied in that case. Use a project with the same frame rate as its source timeline. Framing estimates who is talking from mouth movement and transcript timing. Use clearly separated seated speakers in a wide shot. Group framing follows sustained lip movement and detects persistent changes in seating. Check suggested identities after camera changes. People crossing, stacked grids and moving cameras may need manual corrections. Check cuts around laughter, overlapping voices, profile views and pauses. Transcription can mishear words. Corrections persist by source range. Changing the word count redistributes timing within a phrase. **Transcribe again** in **Transcript** runs speech recognition again and replaces every line. Undo restores your corrections.

Keep the .mov files under ~/Movies/Social Clipper. Resolve links to them. Drafts there include a local video preview and timeline-specific edits. A 24-second Reel used about 110 MB per style. **Settings → Preview files** shows the space used by previews of other clips and clears them. They are rebuilt when you load the clip again. Transcripts, edits and caption movies are kept. Video-only exports use a temporary caption overlay (a strip for presets, a full frame for custom placement) that is deleted afterwards. To archive or move the project, include the overlay media.

### Reel media

Caption movies and rendered sections stay after you delete a Reel, because another project may link to them. **Settings → Reel media** shows their total size in three groups:

- **In use:** a Resolve project uses the file. Each file shows the timelines, the project and the date of the last check.
- **No longer used:** the file was used before, and every project that used it has been checked again without finding it. **Move to Trash…** asks first, then checks the open project once more.
- **Unknown:** no project is recorded. Files from older versions start here. Open each project that may use them in Resolve, then reopen Settings.

The app checks the project open in Resolve when you load a clip, save a Reel or open Settings. It only reads from Resolve and never switches projects. Records are kept in `~/Movies/Social Clipper/media.json`. If that file is lost, everything becomes Unknown and nothing is deleted. The app never empties the Trash.

It cannot see copies or backups of a project, or know that you closed a project without saving. If you delete a whole project, its files stay In use, because it cannot be checked again. Use **Show in Finder** to remove them yourself.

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

Built against the local Resolve Studio 21.1.1 Python SDK on Apple silicon. The build machine needs the macOS Swift toolchain, Homebrew FFmpeg with libx264 and FFprobe under `/opt/homebrew/bin`, and uv with a managed standalone CPython (`uv python install 3.12`). Verification also uses Python 3, FFmpeg and FFprobe on PATH and Node.js. Run `bash verify.sh` before installing. Quit Social Clipper, run `bash build.sh`, then `bash install.sh`. Both scripts default to the app one level above the checkout. Set `BUILD_DIR=build` on both commands to use a local output directory instead. A local build takes its version from the latest release tag it contains. Its build number adds the commits since then, such as 3.4, so it sorts between two releases. Run `bash build.sh --print-version` to see it.

The build copies the managed interpreter and standard library without site packages, rewrites non-system media library references relative to each binary, checks arm64 dependencies and signs the result. It includes Python's license and available Homebrew license files under `Contents/Resources/runtime`. Before public distribution, review all third-party notices and prepare matching source and build materials for the exact FFmpeg and codec versions shipped. The 1.0.0 release includes a separate media source archive with the FFmpeg and library sources, Homebrew build recipes and license files. Only the DMG is needed to install the app.

When a two-up edit freezes one camera while the other plays, automatic framing looks for the incoming panel to resume within one second of each suggested speaker change. It also aligns nearby automatic cuts, including split entry and exit, with isolated jumps on both sides of the source within about 100 ms. It checks the preview during loading. Existing marked drafts get the correction only when the saved cuts still match the old automatic list. Manual cuts, forced split views and applied Reel timelines keep their timing.

## Playback verification

Run `bash verify.sh` in a logged-in macOS desktop session. The full suite includes a brief audible test. To run the playback, editor and media checks together, use `bash checks/playback.sh`. Use `bash checks/playback.sh --self-test` to also confirm that silent playback, injected clicks, incorrect third-speaker mapping, missing canvas draws, a delayed start, a stalled seek, delayed picture or sound after a click, a picture out of step with the sound, reversed speaker crops, cuts to a held camera and broken media-key sync fail independently. The injected faults affect only temporary copies.

The self-test then runs `checks/mutations.py`. It undoes individual fixes in temporary copies, such as Cancel, the disk space check or saving on quit, and requires the matching check to fail. An unbroken copy must pass first. When a fix gets a new check, add its broken copy there. `python3 checks/mutations.py` alone runs the cases that need no window.

Only the main playback and audio fault checks start capture. The other phases inspect editor state or pixels. The probe needs macOS Screen & System Audio Recording access for the runner, Swift, Python 3 and `/opt/homebrew/bin/ffmpeg`. ScreenCaptureKit excludes other applications listed when the probe starts. It keeps WebKit processes because the GPU process can supply the preview audio. Capturing the whole mix can bury the test tones under unrelated playback. Capturing only the host can miss them entirely. The probe reads no microphone or screen frames, saves no captured audio and reports counts and timings. Pause other media and keep the test window visible. A denied capture, missing dependency or timeout fails the full suite. On a headless machine, `bash verify.sh --core` runs a partial suite.

The test generates six seconds of moving video at 30 fps, with 500 Hz in the first half and 1000 Hz in the second. It runs the preview encoder in `bridge.load`, then loads the checkout's unmodified HTML in a temporary WKWebView. The host supplies synthetic Resolve data. It leaves the installed app, drafts and Resolve untouched.

- Each one-second playback sample needs at least 60 matching 10 ms tone blocks and fewer than 10 wrong ones. Pause allows fewer than five of either tone. A zero count during playback can indicate silent output or failed system capture.
- The preview's sound plays from memory through Web Audio, and the picture follows it. `PreviewSound` in `main.swift` decodes it. The video element's audio track is switched off, because an enabled one delays the picture by about 300 ms after a seek. Clips over 20 minutes, or a failed decode, use the video element's sound and its slower seeks.
- Ruler clicks during playback are timed from mouse-down, including a 100 ms hold. The new tone and the destination crop must each arrive within 100 ms, and moving video within 180 ms plus device latency. Capture happens before the output device, so the tone limit has no allowance for it. The probe checks canvas pixels, video frame timestamps and the first matching 10 ms block using the audio sample timestamp, so capture delivery delay does not count. The video element's own sound took 288–320 ms.
- Sixty rapid jumps between the two tones must produce no pops. Before the fade-in started at zero volume, one sample could slip out at full level on some clicks.
- WebKit sometimes jumps 100-230 ms by itself on resume. The probe forces a 230 ms offset each way and requires the picture back in step within 700 ms.
- The self-test repeats a broken copy once if macOS interrupts the capture, and prints a note. The copy must still fail for its expected reason.
- During every playback sample, the picture must stay within 60 ms of the sound position after subtracting the output's reported latency. The player holds the new picture still on slow outputs, such as Bluetooth or virtual devices, until the sound is due.
- Start, resume, loop sampling and media-key play must present a frame past the requested position within 500 ms plus the default CoreAudio output device’s reported latency (device, stream, safety offset and buffer size). Ruler release allows another 200 ms for seeking, and pause/loop settle waits account for the same output pipeline drain. The probe then measures a full second and requires at least 25 presented frames and 25 canvas draws per second. On a 30 fps fixture, WebKit took about 470 ms to present the first moving picture and then delivered 30 fps. Counting startup in the same second made smooth playback fail the old 22 fps check. A seek can also advance the playback clock before the picture changes. The test also checks the initial position, playhead progress and agreement with media time.
- A separate four-second two-up clip moves one panel at a time. Speech suggests switching at frame 36, but the second panel starts moving at frame 60. The probe requires the cut at 60 and samples the visible canvas for 3.4 seconds starting when a frame at or after 0.2 seconds appears. It requires at least 75 picture changes and rejects any hold of 125 ms or more. Every canvas draw must show the wave. Even one frame of the idle grey panel fails. The self-test moves the cut back to frame 36 to reproduce a long hold and separately to frame 59 to reproduce a one-frame flash.
- For a failure, inspect the phase, time, fps, draws per second and both tone counts. Repeat the focused probe in isolation, then rerun the full suite after fixing the cause. The probe does not test the physical speakers, the installed bundle or every device transition.

### Verification coverage

The editor probe compiles the checkout's Swift host with `VERIFICATION`. Drafts and configuration use a temporary root. The host replaces the external Resolve bridge with fixture responses and injects test actions into the page. A second process reopens the draft. The production build has no test command or test directory override.

| Area | Default checks in `bash verify.sh` | Limits or additional checks |
|---|---|---|
| Undo and redo | Draft saves, pending transcript edits, shot mode, reload, cut buttons, preview pixels and redo after branching | Physical Mac keyboard shortcuts and native menu routing require a separate check |
| Distribution | Version selection, local build numbers from release tags, feed identity, checkout and draft guards, incomplete verification rejection, updater linking and bundle signing | `./publish.sh --dry-run patch` tests local signing and packaging. Publication checks live downloads. Gatekeeper and an installed upgrade need separate tests |
| Bundled runtime | Build and verify a temporary app, check Python search paths, encode the preview and run FFprobe with system-only PATH, use bundled FFmpeg for the caption overlay | Requires the build tools above. Clean-machine installation, first-launch menu setup and live Resolve integration need separate checks |
| Preview audio | Decoded AAC levels at both ends of a 500 Hz tone cut at peak amplitude, with zero, short and long seeks. Checks attenuation through 15 ms, full level after the 35 ms cubic fade-in and the 5 ms fade-out | Preview only. Resolve uses the source audio |
| Playback | Captured tones with unrelated applications filtered out, startup delay, clicks (sample steps above 0.015), mid-tone dropouts and distortion (at most one block above 25% residual), pause between ticks, resume, ruler drag, immediate and 100 ms ruler clicks during playback (visible marker during the press, mouse-down to preview pixels, motion and captured tone, release time, clock sync and zero audio clicks during the transition), loop, external/media-key play and pause sync, frame callbacks, canvas draws, clocks, longest visible hold and single-frame flashes during a live speaker change, caption timing against the displayed frame, exact paused frame pixels and sub-10 ms seeks across cuts | Physical speakers and device changes need a separate check |
| Cancel, progress and quitting | A real child process reports progress and stops on Cancel, a stuck helper is killed, a job cancelled early never starts, SIGTERM stops a local FFmpeg export without leftovers, a failed transcription stops the face helper, 400 encoders that start and end on different threads are all noticed, and the last unsaved edit is written on quit | Cancelling Resolve transcription and Quick Export uses doubles. The quit confirmation needs a manual check |
| Storage | Space estimates, shared and separate volumes, and which draft files can be cleared | Estimates come from sample captions and typical bitrates |
| Reel media | Uses recorded per project, shared renders, duplicated timelines, audio, compound clips, failed reads, damaged records, saves that finish when tracking fails, the settings groups and confirmation in WebKit, and the check before the Trash | Uses Resolve doubles and a stand-in for the Trash |
| Speaker selection | Simulated mouth movement through the production detector, including overlapping speech, plus face helper smoke test | Checks automatic timing against a frozen panel, split entry and exit around source edits, and preservation of custom cuts. Detection accuracy on real interviews needs representative footage |
| Group framing | Synthetic two-to-three-to-four seat changes, transient faces, a face missed at the start of a continuous shot, merging two views with undo, view marks on the timeline, canvas pixels immediately before and after the two-to-three camera change and on the guest, edited guest position and cut data after reopening in a new process, and manually added third and fourth crops | Check speaker choices on real footage. Live group exports are unverified. |
| Framing | Leftmost tab, preview a split without changing cuts, click to add, per-view identity swaps, per-person visual reframing (crop overlay, live preview, horizontal/vertical/zoom controls, reset and clip-wide application), rename, exclude, restore, reset, choose and swap split pairs with `Name / Name` or `P1 / P2` labels, new-process persistence | Automatic suggestions use seating order and lip motion. Review identity changes by hand. |
| Shots | Pixels for left, right, split, direct selection of reversed split, Edit framing navigation, automatic speaker tracking, full split, full-frame split panel geometry without a midpoint limit, interactive wide-video split crop box (corner resize, dragging across the video midpoint, panel switching, independent top/bottom zoom without altering single-shot framing, plus reset), zoomed single-shot crops and frame before/after a cut. White marker widths measure split and single-shot zoom. Resolve full-frame split crop bounds and zoomed pan/tilt clamping are checked in unit tests. | Live check samples rendered shot colors; live Resolve zoomed single-shot export is unverified unless `--resolve` is run |
| Single shot | Drag and zoom on the source, preview pixels across a split, one outgoing crop, reset, restoring multiple shots and draft data | Synthetic landscape playback. Vertical phone footage and live Resolve output need a separate check. |
| Timeline | Icon toolbar shortcuts (`Space`, `S`, `X`, `Backspace`, `R`), boundary drag, and `−` / `+` zoom buttons and keyboard shortcuts | Keyboard selection and cut nudging are included. DOM events bypass native pointer capture and OS keyboard dispatch; physical trackpad pinch is unverified |
| Captions | All 32 styles, style filter tags including `Single word`, distinct pixels, entry motion including all eight new styles past 150 ms, word transitions, active color, size, position, custom box bounds above the center strip, keyboard nudging, reset, per-style defaults, full-frame local H.264 placement, visibility, blank gaps and continuous gallery thumbnail animations when visible | Pixel assertions cover selected times and properties, not exact typography |
| Safe zones | Calibrated platform guides and stepped safe-area polygon, independent Safe area and Interface toggles, conditional platform selector, safe-area caption fitting off so captions stay centered across 32 styles and all positions/platforms, draft restore and transparent export gaps with guides visible | Synthetic footage. Calibrated from iPhone 16 Pro captures; other devices and expanded descriptions vary |
| Editing and persistence | Transcript input, transcribing again with undo, shortcut suppression including Space on focused buttons, autosave and restart with restored transcript, shots and styling | Local draft only. Live check reads back Resolve metadata |
| Reel creation | Save or export dialog defaults (both checked), editable output name defaulting to `SC YYYY-MM-DD HH-MM-SS` (shared by timelines and video exports, with collision suffixes), persisted checkbox state in `config.json`, busy state, visible progress without resizing the fill, cancel, retry, caption pictures sent to Swift one at a time and only for the rows captions can reach, 180-frame ProRes 4444 overlay, alpha and highlights, outgoing cut list | Default Resolve timeline operations use fixtures and Python doubles |
| Export | Production `render.local_export` 180×320 FFmpeg composites in H.264, HEVC and ProRes HQ with scaled ProRes 4444 caption overlay and with the lossless caption strip from a video-only export, compared pixel by pixel, reversed split pair, decoded crop rows, caption pixels, tone frequencies and publication tests | Unit tests also cover every frame across cuts at fractional rates up to 119.88 fps, more cuts than one decoding pass holds, sources taller than the Reel, Rec.709 conversion from full-range, HLG and PQ sources, odd crop offsets, caption colors, and volumes without hard links. HDR tone mapping is checked on flat gray only. Local file-only composites are verified here; live Resolve Quick Export is separate (`--resolve`). ProRes files use Apple's encoder, and 422 HQ falls back to FFmpeg's on Macs without that hardware. The fallback is not exercised on Macs that have it |
| Existing vertical Reels | Original framing by default, saved choice, undo, position and zoom read from Resolve, unsupported framing refused for video-only export, and framing tracks kept on the copy | Uses Resolve doubles. Preview accuracy against a live Resolve Reel is unverified |
| Sections with several clips | When a section needs rendering, one render per load, refused changes after loading, stable drafts across Resolve's audio jitter, silent renders redone, linked media kept, cancellation while Quick Export is busy with an idle queue, seats per camera angle and framing changes on the edit points, never two on one frame | Uses Resolve doubles and FFmpeg files. The live check covers a single clip only |
| Resolve | Unit tests for marks, project identity, timeline creation and rollback | Live check imports media, loads marks, creates a reel and checks tracks and all three exported files |

The JavaScript tests also reject interface text that is unused or missing in one language.

Keep this table current when adding features. For a new regression, add a failing example that observes the output affected by the bug, then demonstrate that the corrected build passes.

### Live Resolve integration (opt-in)

Only run `bash checks/playback.sh --resolve` with authorization to create and export test timelines. Use an **empty local disk project named Social Clipper Verification** in Resolve Studio with scripting enabled and all three Quick Export presets available. Leave that project active throughout the run. The command checks the project before running the probe and again before importing anything. It never switches projects. A failed preflight means live coverage is unverified.

This command sets the empty project to 30 fps, imports a six-second fixture, creates a source timeline and a vertical reel, saves the scratch project and runs Quick Export. It checks cuts, split and caption tracks, metadata, rendered speaker colors, caption visibility, audio tones and file properties. The test supplies a transcript for the tones. Speech recognition requires a separate spoken clip. Media and exports remain in a unique folder under `~/Movies` so Resolve can reopen them. Use a fresh empty scratch project for each run. The default suite never calls this workflow.
