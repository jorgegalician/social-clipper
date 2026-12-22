"""Decode the actual overlay, and validate media produced by local or live checks."""
import array
import json
import math
import re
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
    require(payload['cuts'] == [[0,.3],[54,.7],[120,'split',.3,.7,.5,.28,.28]], 'Unexpected Resolve cuts')
    require(payload['edits']['groups'][0]['text'] == 'Green sky.', 'Wrong transcript in apply')
    require(bool(re.fullmatch(r'SC \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}', payload.get('timelineName') or '')),
            f"Unexpected timelineName: {payload.get('timelineName')!r}")
    movie = Path(payload['movie'])
    info = json.loads(subprocess.check_output(['/opt/homebrew/bin/ffprobe','-v','error',
                                              '-show_streams','-of','json',str(movie)]))['streams'][0]
    require((info['codec_tag_string'], info['width'], info['height'], int(info['nb_frames']))
            == ('ap4h',1080,1920,180), 'Incorrect ProRes 4444 overlay')
    require(info.get('color_space') == info.get('color_primaries') == 'bt709', 'Caption colors are not tagged Rec.709')
    for t in (.5, 1.5, 2.6):
        frame = image(movie, t, 'rgba')
        require(len(frame)==180*320*4, 'Missing overlay frame')
        visible = [i//4 for i in range(0,len(frame),4) if frame[i+3]>100]
        if t==2.6:
            require(not visible, 'Caption gap should be transparent')
            continue
        require(len(visible)>100 and min(visible)//180>100 and max(visible)//180<170, 'Caption misplaced')
        center = (min(i%180 for i in visible)+max(i%180 for i in visible))/2
        require(abs(center-180*.5)<4, 'Export did not center captions horizontally')
        green = [i%180 for i in visible if frame[i*4+1]>170 and frame[i*4]<90]
        require(len(green)>30 and (sum(green)/len(green)<90)==(t<1), 'Wrong exported word highlight')
    print('PASS Resolve payload, encoded alpha, position, timed highlight and gap')
    return payload


def verify_band(root):
    payload = json.loads((root/'file.json').read_text())
    require(payload['captionBand'] is True and not Path(payload['movie']).exists(), 'Video-only overlay was not removed')
    band = root/'band.mov'
    info = json.loads(subprocess.check_output(['/opt/homebrew/bin/ffprobe','-v','error','-show_streams','-of','json',str(band)]))['streams'][0]
    require((info['codec_name'],info['width'],info['height'],int(info['nb_frames'])) == ('qtrle',1080,960,180), 'Wrong caption strip')
    require(band.stat().st_size < Path(json.loads((root/'apply.json').read_text())['movie']).stat().st_size/2, 'Caption strip is not smaller')
    print('PASS lossless caption strip', band.stat().st_size//1000, 'kB')
    return band


def verify_codecs(root, overlay, band):
    # Exercise the production file-only route with a real overlay and a
    # reversed pair. Keep the low-resolution fixture for fast codec checks.
    meta = dict(path=str(root/'source.mp4'),offset=0,w=180,h=320,fps=30,frames=180)
    cuts = [[0,.3],[54,.7],[120,'split',.7,.3,.5,.28,.28]]
    for codec in ('h264','hevc','prores'):
        options = dict(filename=codec,codec=codec,exportDir=root)
        output = Path(render.local_export(meta,cuts,overlay,options)['file'])
        for t,y,channel in [(.5,70,0),(2.5,70,2),(4.5,75,2),(4.5,230,0)]:
            row = image(output,t)[y*540:(y+1)*540]
            require(sum(row[i+channel]>150 and row[i+2-channel]<100 for i in range(0,540,3))>120,
                    f'Wrong exported crop at {t}s, row {y} in {output}')
        verify_sound(output)
        check_caption(output)
        full = image(output,.5)
        output = Path(render.local_export(meta,cuts,band,dict(options,filename=codec+' band',captionBand=True))['file'])
        check_caption(output)
        # Both overlay formats must land on the same pixels in the same colors.
        strip = image(output,.5)
        require(sum(abs(a-b) for a,b in zip(full,strip))/len(full)<1.5, 'Caption strip differs from the full overlay')
        gap = image(output,2.6)
        require(sum(gap[i+1]>145 and gap[i]<100 and gap[i+2]<100 for i in range(110*540,160*540,3))==0, 'Caption gap is not transparent')
        print('PASS local composite',codec)


def verify_custom(root):
    payload = json.loads((root/'custom.json').read_text())
    require(payload['edits']['captionBox']['y'] == .1 and not payload['captionBand'], 'Missing custom box')
    meta = dict(path=str(root/'source.mp4'),offset=0,w=180,h=320,fps=30,frames=180)
    options = dict(filename='custom',codec='h264',exportDir=root,captionBand=False)
    output = Path(render.local_export(meta,payload['cuts'],root/'custom.mov',options)['file'])
    frame = image(output,.5)
    green = [i//3 for i in range(0,len(frame),3) if frame[i+1]>145 and frame[i]<100 and frame[i+2]<100]
    require(sum(9<=i%180<=99 and 6<=i//180<=58 for i in green)>20, 'Missing custom caption above center strip')
    print('PASS local composite with free caption placement')


def check_caption(path):
    frame = image(path,.5)
    green = sum(frame[i+1]>145 and frame[i]<100 and frame[i+2]<100
                for i in range(110*180*3,160*180*3,3))
    require(green>25, f'Missing rendered caption in {path}')


if __name__ == '__main__':
    folder = Path(sys.argv[1])
    payload = verify_overlay(folder)
    verify_codecs(folder, payload['movie'], verify_band(folder))
    verify_custom(folder)
