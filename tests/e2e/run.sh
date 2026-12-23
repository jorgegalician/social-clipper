#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export PYTHONPATH="$PWD/src/bridge"
case "${1:-}" in
  ""|--self-test|--resolve) ;;
  *) echo "Usage: bash tests/e2e/run.sh [--self-test|--resolve]" >&2; exit 2 ;;
esac
if [ "${1:-}" = --resolve ]; then
  python3 tests/e2e/check_resolve.py --preflight
fi
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
echo "==> Building a temporary self-contained app"
if ! BUILD_DIR="$tmp" bash scripts/build.sh >"$tmp/build.log" 2>&1; then
  cat "$tmp/build.log" >&2
  exit 1
fi
resources="$tmp/Social Clipper.app/Contents/Resources"
page="$resources/studio.html"
fonts="$resources/Fonts"
ln -s "$resources/runtime" "$tmp/runtime"
# Serialize audible/GUI verification across concurrent invocations so parallel
# test runs cannot capture each other's tones or occlude each other's windows.
exec 9>/tmp/social-clipper-playback.lock
python3 -c 'import fcntl; fcntl.flock(0, fcntl.LOCK_EX)' <&9
echo "==> WKWebView playback (brief audible tones, no microphone)"
swiftc -D VERIFICATION src/app/*.swift tests/e2e/Probe.swift -module-cache-path /tmp/social-clipper-cache -o "$tmp/probe"
cp "$page" "$tmp/"
cp -R "$fonts" "$tmp/"
/opt/homebrew/bin/ffmpeg -nostdin -loglevel error -f lavfi -i testsrc2=s=960x540:r=30:d=6 \
  -f lavfi -i 'aevalsrc=0.035*sin(2*PI*if(lt(t\,3)\,500\,1000)*t):s=48000:d=6' \
  -vf 'drawbox=x=0:y=0:w=480:h=490:c=red:t=fill,drawbox=x=480:y=0:w=480:h=490:c=blue:t=fill,drawbox=x=280:y=0:w=16:h=490:c=white:t=fill,drawbox=x=664:y=0:w=16:h=490:c=white:t=fill' \
  -c:v libx264 -preset ultrafast -c:a aac "$tmp/source.mp4"
# Feed deterministic mouth movement into the production speaker selector.
(
cd "$resources"
PATH=/usr/bin:/bin PYTHONHOME=/missing PYTHONPATH=/missing runtime/bin/python3 -E -s -S -B - "$tmp" <<'PY'
import json, sys
from pathlib import Path
import bridge
import subprocess
runtime = Path.cwd() / 'runtime'
assert Path(sys.prefix) == runtime and Path(sys.exec_prefix) == runtime, sys.path
assert all(Path(entry).is_relative_to(runtime) for entry in sys.path if entry), sys.path
for name in ('ffmpeg', 'ffprobe'):
    assert Path(bridge.media_tool(name)) == runtime / 'bin' / name
root = bridge.ROOT = Path(sys.argv[1])
bridge.describe = lambda marked: dict(path=str(root/'source.mp4'), offset=0, marked=True,
    key='abc', id=['test','clip'], name='Test', frames=180, fps=30.0, w=1080, h=1920, pan=0)
bridge.transcribe = lambda video: [[0,1,'Red'],[1,1.9,'Blue.'],[2,2.1,'Next.'],[4,5,'Finish']]
rows = []
for i in range(90):
    left = .06 if i%2 and (i<30 or i>=60) else .02
    right = .06 if i%2 and i>=30 else .02
    rows.append([[.3,left,.12,.1],[.7,right,.12,.1]])
bridge.framing.analyze = lambda video,d,faces: bridge.framing.detect(rows,d['frames'],d['fps'],d['words'],15)
clip = bridge.load(True)
(root/'clip.json').write_text(json.dumps(clip))
subprocess.run([bridge.media_tool('ffprobe'), '-v', 'error', clip['video']], check=True)
print('PASS bundled Python, preview encode and FFprobe with system-only PATH')
PY
)
"$tmp/probe" "$tmp" edit
if [ "${1:-}" = --self-test ]; then
  # Each broken copy below starts from this finished draft.
  mkdir "$tmp/after-edit"
  cp -R "$tmp/Drafts" "$tmp/Fonts" "$tmp/config.json" "$tmp/clip.json" "$tmp/source.mp4" "$tmp/studio.html" "$tmp/after-edit/"
fi
"$tmp/probe" "$tmp" restore
python3 tests/e2e/check_media.py "$tmp"
"$tmp/probe" "$tmp" quit
grep -rFq 'Saved on quit' "$tmp/Drafts" || { echo "FAIL: quitting lost the last edit" >&2; exit 1; }
echo "PASS quitting saves the last edit"

mkdir "$tmp/group"
cp "$page" "$tmp/group/"
cp -R "$fonts" "$tmp/group/"
python3 tests/e2e/fixture_group.py "$tmp/group"
"$tmp/probe" "$tmp/group" group
"$tmp/probe" "$tmp/group" group-restore

mkdir "$tmp/held"
cp "$page" "$tmp/held/"
cp -R "$fonts" "$tmp/held/"
python3 tests/e2e/fixture_held_camera.py "$tmp/held"
"$tmp/probe" "$tmp/held" cadence

# Require the expected failure, not just a nonzero exit from the probe.
expect_failure() {
  local passed=0
  "$tmp/probe" "${3:-$tmp}" "${2:-negative}" >"$tmp/result" 2>&1 && passed=1
  # macOS dropping the capture says nothing about the copy. Ask once more.
  if grep -Fq 'application connection being interrupted' "$tmp/result"; then
    echo "NOTE: macOS interrupted the capture, repeating: $1"
    sleep 2
    passed=0
    "$tmp/probe" "${3:-$tmp}" "${2:-negative}" >"$tmp/result" 2>&1 && passed=1
  fi
  if [ "$passed" = 1 ] || ! grep -Fq "$1" "$tmp/result"; then
    cat "$tmp/result" >&2
    echo "FAIL: expected rejection for $1" >&2
    exit 1
  fi
  echo "PASS: deliberately broken copy rejected ($1)"
  tail -n 2 "$tmp/result"
}

if [ "${1:-}" = --self-test ]; then
  sed 's/source.connect(gain).connect/gain.connect/' "$page" >"$tmp/studio.html"
  expect_failure 'start: missing or wrong audio'
  sed 's/await activeV.play()/await activeV.play();setTimeout(()=>{const c=new AudioContext(),b=c.createBuffer(1,48,48000),d=b.getChannelData(0);d[10]=0.05;d[11]=-0.05;const s=c.createBufferSource();s.buffer=b;s.connect(c.destination);s.start();setTimeout(()=>c.close(),200)},400)/' "$page" >"$tmp/studio.html"
  expect_failure 'start: audio pops/clicks'
  sed 's/ctx.drawImage(activeV,/void (activeV,/' "$page" >"$tmp/studio.html"
  expect_failure 'start: video stalled or choppy'
  sed 's/  await activeV.play()/  await new Promise(r=>setTimeout(r,700));await activeV.play()/' "$page" >"$tmp/studio.html"
  expect_failure 'start: slow start'
  sed 's/if(resumeAfterScrub){playFrom(playhead)}/if(resumeAfterScrub){seekVideo(playhead)}/' "$page" >"$tmp/studio.html"
  expect_failure 'seek: slow start'
  # Recreate the old race by letting the video clock run without seeking on press.
  sed -e 's/if(rulerSeeking)return true;//' -e '/^  playFrom(playhead);$/d' "$page" >"$tmp/studio.html"
  expect_failure 'rulerClick: lost click target'
  sed 's/^  seekVideo(startT);$/  if(wasLive){await new Promise(r=>setTimeout(r,250));if(seq!==playSeq)return} seekVideo(startT);/' "$page" >"$tmp/studio.html"
  expect_failure 'rulerClick: delayed response'
  sed 's/at=soundCtx.currentTime+soundLead;/at=soundCtx.currentTime+(rulerSeeking?.25:soundLead);/' "$page" >"$tmp/studio.html"
  expect_failure 'rulerClick: delayed response'
  sed 's/ out.gain.linearRampToValueAtTime(0,end+soundFade);//' "$page" >"$tmp/studio.html"
  expect_failure 'audio pops'
  sed 's/ if(activeV.playbackRate!==rate)activeV.playbackRate=rate;*$//' "$page" >"$tmp/studio.html"
  expect_failure 'resync: picture still off'
  sed 's/followSound(pictureTime);/followSound(pictureTime+.2);/' "$page" >"$tmp/studio.html"
  expect_failure 'picture out of sync with sound'
  sed 's/const index=speakerIndex(side);/const index=side===1?0:1;/' "$page" >"$tmp/studio.html"
  expect_failure 'left crop row' crop
  sed 's/const index=speakerIndex(side);/const index=side===3?0:speakerIndex(side);/' "$page" >"$tmp/group/studio.html"
  expect_failure 'group crop at frame 150' group-restore "$tmp/group"
  expect_failure 'held speaker panel' early "$tmp/held"
  expect_failure 'premature crop flash' flash "$tmp/held"
  sed "s/activeV.addEventListener('play',onVideoPlay);//" "$page" >"$tmp/studio.html"
  expect_failure 'mediaKey: wrong playhead'
  python3 tests/e2e/mutations.py "$tmp"
fi

if [ "${1:-}" = --resolve ]; then
  python3 tests/e2e/check_resolve.py "$tmp"
fi
