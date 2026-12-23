import json, os, tempfile, unittest
from pathlib import Path
from unittest import mock
import framing
from framing import align_panel_cuts, analyze, detect, panel_changes

def samples(sides):
    return [[[x,.02+(.04 if i%2 and j==s else 0),.12,.1]
            for j,x in enumerate((.31,.69))] for i,s in enumerate(sides)]

def fake_helper(folder, output):
    """A face helper that prints output and counts its runs in the file runs."""
    folder = Path(folder)
    (folder/'reply').write_bytes(output)
    helper = folder/'faces'
    helper.write_text(f'#!/bin/sh\necho >> "{folder}/runs"\ncat "{folder}/reply"\n')
    helper.chmod(0o755)
    return mock.patch('framing.HELPER', helper)

class FramingTests(unittest.TestCase):
    def test_panel_alignment_requires_an_isolated_switch(self):
        for live, expected in ((True, 30), (False, 48)):
            with self.subTest(live=live):
                changes = [(50, 20 if live else 0)]*60 + [(0, 900)] + [(0, 40)]*59
                plan = dict(shots=[[0,0],[30,1]], splitShots=[[0,0],[30,2],[60,1]])
                with mock.patch('framing.panel_changes', return_value=changes):
                    align_panel_cuts(plan, 'preview', 96, 24)
                self.assertEqual(plan['shots'], [[0,0],[expected,1]])
                self.assertEqual(plan['splitShots'], [[0,0],[30,2],[60,1]])

    def test_each_angle_of_a_timeline_edit_gets_its_own_seats(self):
        face = lambda x, size=.1, lips=.02: [x, lips, .12, size, .1, .3]
        wide = lambda n: [[face(.28, lips=.06 if i%2 else .02), face(.73)] for i in range(n)]
        close = [[face(.62, .2)]]*45
        words = [[0, 12, 'talk']]
        plan = detect(wide(60)+close+[[]]*30+wide(45), 360, 30.0, words, 15, edits=[120, 210, 270])
        self.assertEqual([(l['frame'], l['centers']) for l in plan['layouts']],
                         [(0, [.28, .73]), (120, [.62, .62]), (210, [.5, .5]), (270, [.28, .73])])
        for frame in (120, 210, 270): self.assertIn(frame, [s[0] for s in plan['shots']])

        # Jump cuts within one wide shot keep one seating, also when someone turns away.
        turned = [[face(.73)]]*45
        plan = detect(wide(60)+turned+wide(45), 300, 30.0, words, 15, edits=[120, 210])
        self.assertNotIn('layouts', plan)
        # A close-up at a seat's position is still a close-up.
        plan = detect(wide(60)+[[face(.73, .22)]]*45, 210, 30.0, words, 15, edits=[120])
        self.assertEqual(plan['layouts'][1]['centers'], [.73, .73])
        # Two different two-person shots are not averaged.
        plan = detect(wide(60)+[[face(.4), face(.6)]]*60, 240, 30.0, words, 15, edits=[120])
        self.assertEqual([l['centers'] for l in plan['layouts']], [[.28, .73], [.4, .6]])

    def test_framing_changes_move_to_known_edit_points(self):
        plan = dict(
            layouts=[dict(frame=0, centers=[.3, .7]), dict(frame=430, centers=[.2, .4, .8]), dict(frame=700, centers=[.3, .7])],
            shots=[[0, 0], [155, 1], [216, 0], [252, 1], [425, 0], [430, 0], [460, 1], [700, 0]],
            splitShots=[[0, 0], [430, 2]])
        framing.snap_to_edits(plan, [210, 420], 30.0)
        self.assertEqual([l['frame'] for l in plan['layouts']], [0, 420, 700])  # No edit near 700.
        self.assertEqual(plan['shots'], [[0, 0], [155, 1], [210, 0], [252, 1], [420, 0], [460, 1], [700, 0]])
        self.assertEqual(plan['splitShots'], [[0, 0], [420, 2]])
        # Two changes near one edit stay in order, and the opening shot never moves.
        plan = dict(shots=[[0, 0], [28, 1], [33, 0]], splitShots=[[0, 0]])
        framing.snap_to_edits(plan, [5, 30], 30.0)
        self.assertEqual(plan['shots'], [[0, 0], [30, 1], [33, 0]])

    def test_panel_pass_is_cached_until_the_preview_changes(self):
        with tempfile.TemporaryDirectory() as folder:
            video = Path(folder)/'preview-v4.mp4'
            video.write_bytes(b'x')
            cache = Path(folder)/'preview-v4-panels.json'
            changes = [(50,20)]*60 + [(0,900)] + [(0,40)]*59
            def align():
                plan = dict(shots=[[0,0],[30,1]], splitShots=[[0,0],[30,2],[60,1]])
                with mock.patch('framing.panel_changes', return_value=changes) as run:
                    align_panel_cuts(plan, video, 96, 24)
                return plan, run.call_count
            first, runs = align()
            self.assertEqual(runs, 1)
            self.assertEqual(align(), (first, 0))
            cache.write_text('{broken')
            self.assertEqual(align(), (first, 1))
            os.utime(cache, (1,1))
            self.assertEqual(align(), (first, 1))

    def test_split_ignores_motion_and_distant_or_ambiguous_edits(self):
        for events in ({30:(800,10)}, {30:(600,700),31:(500,600)},
                       {25:(600,600)}, {27:(700,800),33:(900,600)}):
            with self.subTest(events=events):
                changes = [events.get(i,(5,10)) for i in range(90)]
                plan = dict(shots=[[0,1]],splitShots=[[0,1],[30,2]])
                with mock.patch('framing.panel_changes',return_value=changes):
                    align_panel_cuts(plan, 'preview', 90, 30)
                self.assertEqual(plan['splitShots'], [[0,1],[30,2]])

    def test_wider_view_and_late_speakers(self):
        rows = []
        for xs, active in [([.35,.63],1), ([.17,.41,.84],2),
                           ([.17,.41,.84],1), ([.1,.33,.57,.84],3)]:
            for i in range(30):
                rows.append([[x,.06 if j==active and i%2 else .02,.12,.08]
                             for j,x in enumerate(xs)])
        plan = detect(rows,360,30,[])
        self.assertEqual([(v['frame'],v['centers']) for v in plan['layouts']],
                         [(0,[.35,.63]),(90,[.17,.41,.84]),(270,[.1,.33,.57,.84])])
        self.assertEqual([s for _,s in plan['shots']], [1,3,1,4])
        self.assertEqual(plan['shots'],plan['splitShots'])
        with mock.patch('framing.panel_changes') as changes:
            align_panel_cuts(plan,'preview',360,30)
            changes.assert_not_called()

    def test_face_missed_at_first_does_not_split_a_continuous_shot(self):
        # The seats barely move, so the third face belongs to the same shot. It decides nothing before it is seen.
        rows = [[[x+(.02 if i>=15 else 0),.06 if x==.39 and i%2 else .02,.12,.08] for x in ((.17,.39,.86) if i>=15 else (.39,.86))]
                for i in range(90)]
        plan = detect(rows,180,30,[],15)
        self.assertEqual([(v['frame'],v['centers']) for v in plan['layouts']], [(0,[.19,.41,.88])])
        self.assertEqual(plan['shots'], [[0,1]])

    def test_panel_alignment_accepts_a_moderate_jump_from_a_still_picture(self):
        # Measured in an interview that holds a still picture of whoever is listening.
        for jump, expected in ((610, 161), (582, 161), (300, 143)):
            with self.subTest(jump=jump):
                changes = [(9, 0)]*135 + [(0, 0)]*26 + [(0, jump)] + [(0, 60)]*100
                plan = dict(shots=[[0,0],[143,1]], splitShots=[[0,0]])
                with mock.patch('framing.panel_changes', return_value=changes):
                    align_panel_cuts(plan, 'preview', len(changes), 30)
                self.assertEqual(plan['shots'], [[0,0],[expected,1]])

    def test_transient_third_face_does_not_change_layout(self):
        rows = samples([0]*60)
        for row in rows[20:24]:
            row.append([.5,.1,.2,.08])
        self.assertNotIn('layouts',detect(rows,180,30,[]))

    def test_change_near_sentence(self):
        plan=detect(samples([1]*60+[0]*80),336,24,[[0,5,'Okay.'],[5.2,14,'Yes']])
        self.assertEqual(plan['shots'],[[0,1],[125,0]])
        self.assertEqual(plan['centers'],[.31,.69])
    def test_reaction(self):
        self.assertEqual(detect(samples([0]*55+[1]*4+[0]*55),274,24,[[0,12,'Hi']])['shots'],[[0,0]])
    def test_no_faces(self):
        self.assertFalse(detect([[]]*50,120,24,[])['reliable'])
    def test_both_sides(self):
        plan=detect(samples([0]*40+[1]*40+[0]*40),288,24,[[0,12,'Hello']])
        self.assertEqual([x[1] for x in plan['shots']],[0,1,0])
    def test_empty_seat(self):
        for rate, count, frames in ((10.0, 25, 60), (15.0, 30, 48)):
            with self.subTest(sample_rate=rate):
                plan=detect([[[.7,.1,.2,.08]]]*count,frames,24,[[0,2,'Hi']],sample_rate=rate)
                self.assertEqual(plan['coverage'],[[0,frames,1]])
    def test_short_missed_faces(self):
        self.assertEqual(detect([[[.3,.1,.2,.08]]]*8,20,24,[])['coverage'],[])
    def test_short_turn_at_boundary(self):
        # 15 Hz: 3s left, 0.9s right at sentence boundary, 3s left
        sides=[0]*45+[1]*14+[0]*46
        words=[[0.0,2.8,'Cafecito.'],[3.0,3.85,'Vinito.'],[4.0,7.0,'Seguimos.']]
        plan=detect(samples(sides),168,24,words,sample_rate=15.0)
        self.assertEqual([x[1] for x in plan['shots']],[0,1,0])
        self.assertAlmostEqual(plan['shots'][1][0]/24,3.0,delta=0.15)
        self.assertAlmostEqual(plan['shots'][2][0]/24,4.0,delta=0.15)
    def test_audio_rescues_ambiguous_visual(self):
        # 15 Hz: 2s clear L, 2s clear R, then 2s visually ambiguous where audio matches L
        sides=[0]*30+[1]*30+[0]*30
        rows=samples(sides)
        for i in range(60,90):
            rows[i]=[[.31,.02,.12,.1],[.69,.02,.12,.1]]
        audio=([[-1.0]+[-2.0]*12]*30) + ([[-1.0]+[2.0]*12]*30) + ([[-1.0]+[-2.0]*12]*30)
        words=[[0.0,1.9,'Uno.'],[2.0,3.9,'Dos.'],[4.0,5.9,'Tres.']]
        plan=detect(rows,144,24,words,sample_rate=15.0,audio=audio)
        self.assertEqual([x[1] for x in plan['shots']],[0,1,0])
    def test_split_screen_suggestion_when_both_active(self):
        # 15 Hz: 2s Left only, 2s both talking simultaneously, 2s Right only
        rows=[]
        for i in range(90):
            l_open=.02+(.04 if i%2 and i<60 else 0)
            r_open=.02+(.04 if i%2 and i>=30 else 0)
            rows.append([[.31,l_open,.12,.1],[.69,r_open,.12,.1]])
        words=[[0.0,1.9,'Uno.'],[2.0,3.9,'Juntas.'],[4.0,5.9,'Dos.']]
        plan=detect(rows,144,24,words,sample_rate=15.0)
        self.assertIn(2,[s[1] for s in plan['splitShots']])
        self.assertNotIn(2,[s[1] for s in plan['shots']])
    def test_face_vertical_centers_extracted(self):
        rows=[[[.31,.02,.12,.1,.30,.24],[.69,.02,.12,.1,.30,.31]]]*20
        plan=detect(rows,48,24,[[0,2,'Hi']],sample_rate=15.0)
        self.assertEqual(plan['faceY'],[0.24,0.31])
    def test_short_interjection_does_not_get_stuck(self):
        # 15 Hz: 5s left, 0.47s right interjection (< 0.6s min_shot), 10s left
        sides=[0]*75+[1]*7+[0]*150
        words=[[0.0,4.8,'Hablamos.'],[5.0,5.4,'Sí.'],[5.5,15.0,'Seguimos hablando.']]
        plan=detect(samples(sides),360,24,words,sample_rate=15.0)
        self.assertEqual(plan['shots'],[[0,0]])
    def test_early_first_cut_flips_initial_speaker(self):
        # 15 Hz: 0.4s left (< 0.6s min_shot), then 10s right
        sides=[0]*6+[1]*150
        words=[[0.0,0.35,'Eh.'],[0.45,10.0,'Ahora hablo yo todo el rato.']]
        plan=detect(samples(sides),240,24,words,sample_rate=15.0)
        self.assertEqual(plan['shots'],[[0,1]])
    def test_cuts_never_share_a_frame_after_snapping_to_edits(self):
        import random
        rng = random.Random(1)
        for _ in range(4000):
            frames = sorted(rng.sample(range(1, 300), rng.randint(2, 12)))
            edits = sorted(rng.sample(range(1, 300), rng.randint(1, 5)))
            plan = dict(shots=[[0, 0]] + [[f, i % 2] for i, f in enumerate(frames)], splitShots=[[0, 0]])
            before = json.dumps(plan)
            framing.snap_to_edits(plan, edits, 30.0)
            cuts = [s[0] for s in plan['shots']]
            self.assertTrue(all(a < b for a, b in zip(cuts, cuts[1:])), (before, edits, cuts))
    def test_corrupt_motion_cache_is_regenerated(self):
        for bad in ('{truncated', '{"faces": null}', '{"faces": [], "rate": 0}', '{"faces": [[[0.2]]]}', '{"faces": [[]], "audio": [[]]}'):
            with self.subTest(bad=bad), tempfile.TemporaryDirectory() as folder:
                video=Path(folder)/'preview-v2.mp4'
                video.write_bytes(b'fake')
                cache=video.with_name('motion-v3.json')
                cache.write_text(bad)
                payload=json.dumps({'rate':15.0,'faces':samples([0]*30),'audio':[]}).encode()
                with fake_helper(folder,payload):
                    plan=analyze(video,{'frames':48,'fps':24,'words':[[0,2,'Hola']]},framing.start_faces(video))
                    self.assertIsNone(framing.start_faces(video))
                self.assertEqual((Path(folder)/'runs').read_text().count('\n'),1)
                self.assertEqual(plan['shots'],[[0,0]])
                self.assertEqual(json.loads(cache.read_text())['rate'],15.0)

    def test_long_clip_scales_analyze_timeout_and_streams_panel_changes(self):
        with tempfile.TemporaryDirectory() as folder:
            video = Path(folder) / 'long.mp4'
            video.write_bytes(b'fake')
            payload = json.dumps({'rate': 15.0, 'faces': samples([0]*30), 'audio': []}).encode()
            with fake_helper(folder, payload), mock.patch('framing.FaceJob.result', return_value=payload) as result:
                analyze(video, {'frames': 25 * 60 * 30, 'fps': 30.0, 'words': [[0, 2, 'Hola']]})
            self.assertGreaterEqual(result.call_args.args[0], 3000)

        panel = 80 * 90
        frame1 = bytes([20]) * panel + bytes([0]) * panel
        frame2 = bytes([0]) * panel + bytes([20]) * panel
        import io
        class FakeProc:
            def __init__(self, data):
                self.stdout = io.BytesIO(data)
                self.returncode = 0
            def __enter__(self): return self
            def __exit__(self, *a): pass
            def poll(self): return self.returncode
            def wait(self, timeout=None): return self.returncode
            def kill(self): pass
        with mock.patch('framing.subprocess.Popen', return_value=FakeProc(frame1 + frame2)):
            pairs = panel_changes('preview.mp4', duration=1500.0)
        self.assertEqual(pairs, [(0, 0), (64 * 90, 0), (0, 64 * 90)])
