# User guide

## Undo and redo

Use the arrows beside the app name or press **⌘Z** and **⇧⌘Z** to undo and redo clip edits. In a text field the shortcuts edit the text. The arrows always apply to the clip. Social Clipper remembers up to 100 changes until you reload or switch clips. Making a new edit clears redo. Undo updates the draft and leaves previous exports untouched.

## Add captions to one continuous shot

Choose **Edit → Single shot**. A 9:16 selfie fills a 9:16 Reel at 100%. For a wider source, drag the crop on the original image or pan the paused preview. Adjust **Zoom** to crop more tightly. **Reset framing** returns to the centered view at 100%. The same framing applies from start to finish. Use **Styles** and **Transcript** as usual. **Multiple shots** brings back your previous speaker choices and cuts. Both setups are saved with the clip.

## Choose the speaker

Open **Framing** to review suggested participants. Click a name to rename it. Choose **+ Add speaker** and click a face in the original frame. The wide image stays still during playback for identification. Pause or scrub to update it. The vertical preview keeps playing.

Use the time buttons to switch camera views. The app initially matches seats in left-to-right order across views. For example, [Amiga, hablemos](https://www.youtube.com/watch?v=tFtmx5T4V10&t=65s) widens from two to three seats around 1:14. Choose **Reframe** (or click a person’s portrait) to adjust their 9:16 crop on the original frame: drag the box to pan, drag the corners or scroll to zoom, use the sliders, or click a face to recenter. The vertical preview shows that person live while you reframe, and you can also drag directly on the preview. If the app splits one continuous shot into two views, open the later one and click **Merge with previous**. The earlier framing is kept and each shot stays on the same person. A dashed line on the timeline marks a view change inside a shot. Click another name on the video to swap identities in that view. **Place here** links an existing person to another view. Each person’s framing is kept across all of their shots in the clip (or camera view), saved in drafts and Resolve metadata, and exported with zoom, pan and tilt; **Reset framing** reverts a person back to automatic detection.

**Remove** excludes a person throughout the clip. Review affected shots in **Edit**. A missing person falls back to the first available seat or a center crop when nobody is active. **Restore** brings the person back without undoing other edits. Exclusion leaves the source audio and transcript intact. **Reset to auto** resets cuts and keeps people, custom framing and exclusions.

Choose a name for each shot in **Edit**. Choose either ordering of a pair directly, or use **⇅** in **Split** to swap top and bottom. Click **Edit framing** to open the selected crop in **Framing**. You can also preview any individual or split arrangement there without changing the edit. For split shots, select **Top** or **Bottom** (or click the dashed outline on the wide video) and drag the crop box or its corners on the original video—or drag directly on the paused vertical preview—to adjust each split panel’s framing without changing each person’s individual 9:16 framing. **Full split** lets you set the pair and split framing per camera view. With fewer than two active people the preview and Reel use one crop.

![Switching a shot from MrBeast to Joe Rogan and then showing both speakers](demo/speakers.gif)

## Check social overlays

Below the preview, toggle **Safe area** to shade margins and show the dashed safe-area boundary, or **Interface** to preview sample platform controls. When either toggle is enabled, choose **Instagram Reels** (default), **TikTok**, or **YouTube Shorts** from the platform selector. Both overlays stay hidden by default, never export, and never move captions.

Captions stay horizontally centered in both preview and export at **Upper**, **Middle**, or **Lower**, balancing up to two lines before reducing size instead of shifting to fit a platform safe area. The selected preview platform is saved with the clip.

The margins are calibrated from iPhone 16 Pro captures mapped back to 1080×1920, with a small buffer for two-line captions and the Reels tab header. From top, right, bottom and left they are 10/16/16/5% for Reels, 14/17/18/5% for TikTok and 6/13/15/4% for Shorts, with right-side buttons starting near 49–51% height and a 4.7% side-crop guide on Reels and TikTok. Other phones, expanded descriptions and extra controls can still change the space available.

## Style the captions

Switch styles during playback to see how each one animates the spoken words. Filter the gallery by **Energetic**, **Editorial**, **Single word**, **Highlight**, **Boxed**, or **Reveal**. For stacked shots, try **Middle** and a smaller size to keep the words between the speakers’ faces.

In **Styles**, drag the caption in the preview to move it for the whole clip. Drag an edge or corner to resize the box. Hold Option to bypass center snapping. Arrow keys move the selected box one output pixel, or ten with Shift. Double-click to reset the box to **Lower**. The chosen **Size** is a maximum. Longer phrases wrap to two lines and shrink as needed. Short phrases return to the selected size.

**Edit style…** changes the font, letter case, alignment and accent. **Save as default** remembers those choices for this style on this Mac. **Restore style defaults** removes that preference and restores the original appearance on the current clip. Neither button changes size or placement. Existing drafts retain their saved look.

Under **Energetic**, **Pow** punches each word forward, **Jelly** stretches a candy-colored pill, **Arcade** drops letters in pixel steps and **Confetti** throws a small burst around each beat. Under **Editorial**, **Marker** sweeps a highlighter across the word, **Singalong** fills the letters with color, **Skip** bounces a dot over the text and **Flipboard** flips a tile into place.

![The interview keeps playing as captions switch between Bounce, Sticker, Punch, and Typewriter](demo/styles.gif)

<details>
<summary>Time a brief split screen</summary>

Move the cut five frames earlier, then add a second cut and play the next speaker’s close-up.

![Nudging the start of a split screen and cutting back to a close-up](demo/cuts.gif)

</details>

<details>
<summary>Correct a line in the transcript</summary>

Select a phrase to jump to its start. Edit the punctuation and replay the line to check it in context.

![Adding punctuation to a question and replaying the corrected caption](demo/transcript.gif)

</details>

Demo footage from [The Joe Rogan Experience #2527 with MrBeast](https://www.youtube.com/watch?v=rTKu9wxEFFo&t=1541s). The ten-minute demo source starts at 21:00 in the episode. It pairs alternating close-ups and holds a still frame for the person off camera. For automatic speaker framing, use a continuous wide shot with speakers visible.

## Source and timing

In Resolve, press **I** at the start of the exchange and **O** on its last frame. Here the selection runs from 04:41 to 05:20 in a ten-minute timeline. Social Clipper loads just those 39 seconds.

![Resolve playhead before, inside, and after the highlighted 39-second selection](demo/range.gif)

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
