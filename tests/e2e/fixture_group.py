"""Two hosts move left as a third speaker enters the wider view."""
import json
from pathlib import Path
import subprocess
import sys

import bridge

root = bridge.ROOT = Path(sys.argv[1])
source = root / 'source.mp4'
# The second host stays green across the camera edit. A stale crop shows black.
filters = [
    "drawbox=x=240:y=0:w=96:h=540:c=red:t=fill:enable='lt(n,60)'",
    "drawbox=x=576:y=0:w=96:h=540:c=lime:t=fill:enable='lt(n,60)'",
    "drawbox=x=96:y=0:w=96:h=540:c=red:t=fill:enable='gte(n,60)'",
    "drawbox=x=336:y=0:w=96:h=540:c=lime:t=fill:enable='gte(n,60)'",
    "drawbox=x=768:y=0:w=96:h=540:c=blue:t=fill:enable='gte(n,60)'",
]
subprocess.run(['/opt/homebrew/bin/ffmpeg','-v','error','-f','lavfi',
                '-i','color=black:s=960x540:r=30:d=6','-f','lavfi','-i','anullsrc',
                '-vf',','.join(filters),'-shortest','-c:v','libx264','-c:a','aac',source],
               check=True)
bridge.describe = lambda marked: dict(path=str(source), offset=0, marked=True,key='group',
    id=['test','group'],name='Group',frames=180,fps=30.,w=1080,h=1920,pan=0)
bridge.transcribe = lambda video: [[0,4,'Host.'],[4,6,'Guest.']]
cache = root/'Drafts'/'group'
cache.mkdir(parents=True)
rows = []
for i in range(90):
    centers = [.30,.65] if i < 30 else [.15,.40,.85]
    active = 1 if i < 60 else 2
    rows.append([[x,.06 if i%2 and j==active else .02,.12,.08] for j,x in enumerate(centers)])
(cache/'motion-v3.json').write_text(json.dumps(dict(rate=15,faces=rows,audio=[])))
clip = bridge.load(True)
assert [s for _,s in clip['shots']] == [1,1,3], clip
assert all(bridge.valid_cut([v['frame'],x]) for v in clip['layouts'] for x in v['centers'])
(root/'clip.json').write_text(json.dumps(clip))
