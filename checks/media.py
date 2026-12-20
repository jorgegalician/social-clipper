"""Decode the actual overlay, and validate media produced by local or live checks."""
import array
import json
import math
import subprocess
import sys
from pathlib import Path

import render


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def ffmpeg(*args):
    return subprocess.check_output(['/opt/homebrew/bin/ffmpeg', '-nostdin', '-v', 'error', *args], timeout=90)


def image(path, time, fmt='rgb24'):
    return ffmpeg('-ss', str(time), '-i', str(path), '-frames:v', '1', '-vf', 'scale=180:320',
                  '-pix_fmt', fmt, '-f', 'rawvideo', '-')


def verify_sound(path):
    for start, hz in [(.5, 500), (4.5, 1000)]:
        pcm = array.array('f', ffmpeg('-ss', str(start), '-i', str(path), '-t', '0.2',
                                      '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'))
        require(len(pcm) >= 1500, f'Short audio at {start}')
        phase = 2 * math.pi * hz / 8000
        amplitude = math.hypot(*(sum(x*f(i*phase) for i,x in enumerate(pcm))
                                 for f in (math.sin, math.cos))) * 2 / len(pcm)
        require(amplitude > .005, f'Missing {hz} Hz in {path}')


def verify_overlay(root):
    payload = json.loads((root/'apply.json').read_text())
    require(payload['cuts'] == [[0,.3],[54,.7],[120,'split',.3,.7,.99,.28,.28]], 'Unexpected Resolve cuts')
    require(payload['edits']['groups'][0]['text'] == 'Green sky.', 'Wrong transcript in apply')
    movie = Path(payload['movie'])
    info = json.loads(subprocess.check_output(['/opt/homebrew/bin/ffprobe','-v','error',
                                              '-show_streams','-of','json',str(movie)]))['streams'][0]
    require((info['codec_tag_string'], info['width'], info['height'], int(info['nb_frames']))
            == ('ap4h',1080,1920,180), 'Incorrect ProRes 4444 overlay')
    for t in (.5, 1.5, 2.6):
        frame = image(movie, t, 'rgba')
        require(len(frame)==180*320*4, 'Missing overlay frame')
        visible = [i//4 for i in range(0,len(frame),4) if frame[i+3]>100]
        if t==2.6:
            require(not visible, 'Caption gap should be transparent')
            continue
        require(len(visible)>100 and min(visible)//180>100 and max(visible)//180<170, 'Caption misplaced')
        center = (min(i%180 for i in visible)+max(i%180 for i in visible))/2
        require(abs(center-180*.5)<4, 'Export did not center Upper captions inside the Reels upper safe zone')
        green = [i%180 for i in visible if frame[i*4+1]>170 and frame[i*4]<90]
        require(len(green)>30 and (sum(green)/len(green)<90)==(t<1), 'Wrong exported word highlight')
    print('PASS Resolve payload, encoded alpha, position, timed highlight and gap')
    return payload


def verify_codecs(root, overlay):
    # Local transcodes exercise the file validators without calling Resolve.
    for codec, args in [('h264',['libx264','-preset','ultrafast']),
                        ('hevc',['libx265','-preset','ultrafast','-x265-params','log-level=error']),
                        ('prores',['prores_ks','-profile:v','3','-pix_fmt','yuv422p10le'])]:
        output = root / (codec + ('.mov' if codec=='prores' else '.mp4'))
        ffmpeg('-i',str(root/'source.mp4'),'-i',overlay,'-filter_complex',
               '[0:v]crop=304:540,scale=180:320[bg];[1:v]scale=180:320[fg];[bg][fg]overlay[v]',
               '-map','[v]','-map','0:a','-c:v',*args,'-c:a','aac',str(output))
        render.verify(output, dict(w=180,h=320,fps=30,frames=180), codec)
        verify_sound(output)
        check_caption(output)
        print('PASS local composite',codec)


def check_caption(path):
    frame = image(path,.5)
    green = sum(frame[i+1]>145 and frame[i]<100 and frame[i+2]<100
                for i in range(110*180*3,160*180*3,3))
    require(green>25, f'Missing rendered caption in {path}')


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    payload = verify_overlay(folder)
    verify_codecs(folder, payload['movie'])
