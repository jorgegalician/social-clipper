import contextlib, io, json, tempfile, unittest
from pathlib import Path
from unittest import mock
import bridge


class FakeClip:
    def __init__(self, start, duration, source_start=0, source_end=None, item=None, pan=0.0):
        self._start = start
        self._duration = duration
        self._source_start = source_start
        self._source_end = source_end if source_end is not None else source_start + duration
        self._item = item
        self.props = {'Pan': pan}

    def GetClipEnabled(self): return True
    def GetName(self): return self._item._props['File Path'] if self._item else 'Title'
    def GetStart(self): return self._start
    def GetEnd(self): return self._start + self._duration
    def GetDuration(self): return self._duration
    def GetSourceStartFrame(self): return self._source_start
    def GetSourceEndFrame(self): return self._source_end
    def GetMediaPoolItem(self): return self._item
    def GetProperty(self, k): return self.props.get(k)
    def SetProperty(self, k, v):
        self.props[k] = v
        return True


class FakeMediaItem:
    def __init__(self, path, fps=24.0, res='1920x1080'):
        self._props = {'File Path': str(path), 'FPS': str(fps), 'Resolution': res}
        self._meta = {}

    def GetClipProperty(self, k): return self._props.get(k, '')
    def GetUniqueId(self): return self._props['File Path']
    def SetThirdPartyMetadata(self, d):
        self._meta.update(d)
        return True
    def GetThirdPartyMetadata(self, k): return self._meta.get(k, '')


class FakeTimeline:
    def __init__(self, uid, name, fps='24', w=1080, h=1920, start=0, marks=None, clips=None):
        self._uid = uid
        self._name = name
        self._settings = {
            'timelineFrameRate': str(fps),
            'timelineResolutionWidth': str(w),
            'timelineResolutionHeight': str(h),
        }
        self._start = start
        self._marks = marks or {}
        self._tracks = {1: ('Video 1', True, list(clips or []))}
        self._audio = {1: [FakeClip(start, clips[0].GetDuration())] if clips else []}
        self._pool_item = FakeMediaItem('', fps=24.0)

    def GetUniqueId(self): return self._uid
    def GetName(self): return self._name
    def GetStartFrame(self): return self._start
    def GetMarkInOut(self): return self._marks
    def GetSetting(self, k): return self._settings.get(k, '')
    def SetSettings(self, d):
        self._settings.update(d)
        return True
    def GetTrackCount(self, kind): return len(self._tracks) if kind == 'video' else len(self._audio)
    def GetTrackName(self, kind, i): return self._tracks[i][0]
    def GetIsTrackEnabled(self, kind, i): return self._tracks[i][1]
    def SetTrackEnable(self, kind, i, enabled):
        name, _, items = self._tracks[i]
        self._tracks[i] = (name, enabled, items)
        return True
    def AddTrack(self, kind):
        idx = len(self._tracks) + 1
        self._tracks[idx] = (f'Video {idx}', True, [])
        return True
    def SetTrackName(self, kind, i, label):
        _, en, items = self._tracks[i]
        self._tracks[i] = (label, en, items)
        return True
    def GetItemListInTrack(self, kind, i):
        return self._tracks[i][2] if kind == 'video' else self._audio.get(i, [])
    def GetMediaPoolItem(self): return self._pool_item
    def DuplicateTimeline(self, name):
        copy = FakeTimeline(self._uid + '-copy', name, self._settings['timelineFrameRate'],
                            int(self._settings['timelineResolutionWidth']),
                            int(self._settings['timelineResolutionHeight']),
                            self._start, {}, list(self._tracks[1][2]))
        return copy


class FakeProject:
    def __init__(self, timelines_list):
        self._timelines = list(timelines_list)
        self._current = self._timelines[0]

    def GetUniqueId(self): return 'proj-1'
    def GetTimelineCount(self): return len(self._timelines)
    def GetTimelineByIndex(self, i): return self._timelines[i - 1]
    def GetCurrentTimeline(self): return self._current
    def SetCurrentTimeline(self, tl):
        self._current = tl
        return True


class FakePool:
    def __init__(self, project, switch_on_import=None, delete_clips_ok=True):
        self.project = project
        self.switch_on_import = switch_on_import
        self.delete_clips_ok = delete_clips_ok
        self.deleted = []
        self.deleted_clips = []

    def ImportMedia(self, paths):
        if self.switch_on_import is not None:
            self.project.SetCurrentTimeline(self.switch_on_import)
        return [FakeMediaItem(paths[0])]

    def AppendToTimeline(self, specs):
        cur = self.project.GetCurrentTimeline()
        out = []
        for s in specs:
            dur = (s['endFrame'] - s['startFrame']) if 'endFrame' in s else 48
            clip = FakeClip(s['recordFrame'], dur)
            idx = s.get('trackIndex', 1)
            cur._tracks[idx][2].append(clip)
            out.append(clip)
        return out

    def DeleteTimelines(self, tls):
        self.deleted.extend(tls)
        return True

    def DeleteClips(self, clips):
        if not self.delete_clips_ok:
            return False
        self.deleted_clips.extend(clips)
        return True


