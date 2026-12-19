"""Generate a two-up edit where the idle camera holds its last frame."""
import json
import math
import subprocess
import sys
from pathlib import Path

import bridge
import framing

root = bridge.ROOT = Path(sys.argv[1])
source = root/'source.mp4'
# A travelling wave on just one side at a time. Both panels remain visible.
wave = bytes(round(128 + 80*math.sin(x*math.pi/20)) for x in range(160))
still = bytes([128])*80
video = bytearray()
for i in range(120):
    x = (2*i) % 80
    moving = wave[x:x+80]
    if i < 60:
        left, right = moving, still
    else:
        right = moving  # Keep the last left frame.
    video.extend((left+right)*90)
subprocess.run(['/opt/homebrew/bin/ffmpeg','-v','error','-f','rawvideo','-pix_fmt','gray',
                '-s','160x90','-r','30','-i','-', '-f','lavfi','-i','anullsrc',
                '-shortest','-pix_fmt','yuv420p','-c:v','libx264','-c:a','aac',source],
               input=video, check=True)

bridge.describe = lambda marked: dict(path=str(source),offset=0,marked=True,key='held',
    id=['test','held'],name='Held camera',frames=120,fps=30.,w=1080,h=1920,pan=0)
bridge.transcribe = lambda video: [[0,1,'One.'],[1.2,3.8,'Two.']]
# Simulate a change in lip activity at the early sentence boundary.
cache = root/'Drafts'/'held'
cache.mkdir(parents=True)
faces = [[[x,.06 if i%2 and side == int(i>=18) else .02,.12,.1]
          for side,x in enumerate((.25,.75))] for i in range(60)]
(cache/'motion-v3.json').write_text(json.dumps(dict(rate=15,faces=faces,audio=[])))
clip = bridge.load(True)
assert clip['previousCuts']['shots'] == [[0,0],[36,1]], clip
assert clip['shots'] == clip['splitShots'] == [[0,0],[60,1]], clip
(root/'clip.json').write_text(json.dumps(clip))

# A jump cut in the source one frame before a split and three after its end
# must not leave a brief view of the new take with the previous framing.
edited = root/'edited.mp4'
subprocess.run(['/opt/homebrew/bin/ffmpeg','-v','error','-f','lavfi',
                '-i','color=gray:s=160x90:r=30:d=4',
                '-vf',"drawbox=c=white:t=fill:enable='between(n,30,89)'",
                '-c:v','libx264',edited], check=True)
plan = dict(shots=[[0,1]],splitShots=[[0,1],[31,2],[87,0]])
framing.align_panel_cuts(plan,edited,120,30)
assert plan['splitShots'] == [[0,1],[30,2],[90,0]], plan
assert plan['shots'] == [[0,1]]
print('PASS automatic split entry and exit aligned to source edits')
