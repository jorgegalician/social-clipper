# Caption Studio for Mac

## Source and timing

Use **Source** to open a timeline in Resolve and load it in Caption Studio. The selector shows the duration of marked ranges. **Load active** follows the timeline currently open in Resolve.

Automatic framing runs first and shows all shots on a horizontal timeline with a speech activity strip underneath. Drag any handle between two blocks to stretch one shot and shorten its neighbor without creating gaps. Click the ruler to scrub, click a shot to select it in the Shot Inspector (to switch between **Left**, **Right**, or **Split**, nudge its cut, or remove it), or double-click a shot (or press **X**) to split it. Use **Full split** to apply top/bottom split screen to the whole clip, and toggle **Suggest split screen when both speak** in Settings to include or disable automatic split-screen suggestions (saved in `config.json`; takes effect on next load or **Reset to auto**). With a fixed two-seat camera, auto framing favors the visible host if only one seat has a detectable face for at least 1.2 seconds; manual Left/Right/Split edits override the automatic suggestion. Check the preview when hosts turn away or leave the picture.

Video preview loops by default. Toggle the loop button in the player bar (or in Settings) to stop looping. Language follows macOS by default and can be switched between System, Spanish, and English in Settings. Preferences are saved in `~/Movies/Caption Studio/config.json`.

## Export

Select **Export**. Choose a filename, folder, format and bitrate. H.264 MP4 with automatic bitrate is the default. H.265 MP4 and ProRes 422 HQ MOV are also available. **Save & export current timeline** renders what Resolve already shows. To include companion edits, check **Save and export after creating the Reel** and use the bottom button. This saves the whole Resolve project. Files go to your Desktop by default (configurable in Export or Settings). Existing files are preserved. No uploads are enabled.

New Reels carry their applied transcript, style and framing settings in Resolve timeline metadata. Unapplied changes are local drafts. Keep the source footage and caption overlay media linked.

## Make a Reel from an episode

1. On the Resolve Edit page, click the episode timeline. Press **I** on the first frame you want and **O** on the last.
2. Open Caption Studio from Applications or Workspace → Scripts. If it is already open, click **Load I/O**. The app reads timeline marks, not the source viewer.
3. In **Framing**, check **Follow the speaker**. Click a shot to select it, then use the Shot Inspector to switch **Left**, **Right**, or **Split**, or nudge/remove the cut. Drag the playhead and choose **+ Cut at playhead (X)** to add a cut. **Reset to auto** discards your framing changes.
4. Choose a style and review the transcript, or uncheck **Captions**. Click **Create Reel**. Keep the same timeline and marks until the app finishes.
5. Your new vertical timeline opens in Resolve. The first video track and audio are continuous. **CS · Framing** contains editable video cuts. **Caption Studio** contains the caption overlay. Save your project. To make another Reel, reopen the full episode and repeat.

For an existing vertical Reel, clear the timeline marks and click **Load active**. Use **Apply to copy** to try another look. Previous generated tracks are disabled on the copy.

## Scope

Mark up to three minutes inside one continuous normal-speed camera clip with embedded speech. The Reel uses original camera audio and video. Additional audio, effects, grading, transitions and edits from the episode timeline are not copied. Use a project with the same frame rate as its source timeline. Framing estimates who is talking from mouth movement and transcript timing. It assumes two seated speakers on opposite sides of a fixed wide shot. Check cuts around laughter, overlapping voices, profile views and pauses. Transcription can mishear words. Corrections persist by source range. Changing the word count redistributes timing within a phrase.

Keep the .mov files under ~/Movies/Caption Studio. Resolve links to them. Drafts there include a local video preview and timeline-specific edits. A 24-second Reel used about 110 MB per style. To archive or move the project, include the overlay media.

## Development

Built against the local Resolve Studio 21.1.1 Python SDK on Apple silicon. Requires local scripting, Resolve transcription models, Apple Swift and WebKit, and Homebrew ffmpeg and python3 in /opt/homebrew/bin. Run `bash verify.sh` to execute the automated test suite. Quit Caption Studio before rebuilding. Run `bash build.sh` then `bash install.sh` from this directory. The app installs in /Applications. The Resolve launcher and drafts stay in the current account.
