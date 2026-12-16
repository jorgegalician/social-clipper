import unittest
from framing import detect

def samples(sides):
    return [[[x,.02+(.04 if i%2 and j==s else 0),.12,.1]
            for j,x in enumerate((.31,.69))] for i,s in enumerate(sides)]

class FramingTests(unittest.TestCase):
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
        plan=detect([[[.7,.1,.2,.08]]]*25,60,24,[[0,2,'Hi']])
        self.assertEqual(plan['coverage'],[[0,60,1]])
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
    def test_empty_seat_15hz(self):
        plan=detect([[[.7,.1,.2,.08]]]*30,48,24,[[0,2,'Hi']],sample_rate=15.0)
        self.assertEqual(plan['coverage'],[[0,48,1]])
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
