# User guide

## Make a Reel from an episode

1. On the Resolve Edit page, click the episode timeline. Press **I** on the first frame you want and **O** on the last.
2. Open Social Clipper from Applications or Workspace → Scripts. If it is already open, click **Load I/O**. The app reads timeline marks, not the source viewer.
3. In **Edit**, click a shot to select it, then use the Shot Inspector to choose a speaker, a split arrangement, or nudge the cut. Drag the playhead and press **X** (or click the cut icon) to add a cut. Press **R** (or click reset) to regenerate automatic cuts.
4. Choose a style and review the transcript, or uncheck **Captions**. Click **Save or export…**, choose whether to save a new timeline, export video, or both, and confirm. Keep the same timeline and marks until the app finishes.
5. Your new vertical timeline opens in Resolve. The first video track and audio are continuous. **SC · Framing** contains editable video cuts. **Social Clipper** contains the caption overlay. Save your project. To make another Reel, reopen the full episode and repeat.

![Resolve playhead before, inside, and after the highlighted 39-second selection](demo/range.gif)

For an existing vertical Reel, clear the timeline marks and click **Load active timeline**. Choose **Save to new timeline** to put the changes on a copy. Previous generated caption tracks are disabled there. Generated framing tracks are disabled only when you choose new framing. The preview is approximate for rotated, cropped, letterboxed or otherwise complex framing, and exporting that video requires **Save to new timeline**.

### Sections with several clips

The section between I and O can contain cuts, several cameras, B-roll, titles, speed changes, transitions and compound clips. Resolve first renders it to one ProRes 422 HQ file with Quick Export, and the Reel is made from that file. It includes every enabled video and audio track, so disable title or logo tracks first if the vertical crop would cut them off.

- You can change framing and captions, but not trim the original clips in the Reel. If you edit the episode afterwards, click **Load I/O** again.
- After you cancel a load, Resolve may finish rendering first. If it is still busy after seven seconds, wait for Quick Export to finish before loading again.
- Loading an unchanged section finds the same draft, even though Resolve renders it again.
- The file takes about 1.4 GB per minute at 1080p and 30 fps, and four times that in 4K. Once a Reel uses it, it stays in `~/Movies/Social Clipper` as `Range-….mov`. Keep it with the project. Only the latest unused one is kept, in `Ranges`, and **Settings → Preview files** can clear it.
- Resolve moves to the Edit page if you were on Fusion, Color, Fairlight or Deliver. It may switch pages briefly to restore sound, because Resolve 21.1 renders the open timeline silently after a transcription.

## Undo and redo

Use the arrows beside the app name or press **⌘Z** and **⇧⌘Z** to undo and redo clip edits. In a text field the shortcuts edit the text. The arrows always apply to the clip. Social Clipper remembers up to 100 changes until you reload or switch clips. Undo updates the draft and leaves previous exports untouched.

## Shots and timing

With **Tab**, move to a shot and press **Enter** or **Space** to select it, or move to a cut and press the arrow keys to shift it one frame (five with **Shift**).

Toggle **Suggest split screen when both speak** in Settings to include or disable automatic split-screen suggestions. It takes effect on next load or **Reset to auto**. With a fixed two-seat camera, auto framing favors the visible host if only one seat has a detectable face for at least 1.2 seconds. Manual shot edits override the automatic suggestion.

For one continuous shot, choose **Edit → Single shot**. **Multiple shots** brings back your previous speaker choices and cuts. Both setups are saved with the clip.

<details>
<summary>Add a cut and time a split screen</summary>

![Adding a cut, choosing a split screen, dragging the cut earlier and previewing it](demo/cuts.gif)

</details>

## Choose the speaker

Open **Framing** to review suggested participants. The wide image stays still during playback for identification. Pause or scrub to update it. You can preview any individual or split arrangement there without changing the edit.