class BridgeTests(unittest.TestCase):
    def test_parse_fps_and_timelines_drop_frame_and_bad_marks(self):
        self.assertAlmostEqual(bridge.parse_fps('29.97 DF'), 29.97)
        self.assertAlmostEqual(bridge.parse_fps(24), 24.0)
        for bad in ('', '   ', '0', 'nan'):
            with self.assertRaises(ValueError):
                bridge.parse_fps(bad)

        t1 = FakeTimeline('t1', 'DF Timeline', fps='29.97 DF', marks={'video': {'in': 0, 'out': 29}})
        t2 = FakeTimeline('t2', 'Bad Marks', fps='24', marks={'video': {'in': 50, 'out': 10}})
        t3 = FakeTimeline('t3', 'Empty FPS', fps='', marks={'video': None})
        proj = FakeProject([t1, t2, t3])
        with mock.patch.object(bridge, 'p', proj, create=True), \
             mock.patch.object(bridge, 't', t1, create=True):
            res = bridge.timelines()
        self.assertEqual(len(res['items']), 3)
        self.assertAlmostEqual(res['items'][0]['seconds'], 30 / 29.97, places=3)
        self.assertEqual(res['items'][1]['seconds'], 0)
        self.assertEqual(res['items'][2]['seconds'], 0)

    def test_valid_cut_rejects_booleans_and_bad_ranges(self):
        self.assertTrue(bridge.valid_cut([0, 0.31]))
        self.assertTrue(bridge.valid_cut([0, 0.35, 1.8, 0.4]))
        self.assertTrue(bridge.valid_cut([12, 'split', 0.3, 0.7, 0.68, 0.25, 0.3]))
        self.assertFalse(bridge.valid_cut([True, 0.5]))
        self.assertFalse(bridge.valid_cut([0, False]))
        self.assertFalse(bridge.valid_cut([0, 0.35, 0.9, 0.5]))
        self.assertFalse(bridge.valid_cut([0, 0.35, 4.5, 0.5]))
        self.assertFalse(bridge.valid_cut([0, 0.35, 1.5, 1.2]))
        self.assertFalse(bridge.valid_cut([0, 0.35, True, 0.5]))
        self.assertFalse(bridge.valid_cut([0, 'split', 0.3, 0.7, True]))
        self.assertFalse(bridge.valid_cut([0, 1.2]))

    def test_crop_clamps_center_to_edges(self):
        clip = FakeClip(0, 48)
        fake_r = mock.Mock(SCALE_FILL=1)
        with mock.patch.object(bridge, 'r', fake_r, create=True):
            bridge.crop(clip, 0.05, 1080, 1920, 1920.0, 1080.0)
        # For 16:9 in 9:16, half_w = 1 / (2 * 3.1604938...) ~= 0.1582
        expected_pan = (0.5 - (1.0 / (2.0 * ((1920.0 / 1080.0) / (1080.0 / 1920.0))))) * 1080
        self.assertAlmostEqual(clip.props['Pan'], expected_pan, places=3)
        self.assertNotIn('ZoomX', clip.props)

    def test_crop_applies_zoom_pan_and_tilt_with_edge_clamping(self):
        fake_r = mock.Mock(SCALE_FILL=1)
        with mock.patch.object(bridge, 'r', fake_r, create=True):
            clip = FakeClip(0, 48)
            bridge.crop(clip, 0.30, 1080, 1920, 1920.0, 1080.0, zoom=2.0, crop_y=0.35)
            self.assertAlmostEqual(clip.props['ZoomX'], 2.0)
            self.assertAlmostEqual(clip.props['ZoomY'], 2.0)
            self.assertAlmostEqual(clip.props['Pan'], (0.5 - 0.30) * 1080 * 2.0, places=3)
            self.assertAlmostEqual(clip.props['Tilt'], (0.35 - 0.5) * 1920 * 2.0, places=3)

            clamped = FakeClip(0, 48)
            bridge.crop(clamped, 0.01, 1080, 1920, 1920.0, 1080.0, zoom=2.0, crop_y=0.05)
            half_w = 1.0 / (2.0 * ((1920.0 / 1080.0) / (1080.0 / 1920.0)) * 2.0)
            self.assertAlmostEqual(clamped.props['Pan'], (0.5 - half_w) * 1080 * 2.0, places=3)
            self.assertAlmostEqual(clamped.props['Tilt'], (0.25 - 0.5) * 1920 * 2.0, places=3)

    def test_crop_of_a_source_taller_than_the_reel(self):
        # 1000x3000 fills the width of a 1000x2000 frame and shows two thirds of its height.
        with mock.patch.object(bridge, 'r', mock.Mock(SCALE_FILL=1), create=True):
            for zoom, center, y, pan, tilt in ((1, .3, .5, 0, None), (1, .5, .6, 0, 300), (1, .5, .9, 0, 500),
                                               (2, .5, .9, 0, 2*3000*(5/6-.5)), (2, .1, .5, 500, 0)):
                with self.subTest(zoom=zoom, center=center, y=y):
                    clip = FakeClip(0, 48)
                    bridge.crop(clip, center, 1000, 2000, 1000, 3000, zoom, y)
                    self.assertAlmostEqual(clip.props['Pan'], pan)
                    if tilt is None: self.assertNotIn('Tilt', clip.props)
                    else: self.assertAlmostEqual(clip.props['Tilt'], tilt)

    def test_split_can_reverse_cross_midpoint_or_use_two_people_on_one_side(self):
        with mock.patch.object(bridge,'r',mock.Mock(SCALE_FILL=1),create=True):
            for top,x,other in [(True,.80,.2),(False,.25,.8),(False,.39,.17),(True,.61,.8),
                                (True,.50,.75),(False,.50,.25),(True,.45,.75),(False,.55,.25)]:
                clip=FakeClip(0,48)
                bridge.crop_split(clip,x,1080,1920,1920,1080,top,.9,.28,other)
                self.assertAlmostEqual(.5-clip.props['Pan']/(1080*.9),x)

    def test_split_crops_use_full_frame_without_midpoint_limit(self):
        self.assertEqual(bridge.panel_scale(1080, 1920, 1920, 1080), 0.5)
        self.assertEqual(bridge.panel_scale(1080, 1920, 1440, 1080), 0.5)
        self.assertAlmostEqual(bridge.panel_scale(1080, 1920, 1080, 1080), 0.5625)
        self.assertAlmostEqual(bridge.panel_scale(1080, 1920, 1080, 1920), 1.0)
        with mock.patch.object(bridge, 'r', mock.Mock(SCALE_FILL=1), create=True):
            for sw, sh in [(1280,720), (1440,1080), (2560,1080), (1080,1080), (1080,1920)]:
                for top, center in [(True, .315), (True, .50), (False, .50), (False, .79)]:
                    for requested in [.5, .56, .68, .99]:
                        clip = FakeClip(0, 48)
                        bridge.crop_split(clip,center,1080,1920,sw,sh,top,requested)
                        zoom = clip.props['ZoomX']
                        self.assertEqual(zoom, clip.props['ZoomY'])
                        self.assertGreaterEqual(zoom, bridge.panel_scale(1080, 1920, sw, sh) - 1e-8)
                        mid = .5 - clip.props['Pan'] / (1080 * zoom)
                        radius = min(0.5, 1080 * sh / (2 * 1920 * sw * zoom))
                        self.assertGreaterEqual(mid-radius, -1e-8)
                        self.assertLessEqual(mid+radius, 1+1e-8)
            # At base zoom (0.5) on 16:9, a left panel extends past 0.5 without clamping to the midpoint.
            clip = FakeClip(0, 48)
            bridge.crop_split(clip, 0.5, 1080, 1920, 1920, 1080, True, 0.5, 0.28, 0.8)
            self.assertAlmostEqual(clip.props['ZoomX'], 0.5)
            self.assertAlmostEqual(clip.props['Pan'], 0.0, places=6)

    def test_apply_guards_caption_append_and_rolls_back(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder) / 'real_root'
            root.mkdir()
            symlink_root = Path(folder) / 'link_root'
            symlink_root.symlink_to(root)
            src_file = root / 'source.mov'
            src_file.write_bytes(b'src')
            overlay = root / 'Captions-abc.mov'
            overlay.write_bytes(b'mov')

            media = FakeMediaItem(src_file, fps=24.0, res='1920x1080')
            tl = FakeTimeline('orig', 'My Reel', fps='24', w=1080, h=1920, clips=[FakeClip(0, 48, 0, 48, media)])
            proj = FakeProject([tl])
            # Simulate user switching back to original timeline during ImportMedia
            pool = FakePool(proj, switch_on_import=tl)
            fake_r = mock.Mock(SCALE_FILL=1)

            with mock.patch.object(bridge, 'ROOT', symlink_root), \
                 mock.patch.object(bridge, 'r', fake_r, create=True), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', pool, create=True):
                cur = bridge.describe(marked=False)
                payload = dict(cur, movie=str(overlay), style='Headline', cuts=[], edits={})
                with self.assertRaises(ValueError):
                    bridge.apply(payload)

            # Original timeline must be restored, untouched, and failed copy + clip deleted
            self.assertIs(proj.GetCurrentTimeline(), tl)
            self.assertEqual(len(pool.deleted), 1)
            self.assertEqual(len(pool.deleted_clips), 1)
            self.assertEqual(tl.GetTrackCount('video'), 1)

    def test_apply_rollback_restores_original_from_active_duplicate_and_marks_keep_movie(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src_file = root / 'source.mov'
            src_file.write_bytes(b'src')
            overlay = root / 'Captions-xyz.mov'
            overlay.write_bytes(b'mov')
            media = FakeMediaItem(src_file, fps=24.0, res='1920x1080')
            tl = FakeTimeline('orig', 'My Reel', fps='24', w=1080, h=1920, clips=[FakeClip(0, 48, 0, 48, media)])
            proj = FakeProject([tl])
            pool = FakePool(proj, delete_clips_ok=False)
            fake_r = mock.Mock(SCALE_FILL=1)

            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'r', fake_r, create=True), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', pool, create=True), \
                 mock.patch.object(bridge, 'snapshot', side_effect=ValueError('meta fail')):
                cur = bridge.describe(marked=False)
                payload = dict(cur, movie=str(overlay), style='Headline', cuts=[], edits={'v': 2})
                with self.assertRaises(ValueError) as ctx:
                    bridge.apply(payload)

            self.assertIs(proj.GetCurrentTimeline(), tl)
            self.assertEqual(len(pool.deleted), 1)
            self.assertTrue(getattr(ctx.exception, 'keep_movie', False))

    def test_apply_succeeds_with_split_cuts_and_captions(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src_file = root / 'source.mov'
            src_file.write_bytes(b'src')
            overlay = root / 'Captions-ok.mov'
            overlay.write_bytes(b'mov')
            media = FakeMediaItem(src_file, fps=24.0, res='1920x1080')
            tl = FakeTimeline('orig', 'My Reel', fps='24', w=1080, h=1920, clips=[FakeClip(0, 48, 0, 48, media)])
            proj = FakeProject([tl])
            pool = FakePool(proj)
            fake_r = mock.Mock(SCALE_FILL=1)

            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'r', fake_r, create=True), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', pool, create=True):
                cur = bridge.describe(marked=False)
                cuts = [[0, 0.31], [24, 'split', 0.31, 0.69, 0.68, 0.25, 0.30]]
                res = bridge.apply(dict(cur, movie=str(overlay), style='Headline', cuts=cuts, edits={'v': 2}))

            new_tl = proj.GetCurrentTimeline()
            self.assertEqual(res['id'], ['proj-1', 'orig-copy'])
            self.assertEqual(new_tl.GetTrackCount('video'), 4)
            self.assertEqual(new_tl.GetTrackName('video', 2), 'SC · Framing')
            self.assertEqual(new_tl.GetTrackName('video', 3), 'SC · Split Top')
            self.assertEqual(new_tl.GetTrackName('video', 4), 'Social Clipper')

    def test_apply_applies_zoomed_single_cuts(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src_file = root / 'source.mov'
            src_file.write_bytes(b'src')
            media = FakeMediaItem(src_file, fps=24.0, res='1920x1080')
            tl = FakeTimeline('orig', 'My Reel', fps='24', w=1080, h=1920, clips=[FakeClip(0, 48, 0, 48, media)])
            proj = FakeProject([tl])
            pool = FakePool(proj)
            fake_r = mock.Mock(SCALE_FILL=1)

            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'r', fake_r, create=True), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', pool, create=True):
                cur = bridge.describe(marked=False)
                cuts = [[0, 0.30, 1.6, 0.36], [24, 0.70]]
                bridge.apply(dict(cur, style='Framing', cuts=cuts, edits={'v': 5}))

            new_tl = proj.GetCurrentTimeline()
            framing_clips = new_tl.GetItemListInTrack('video', 2)
            self.assertEqual(len(framing_clips), 2)
            self.assertAlmostEqual(framing_clips[0].props['ZoomX'], 1.6)
            self.assertAlmostEqual(framing_clips[0].props['ZoomY'], 1.6)
            self.assertAlmostEqual(framing_clips[0].props['Pan'], (0.5 - 0.30) * 1080 * 1.6, places=3)
            self.assertAlmostEqual(framing_clips[0].props['Tilt'], (0.36 - 0.5) * 1920 * 1.6, places=3)
            self.assertNotIn('ZoomX', framing_clips[1].props)
            self.assertAlmostEqual(framing_clips[1].props['Pan'], (0.5 - 0.70) * 1080, places=3)

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(), 'requires FFmpeg')
    def test_preview_softens_both_audio_edges(self):
        import array, subprocess
        ffmpeg = ['/opt/homebrew/bin/ffmpeg', '-nostdin', '-loglevel', 'error']
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            source = root / 'tone.mov'
            # The cosine peaks at each cut, so an unfaded edge produces a click.
            subprocess.run(ffmpeg + ['-f', 'lavfi', '-i', 'color=s=160x90:r=30:d=4',
                                     '-f', 'lavfi', '-i', 'aevalsrc=0.25*cos(2*PI*500*t):s=48000:d=4',
                                     '-c:v', 'libx264', '-c:a', 'pcm_s16le', str(source)], check=True)
            for offset in (0, 0.5, 2.5):
                clip = dict(path=str(source), offset=offset, frames=15, fps=30,
                            key=str(offset), marked=True)
                with self.subTest(offset=offset), mock.patch.object(bridge, 'ROOT', root), \
                     mock.patch.object(bridge, 'describe', return_value=clip), \
                     mock.patch.object(bridge, 'transcribe', return_value=[[0, .5, 'Tone']]), \
                     mock.patch.object(bridge.framing, 'analyze', return_value={}):
                    preview = bridge.load(True)['video']
                    pcm = array.array('f', subprocess.check_output(ffmpeg + [
                        '-i', preview, '-vn', '-f', 'f32le', '-']))
                    self.assertGreaterEqual(len(pcm), 24000)
                    # A 5 ms ramp still lets a short fragment of the previous
                    # syllable through. Check the first 15 ms and recovery at 35 ms.
                    self.assertLess(max(map(abs, pcm[:720])), .025)
                    self.assertGreater(max(map(abs, pcm[1680:1920])), .20)
                    self.assertLess(max(map(abs, pcm[23976:24000])), .04)
                    self.assertGreater(max(map(abs, pcm[23520:23760])), .20)

    def test_load_regenerates_corrupt_words(self):
        for bad in ('{corrupt', '[null]', '[]'):
            with self.subTest(bad=bad), tempfile.TemporaryDirectory() as folder:
                root = Path(folder)
                src_file = root / 'source.mov'
                src_file.write_bytes(b'src')
                media = FakeMediaItem(src_file, fps=24.0, res='1920x1080')
                tl = FakeTimeline('orig', 'My Reel', fps='24', w=1080, h=1920, clips=[FakeClip(0, 48, 0, 48, media)])
                proj = FakeProject([tl])
                pool = FakePool(proj)

                with mock.patch.object(bridge, 'ROOT', root), \
                     mock.patch.object(bridge, 'p', proj, create=True), \
                     mock.patch.object(bridge, 't', tl, create=True), \
                     mock.patch.object(bridge, 'pool', pool, create=True):
                    cur = bridge.describe(marked=False)
                    cache = root / 'Drafts' / cur['key']
                    cache.mkdir(parents=True)
                    (cache / 'preview-v4.mp4').write_bytes(b'x' * 2048)
                    (cache / 'words.json').write_text(bad)

                    with mock.patch.object(bridge, 'transcribe', return_value=[[0.0, 0.5, 'Hola']]) as tr_mock, \
                         mock.patch.object(bridge.framing, 'analyze', return_value={'centers': [.32, .68], 'shots': [[0, 0]], 'reliable': True}):
                        out = bridge.load(marked=False)

                    tr_mock.assert_called_once()
                    self.assertEqual(out['words'], [[0.0, 0.5, 'Hola']])
                    self.assertEqual(json.loads((cache / 'words.json').read_text()), [[0.0, 0.5, 'Hola']])


    def test_failed_transcription_stops_the_face_helper(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src_file = root / 'source.mov'
            src_file.write_bytes(b'src')
            helper = root / 'faces'
            helper.write_text('#!/bin/sh\nexec sleep 30\n')
            helper.chmod(0o755)
            media = FakeMediaItem(src_file, fps=24.0, res='1920x1080')
            tl = FakeTimeline('orig', 'My Reel', fps='24', w=1080, h=1920, clips=[FakeClip(0, 48, 0, 48, media)])
            proj = FakeProject([tl])
            jobs = []
            start = bridge.framing.start_faces
            def record(video):
                jobs.append(start(video))
                return jobs[-1]
            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', FakePool(proj), create=True), \
                 mock.patch.object(bridge.framing, 'HELPER', helper), \
                 mock.patch.object(bridge.framing, 'start_faces', side_effect=record), \
                 mock.patch.object(bridge, 'transcribe', side_effect=bridge.Cancelled('Cancelled.')):
                cache = root / 'Drafts' / bridge.describe(marked=False)['key']
                cache.mkdir(parents=True)
                (cache / 'preview-v4.mp4').write_bytes(b'x' * 2048)
                with self.assertRaises(bridge.Cancelled):
                    bridge.load(marked=False)
            self.assertIsNotNone(jobs[0].process.returncode, 'The face helper is still running')

    def test_transcribe_again_replaces_words_only_on_success(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src_file = root / 'source.mov'
            src_file.write_bytes(b'src')
            media = FakeMediaItem(src_file, fps=24.0, res='1920x1080')
            tl = FakeTimeline('orig', 'My Reel', fps='24', w=1080, h=1920, clips=[FakeClip(0, 48, 0, 48, media)])
            proj = FakeProject([tl])
            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', FakePool(proj), create=True):
                cur = bridge.describe(marked=False)
                cache = root / 'Drafts' / cur['key']
                cache.mkdir(parents=True)
                (cache / 'preview-v4.mp4').write_bytes(b'x')
                words = cache / 'words.json'
                words.write_text('[[0,1,"Old"]]')
                with mock.patch.object(bridge, 'transcribe', side_effect=bridge.Cancelled('Cancelled.')), \
                     self.assertRaises(bridge.Cancelled):
                    bridge.transcribe_again(cur)
                self.assertEqual(words.read_text(), '[[0,1,"Old"]]')
                with mock.patch.object(bridge, 'transcribe', return_value=[[0, 1, 'New']]):
                    self.assertEqual(bridge.transcribe_again(cur), dict(words=[[0, 1, 'New']]))
                    self.assertEqual(json.loads(words.read_text()), [[0, 1, 'New']])
                    with self.assertRaises(ValueError):
                        bridge.transcribe_again(dict(cur, key='other'))

    def test_valid_cut_and_apply_support_independent_split_panel_zoom(self):
        self.assertTrue(bridge.valid_cut([0, 'split', .3, .7, .95, .28, .28, .6328125]))
        self.assertFalse(bridge.valid_cut([0, 'split', .3, .7, .95, .28, .28, 5.0]))
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src = root / 'source.mov'
            src.write_bytes(b'src')
            media = FakeMediaItem(src, fps=24.0, res='1920x1080')
            orig = FakeTimeline('orig', 'Ep', fps='24', w=1080, h=1920,
                                marks={'video': {'in': 0, 'out': 47}},
                                clips=[FakeClip(0, 48, 0, 48, media)])
            proj = FakeProject([orig])
            pool = FakePool(proj)
            created = []
            def make_tl(name):
                tl = FakeTimeline('new', name, fps='24', w=1080, h=1920)
                tl._audio = {1: [FakeClip(0, 48)]}
                created.append(tl)
                return tl
            pool.CreateEmptyTimeline = make_tl
            fake_r = mock.Mock(SCALE_FILL=1)
            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', orig, create=True), \
                 mock.patch.object(bridge, 'pool', pool, create=True), \
                 mock.patch.object(bridge, 'r', fake_r, create=True):
                cur = bridge.describe(marked=True)
                bridge.apply(dict(id=cur['id'], key=cur['key'], record=cur['record'], w=cur['w'], h=cur['h'],
                                  marked=True, style='Headline',
                                  cuts=[[0, 'split', .28, .72, 1.1, .35, .25, .6328125]]))
            tl = created[0]
            bot_clip = tl.GetItemListInTrack('video', 2)[0]
            top_clip = tl.GetItemListInTrack('video', 3)[0]
            self.assertAlmostEqual(top_clip.props['ZoomX'], 1.1, places=3)
            self.assertAlmostEqual(bot_clip.props['ZoomX'], 0.6328125, places=3)

    def test_apply_uses_requested_or_default_timestamped_name_without_collisions(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src = root / 'source.mov'
            src.write_bytes(b'src')
            media = FakeMediaItem(src, fps=24.0, res='1920x1080')
            orig = FakeTimeline('orig', 'Episode 12', fps='24', w=1080, h=1920,
                                clips=[FakeClip(0, 48, 0, 48, media)])
            taken_custom = FakeTimeline('t2', 'Guest Quote', fps='24', w=1080, h=1920)
            taken_default = FakeTimeline('t3', 'SC 2026-12-21 20-38-28', fps='24', w=1080, h=1920)
            proj = FakeProject([orig, taken_custom, taken_default])
            pool = FakePool(proj)
            fake_r = mock.Mock(SCALE_FILL=1)

            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'r', fake_r, create=True), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', orig, create=True), \
                 mock.patch.object(bridge, 'pool', pool, create=True), \
                 mock.patch.object(bridge.render, 'default_name', return_value='SC 2026-12-21 20-38-28'):
                cur = bridge.describe(marked=False)
                # Explicit custom name that does not collide is used verbatim.
                res1 = bridge.apply(dict(cur, timelineName='My Custom Reel', style='Headline', cuts=[]))
                self.assertEqual(res1['name'], 'My Custom Reel')

                # Explicit custom name that already exists gets a numeric suffix.
                proj.SetCurrentTimeline(orig)
                res2 = bridge.apply(dict(cur, timelineName='Guest Quote', style='Headline', cuts=[]))
                self.assertEqual(res2['name'], 'Guest Quote 2')

                # Missing or blank timelineName falls back to SC YYYY-MM-DD HH-MM-SS and avoids collisions.
                proj.SetCurrentTimeline(orig)
                res3 = bridge.apply(dict(cur, timelineName='   ', style='Headline', cuts=[]))
                self.assertEqual(res3['name'], 'SC 2026-12-21 20-38-28 2')

    def test_existing_reel_framing_is_read_and_kept(self):
        with tempfile.TemporaryDirectory() as folder:
            src = Path(folder) / 'source.mov'
            src.write_bytes(b'src')
            media = FakeMediaItem(src, fps=23.976)
            clip = FakeClip(0, 48, 2400, 2448, media)
            tl = FakeTimeline('orig', 'Reel', fps='23.976', clips=[clip])
            proj = FakeProject([tl])
            with mock.patch.object(bridge, 'r', mock.Mock(SCALE_FILL=3)), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', FakePool(proj), create=True):
                bridge.crop(clip, .3, 1080, 1920, 1920, 1080, 1.6, .36)
                clip.props['Scaling'] = 0
                self.assertIsNone(bridge.describe(False)['framing'])  # Unknown scaling mode.
                clip.props['Scaling'] = 3
                cur = bridge.describe(False)
                for got, want in zip(cur['framing'], (.3, 1.6, .36)):
                    self.assertAlmostEqual(got, want)
                self.assertAlmostEqual(cur['offset'], 2400 * 1001 / 24000)
                for prop, value in (('RotationAngle', 5), ('CropLeft', 20), ('FlipX', True),
                                    ('ZoomX', 1.2), ('Pan', 5000)):
                    with self.subTest(prop=prop), mock.patch.dict(clip.props, {prop: value}):
                        self.assertIsNone(bridge.describe(False)['framing'])

                # A Reel with generated framing but no saved edits keeps those tracks.
                tl._tracks[2] = ('SC · Framing', True, [])
                tl._tracks[3] = ('Social Clipper', True, [])
                self.assertIsNone(bridge.describe(False)['framing'])
                for cuts, framing_on in (([], True), ([[0, .4]], False)):
                    proj.SetCurrentTimeline(tl)
                    copy = tl.DuplicateTimeline('copy')
                    copy._tracks.update(tl._tracks)
                    with mock.patch.object(tl, 'DuplicateTimeline', return_value=copy):
                        bridge.apply(dict(cur, style='Framing', cuts=cuts))
                    self.assertEqual(copy.GetIsTrackEnabled('video', 2), framing_on)
                    self.assertFalse(copy.GetIsTrackEnabled('video', 3))

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(), 'requires FFmpeg')
    def test_unusable_media_reports_a_readable_error(self):
        import subprocess
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            mute, broken = root / 'mute.mp4', root / 'broken.mp4'
            subprocess.run(['/opt/homebrew/bin/ffmpeg', '-v', 'error', '-f', 'lavfi', '-i',
                            'color=s=160x90:r=30:d=1', str(mute)], check=True)
            broken.write_bytes(b'not a video')
            for path, message in ((mute, 'Choose a video file with embedded audio.'),
                                  (broken, bridge.render.MEDIA_ERROR)):
                clip = dict(path=str(path), offset=0, frames=30, fps=30, key=path.stem, marked=True)
                for lang in ('en', 'es'):
                    with self.subTest(path=path.name, lang=lang), mock.patch.object(bridge, 'ROOT', root), \
                         mock.patch.object(bridge, 'LANG', lang), \
                         mock.patch.object(bridge, 'describe', return_value=clip):
                        with self.assertRaises(ValueError) as caught:
                            bridge.load(True)
                        self.assertEqual(str(caught.exception), bridge.ES[message] if lang == 'es' else message)

    def test_describe_allows_clips_longer_than_three_minutes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            src = root / 'long.mov'
            src.write_bytes(b'src')
            frames = 25 * 60 * 30  # 25 minutes at 30 fps
            media = FakeMediaItem(src, fps=30.0, res='1920x1080')
            for marked, w, h, marks in (
                (True, 1920, 1080, {'video': {'in': 0, 'out': frames - 1}}),
                (False, 1080, 1920, {}),
            ):
                with self.subTest(marked=marked):
                    tl = FakeTimeline('long', 'Long', fps='30', w=w, h=h, marks=marks,
                                      clips=[FakeClip(0, frames, 0, frames, media)])
                    proj = FakeProject([tl])
                    with mock.patch.object(bridge, 'p', proj, create=True), \
                         mock.patch.object(bridge, 't', tl, create=True):
                        cur = bridge.describe(marked=marked)
                    self.assertEqual(cur['frames'], frames)
                    self.assertEqual(cur['fps'], 30.0)

    def test_several_clips_are_rendered_once_and_saved_from_that_file(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for name in ('a.mov', 'b.mov'): (root / name).write_bytes(b'src')
            a, b = FakeMediaItem(root / 'a.mov'), FakeMediaItem(root / 'b.mov')
            edited = [FakeClip(100, 48, 0, 48, a), FakeClip(148, 48, 200, 248, b)]
            tl = FakeTimeline('ep', 'Episode', w=1920, h=1080, start=100, marks={'video': {'in': 24, 'out': 71}}, clips=edited)
            proj = FakeProject([tl])
            pool = FakePool(proj)
            pool.CreateEmptyTimeline = lambda name: FakeTimeline('reel', name, clips=[])
            store = root / 'Ranges'
            store.mkdir()
            file = store / ('Range-' + '0a' * 10 + '.mov')

            def rendered(_bridge, frames, fps, w, h):
                self.assertEqual((frames, fps, w, h), (48, 24.0, 1920, 1080))
                file.write_bytes(b'range')
                return file
            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'r', mock.Mock(SCALE_FILL=1)), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', pool, create=True), \
                 mock.patch.object(bridge.render, 'render_range', side_effect=rendered) as render_range:
                # The app sends the description back as JSON.
                cur = json.loads(json.dumps(bridge.describe(True)))
                self.assertEqual((cur['path'], cur['offset'], cur['start'], cur['frames']), (str(file), 0, 0, 48))
                self.assertEqual((cur['w'], cur['h']), (1080, 1920))
                self.assertEqual(cur['range']['edits'], [24])
                self.assertEqual(bridge.current(cur)['key'], cur['key'])

                # Any change to the edit after loading is refused, also in a second track.
                tl._tracks[2] = ('Video 2', True, [FakeClip(130, 10)])
                with self.assertRaisesRegex(ValueError, 'marks changed'): bridge.apply(dict(cur, cuts=[[0, .5]]))
                del tl._tracks[2]
                with mock.patch.object(edited[1], '_source_start', 210), \
                     self.assertRaisesRegex(ValueError, 'marks changed'): bridge.current(cur)
                for bad in (None, {}, dict(cur['range'], file='../a.mov'), dict(cur['range'], file=None)):
                    with self.assertRaisesRegex(ValueError, 'marks changed'): bridge.current(dict(cur, range=bad))

                placed = []
                append = pool.AppendToTimeline
                pool.AppendToTimeline = lambda specs: placed.extend(specs) or append(specs)
                create = pool.CreateEmptyTimeline
                def with_audio(name):
                    new = create(name)
                    new._start, new._audio = 0, {1: [FakeClip(0, 48)]}
                    return new
                pool.CreateEmptyTimeline = with_audio
                bridge.apply(dict(cur, cuts=[[0, .5], [20, .4]], edits={'v': 5}))
                self.assertEqual({s['mediaPoolItem'].GetClipProperty('File Path') for s in placed}, {str(root / file.name)})
                self.assertEqual([(s['startFrame'], s['endFrame']) for s in placed], [(0, 48), (0, 20), (20, 48)])
                # Linked media leaves the disposable folder.
                self.assertTrue((root / file.name).is_file())
                self.assertFalse(file.exists())
                render_range.assert_called_once()

                # The Reel reopens with the same draft.
                reel = FakeTimeline('reel', 'Reel', clips=[FakeClip(0, 48, 0, 48, FakeMediaItem(root / file.name))])
                with mock.patch.object(bridge, 't', reel):
                    again = bridge.describe(None)
                self.assertEqual((again['key'], again['range'], again['marked']), (cur['key'], None, False))

    def test_failed_save_never_deletes_range_media(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            media = root / ('Range-' + '0b' * 10 + '.mov')
            media.write_bytes(b'range')
            tl = FakeTimeline('ep', 'Episode', w=1920, h=1080, marks={'video': {'in': 0, 'out': 47}},
                              clips=[FakeClip(0, 24), FakeClip(24, 24)])
            proj = FakeProject([tl])
            pool = FakePool(proj)
            pool.CreateEmptyTimeline = lambda name: FakeTimeline('reel', name, clips=[])
            with mock.patch.object(bridge, 'ROOT', root), \
                 mock.patch.object(bridge, 'r', mock.Mock(SCALE_FILL=1)), \
                 mock.patch.object(bridge, 'p', proj, create=True), \
                 mock.patch.object(bridge, 't', tl, create=True), \
                 mock.patch.object(bridge, 'pool', pool, create=True), \
                 mock.patch.object(bridge.render, 'render_range', return_value=media):
                cur = bridge.describe(True)
                with self.assertRaises(ValueError): bridge.apply(dict(cur, cuts=[[0, .5]]))  # No audio in the double.
            self.assertEqual((len(pool.deleted), pool.deleted_clips), (1, []))
            self.assertTrue(media.is_file())

    def test_describe_renders_only_what_a_single_file_cannot_show(self):
        with tempfile.TemporaryDirectory() as folder:
            src = Path(folder) / 'a.mov'
            src.write_bytes(b'src')
            item = FakeMediaItem(src)
            whole = lambda: FakeClip(0, 100, 0, 100, item)
            marks = {'video': {'in': 10, 'out': 49}}
            cases = dict(
                plain=([whole()], None, False),
                cut_at_out_point=([FakeClip(0, 50, 0, 50, item), FakeClip(50, 50, 50, 100, item)], None, False),
                cut_one_frame_earlier=([FakeClip(0, 49, 0, 49, item), FakeClip(49, 51, 49, 100, item)], None, True),
                gap=([FakeClip(0, 30, 0, 30, item)], None, True),
                title=([whole()], ('Video 2', True, [FakeClip(20, 10)]), True),
                disabled_title=([whole()], ('Video 2', False, [FakeClip(20, 10)]), False),
                double_speed=([FakeClip(0, 100, 0, 200, item)], None, True),
                compound=([FakeClip(0, 100, 0, 100, FakeMediaItem(''))], None, True),
                captions_over_plain=([whole()], ('Social Clipper', True, [FakeClip(0, 100)]), False))
            for name, (clips, extra, renders) in cases.items():
                with self.subTest(name=name):
                    tl = FakeTimeline('ep', 'Episode', w=1920, h=1080, marks=marks, clips=clips)
                    if extra: tl._tracks[2] = extra
                    with mock.patch.object(bridge, 'p', FakeProject([tl]), create=True), \
                         mock.patch.object(bridge, 't', tl, create=True), \
                         mock.patch.object(bridge.render, 'render_range', return_value=src) as render_range:
                        cur = bridge.describe(True)
                    self.assertEqual((render_range.called, bool(cur['range'])), (renders, renders))

            missing = FakeClip(0, 100, 0, 100, FakeMediaItem(Path(folder) / 'gone.mov'))
            overlaid = ('Social Clipper', True, [FakeClip(0, 100)])
            two = [FakeClip(0, 30, 0, 30, item), FakeClip(30, 70, 0, 70, item)]
            for message, clips, extra, w, h, m in (
                ('no enabled video', [FakeClip(60, 40, 0, 40, item)], None, 1920, 1080, marks),
                ('could not locate', [missing], None, 1920, 1080, marks),
                ('Disable the Social Clipper tracks', two, overlaid, 1920, 1080, marks),
                ('several clips', two, None, 1080, 1920, {}),
            ):
                with self.subTest(message=message):
                    tl = FakeTimeline('ep', 'Episode', w=w, h=h, marks=m, clips=clips)
                    if extra: tl._tracks[2] = extra
                    with mock.patch.object(bridge, 'p', FakeProject([tl]), create=True), \
                         mock.patch.object(bridge, 't', tl, create=True), \
                         mock.patch.object(bridge.render, 'render_range') as render_range, \
                         self.assertRaisesRegex(ValueError, message):
                        bridge.describe(None)
                    render_range.assert_not_called()



class MediaFolder:
    def __init__(self, clips, folders=()): self.clips, self.folders = clips, list(folders)
    def GetClipList(self): return self.clips
    def GetSubFolderList(self): return self.folders


class MediaTests(unittest.TestCase):
    """Which of the app's movies the open project uses. Every folder here is temporary."""
    CAPTIONS, OTHER, RANGE = 'Captions-0A1B2C3D.mov', 'Captions-FFFFFFFF.mov', 'Range-' + '0a' * 10 + '.mov'

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        for size, name in enumerate((self.CAPTIONS, self.OTHER, self.RANGE), 1): (self.root / name).write_bytes(b'x' * size)
        (self.root / 'holiday.mov').write_bytes(b'x')
        patch = mock.patch.object(bridge, 'ROOT', self.root)
        patch.start()
        self.addCleanup(patch.stop)

    def media(self, name, usage='0'):
        item = FakeMediaItem(self.root / name)
        item._props['Usage'] = usage
        return item

    def open(self, uid, timelines, pool=()):
        """Open a project whose timelines are {name: clips}."""
        items = [FakeTimeline(name, name, clips=clips) for name, clips in timelines.items()]
        proj = FakeProject(items or [None])
        proj._timelines = items
        proj.GetUniqueId, proj.GetName = lambda: uid, lambda: uid.title()
        proj.SetCurrentTimeline = mock.Mock(side_effect=AssertionError('The scan must not switch timelines'))
        media = mock.Mock(spec=['GetRootFolder'])
        media.GetRootFolder.return_value = MediaFolder([], [MediaFolder(list(pool))])
        for name, value in (('p', proj), ('pool', media)):
            patch = mock.patch.object(bridge, name, value, create=True)
            patch.start()
            self.addCleanup(patch.stop)
        return proj

    def states(self, connect=None, **args):
        with mock.patch.object(bridge, 'connect', side_effect=connect):
            self.report = bridge.media_report(args)
        return {f['name']: f['state'] for f in self.report['files']}

    def test_projects_are_tracked_separately_until_none_uses_a_file(self):
        shared, captions = self.media(self.RANGE), self.media(self.CAPTIONS)
        reel = [FakeClip(0, 48, item=shared), FakeClip(0, 48, item=captions)]
        self.open('one', {'Reel': reel, 'Reel copy': reel}, [shared, captions])
        self.assertEqual(self.states(), {self.CAPTIONS: 'used', self.OTHER: 'unknown', self.RANGE: 'used'})
        self.assertEqual(self.report['project'], 'One')
        self.assertEqual([f['size'] for f in self.report['files']], [3, 2, 1])
        self.assertEqual(self.report['files'][0]['uses'][0]['timelines'], ['Reel', 'Reel copy'])

        # Another project shares the render. Opening it says nothing about the first.
        self.open('two', {'Short': [FakeClip(0, 48, item=shared)]}, [shared])
        self.assertEqual(self.states()[self.CAPTIONS], 'used')
        self.assertEqual([u['project'] for f in self.report['files'] if f['name'] == self.RANGE for u in f['uses']], ['One', 'Two'])

        # Deleting a Reel leaves its movies in the media pool, unused.
        self.open('one', {}, [shared, captions])
        self.assertEqual(self.states(), {self.CAPTIONS: 'unused', self.OTHER: 'unknown', self.RANGE: 'used'})
        self.open('two', {'Short': []}, [shared])
        self.assertEqual(self.states()[self.RANGE], 'unused')
        # The clip open in the app still needs its render.
        self.assertEqual(self.states(open=self.RANGE)[self.RANGE], 'used')
        self.open('two', {'Short': [FakeClip(0, 48, item=shared)]}, [shared])
        self.assertEqual(self.states()[self.RANGE], 'used')

    def test_compound_clips_audio_and_missing_pool_items_count_as_uses(self):
        nested, gone = self.media(self.CAPTIONS, usage='1'), FakeClip(0, 48)
        gone.GetName = lambda: self.OTHER
        proj = self.open('one', {'Reel': [gone]}, [nested])
        proj.GetTimelineByIndex(1)._audio = {1: [FakeClip(0, 48, item=self.media(self.RANGE))]}
        self.assertEqual(set(self.states().values()), {'used'})

    def test_failed_reads_change_no_records(self):
        item = self.media(self.CAPTIONS)
        proj = self.open('one', {'Reel': [FakeClip(0, 48, item=item)]}, [item])
        self.states()
        saved = (self.root / 'media.json').read_text()
        proj.GetTimelineByIndex(1).GetItemListInTrack = lambda *_: None
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(self.states()[self.CAPTIONS], 'used')
        self.assertIsNone(self.report['project'])
        self.assertEqual((self.root / 'media.json').read_text(), saved)
        # Without Resolve the last records are shown, but nothing counts as checked.
        with mock.patch.object(bridge, 'p', None):
            self.assertEqual(self.states(connect=ValueError('Open Resolve'))[self.CAPTIONS], 'used')
        self.assertIsNone(self.report['project'])

    def test_damaged_records_make_files_unknown(self):
        self.open('one', {}, [])
        good = dict(projectId='two', project='Two', used=False, timelines=[], checked='2026-01-01')
        for text in ('', '{', '[]', '{"%s": 1}' % self.CAPTIONS, json.dumps({self.CAPTIONS: {'usedBy': []}}),
                     json.dumps({self.CAPTIONS: {'usedBy': [good, dict(good, used='yes')]}}),
                     json.dumps({self.CAPTIONS: {'usedBy': [good, dict(good, timelines=None)]}})):
            with self.subTest(text=text):
                (self.root / 'media.json').write_text(text)
                self.assertEqual(self.states()[self.CAPTIONS], 'unknown')
        (self.root / 'media.json').write_text(json.dumps({self.CAPTIONS: {'usedBy': [good]}}))
        self.assertEqual(self.states()[self.CAPTIONS], 'unused')

    def test_tracking_problems_do_not_fail_a_finished_save(self):
        out = io.StringIO()
        with mock.patch.object(bridge, 'track_media', side_effect=RuntimeError('scan failed')) as track, \
             contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
            track.side_effect = lambda: (self.assertEqual(json.loads(out.getvalue()), {'name': 'Reel'}), 1 / 0)
            bridge.reply({'name': 'Reel'}, track=True)
            bridge.reply({}, track=False)
        track.assert_called_once()

    def test_loading_reports_the_render_that_the_clip_uses(self):
        for name, expected in ((self.RANGE, self.RANGE), ('camera.mov', None)):
            cache = self.root / 'Drafts' / 'k'
            cache.mkdir(parents=True, exist_ok=True)
            (cache / 'preview-v4.mp4').write_bytes(b'x' * 2048)
            (cache / 'words.json').write_text('[[0, 1, "Hi"]]')
            with mock.patch.object(bridge, 'describe', return_value=dict(key='k', path=str(self.root / name), marked=True)), \
                 mock.patch.object(bridge.framing, 'analyze', return_value={}):
                loaded = bridge.load(True)
            self.assertEqual(loaded.get('render'), expected)
            self.assertNotIn('path', loaded)


if __name__ == '__main__':
    unittest.main()