Use the time buttons to switch camera views. The app initially matches seats in left-to-right order across views. For example, [Amiga, hablemos](https://www.youtube.com/watch?v=tFtmx5T4V10&t=65s) widens from two to three seats around 1:14. If the app splits one continuous shot into two views, open the later one and click **Merge with previous**. A dashed line on the timeline marks a view change inside a shot. Each person’s framing is kept across all of their shots in the clip (or camera view), saved in drafts and Resolve metadata, and exported with zoom, pan and tilt. **Reset framing** reverts a person back to automatic detection.

**Restore** brings a removed person back without undoing other edits. **Reset to auto** resets cuts and keeps people, custom framing and exclusions.

![Switching a shot from Joe Rogan to MrBeast, then to a split screen, and playing it](demo/speakers.gif)

<details>
<summary>Reframe a speaker</summary>

![Zooming in on Joe Rogan by dragging a corner of the crop box, then moving the box](demo/reframe.gif)

</details>

## Check social overlays

The **Safe area** and **Interface** overlays stay hidden by default, never export, and never move captions. The selected platform is saved with the clip. Other phones, expanded descriptions and extra controls can change the space available.

Captions stay horizontally centered in both preview and export at **Upper**, **Middle**, or **Lower**, balancing up to two lines before reducing size instead of shifting to fit a platform safe area.

## Style the captions

For stacked shots, try **Middle** and a smaller size to keep the words between the speakers’ faces. The chosen **Size** is a maximum. Longer phrases wrap to two lines and shrink as needed.

When you drag the caption box, hold Option to bypass center snapping. Arrow keys move the selected box one output pixel, or ten with Shift.

![Dragging the caption box to the top, narrowing it to two lines and moving it below the face](demo/captions.gif)

Changing a style’s defaults leaves existing drafts with their saved look.

![The interview keeps playing as captions switch between Bounce, Sticker, Punch, and Typewriter](demo/styles.gif)

<details>
<summary>Correct a line in the transcript</summary>

![Adding punctuation to a question and replaying the corrected caption](demo/transcript.gif)

</details>

Demo footage from [The Joe Rogan Experience #2527 with MrBeast](https://www.youtube.com/watch?v=rTKu9wxEFFo&t=1541s). The ten-minute demo source starts at 21:00 in the episode. It pairs alternating close-ups and holds a still frame for the person off camera.

## Save or export

- **Export video only** renders your current Social Clipper cuts and captions locally from the original camera media, or from the rendered section when it has several clips, without creating or changing any Resolve timeline (Resolve timeline effects are not included). Video is converted to Rec.709, including HLG and PQ sources.
- **Both** creates the new vertical timeline in Resolve, saves the open Resolve project, and renders the file through Resolve Quick Export.

No uploads are enabled. Before rendering, the app estimates the space needed for captions and video and stops if the working or export disk is too full. A cancelled timeline is removed.

New Reels carry their applied transcript, style and framing settings in Resolve timeline metadata. Unapplied changes are local drafts.

## Scope

When one normal-speed camera clip covers all of the section, the Reel uses the original camera audio and video directly. Additional audio, effects and grading from the episode timeline are not copied in that case. Use a project with the same frame rate as its source timeline.

Framing estimates who is talking from mouth movement and transcript timing. Use clearly separated seated speakers in a wide shot. Check suggested identities after camera changes. People crossing, stacked grids and moving cameras may need manual corrections. Check cuts around laughter, overlapping voices, profile views and pauses.

Transcript corrections persist by source range. Changing the word count redistributes timing within a phrase.

## Stored files

Keep the source footage and the .mov files under `~/Movies/Social Clipper`. To archive or move the project, include that overlay media. A 24-second Reel used about 110 MB per style. Preferences are saved in `config.json` in the same folder.

### Reel media

Caption movies and rendered sections stay after you delete a Reel, because another project may link to them. **Settings → Reel media** lists them:

- **No longer used:** the file was used before, and every project that used it has been checked again without finding it.
- **Unknown:** no project is recorded. Files from older versions start here.

The app checks the project open in Resolve when you load a clip, save a Reel or open Settings. It only reads from Resolve and never switches projects. Records are kept in `~/Movies/Social Clipper/media.json`. If that file is lost, everything becomes Unknown and nothing is deleted. The app never empties the Trash.

If you delete a whole project, its files stay In use, because it cannot be checked again. Use **Show in Finder** to remove them yourself.
