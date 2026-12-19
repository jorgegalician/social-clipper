"""Opt-in live Resolve integration. Never switch, overwrite or delete projects."""
import json
import shutil
import sys
import tempfile
from pathlib import Path

import bridge
import render
from media import check_caption, image, require, verify_sound

PROJECT = 'Video Clip Studio Verification'


def preflight():
    sys.path.append('/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting/Modules')
    import DaVinciResolveScript as sdk
    resolve = sdk.scriptapp('Resolve')
    require(resolve, 'Resolve Studio with local scripting is required')
    manager = resolve.GetProjectManager()
    project = manager.GetCurrentProject()
    require(project and project.GetName() == PROJECT, f'Open an empty local project named {PROJECT!r}')
    require(manager.GetCurrentDatabase().get('DbType') == 'Disk', 'Only local disk projects are allowed')
    pool = project.GetMediaPool()
    root = pool.GetRootFolder()
    require(project.GetTimelineCount()==0 and root.GetClipList()==[] and root.GetSubFolderList()==[],
            'Refusing to modify a nonempty project')
    require(not project.IsRenderingInProgress(), 'Resolve is rendering')
    require(set(render.PRESETS.values()) <= set(project.GetQuickExportRenderPresets()), 'Missing Quick Export preset')
    return manager, project, pool


def verify_tracks(timeline, payload):
    start = timeline.GetStartFrame()
    tracks = {timeline.GetTrackName('video',i): [
        (c.GetStart()-start,c.GetEnd()-start) for c in timeline.GetItemListInTrack('video',i)]
        for i in range(1,timeline.GetTrackCount('video')+1)}
    require(tracks.get('VCS · Framing') == [(0,54),(54,120),(120,180)], 'Incorrect framing cuts')
    require(tracks.get('VCS · Split Top') == [(120,180)], 'Incorrect split interval')
    require(tracks.get('Video Clip Studio') == [(0,180)], 'Incorrect caption interval')
    stored = json.loads(timeline.GetMediaPoolItem().GetThirdPartyMetadata('VideoClipStudio.v1'))
    require(stored['edits']==payload['edits'], 'Reel metadata differs from saved edits')


def verify_pixels(path):
    # Sample both halves away from the caption band and the central white markers.
    for t, sides in [(1.0,'rr'),(2.5,'bb'),(4.5,'rb')]:
        frame = image(path,t)
        require(len(frame)==180*320*3, 'Could not decode exported frame')
        for y, side in zip((70,210),sides):
            row = frame[y*540:(y+1)*540]
            hits = sum((row[x]-row[x+2])*(1 if side=='r' else -1)>90 for x in range(0,540,3))
            require(hits>125, f'Wrong exported crop at {t}s row {y} in {path}')


def run(folder):
    manager, project, pool = preflight()
    uid = project.GetUniqueId()

    def guard():
        current = manager.GetCurrentProject()
        require(current and current.GetUniqueId()==uid and current.GetName()==PROJECT,
                'Active project changed. Stopping live check.')

    payload = json.loads((folder/'apply.json').read_text())
    # Keep media online for inspection in the scratch project after this process exits.
    root = Path(tempfile.mkdtemp(prefix='Video Clip Studio Verification ', dir=Path.home()/'Movies'))
    print('Live test media and exports:', root, flush=True)
    source = shutil.copyfile(folder/'source.mp4', root/'source.mp4')
    overlay = shutil.copyfile(payload['movie'], root/'overlay.mov')
    guard()
    require(project.SetSettings({'timelineFrameRate':'30'}), 'Cannot set test rate')
    items = pool.ImportMedia([str(source)])
    require(items and len(items)==1, 'Test media import failed')
    timeline = pool.CreateTimelineFromClips('Verification source', [{'mediaPoolItem':items[0]}])
    require(timeline and timeline.SetMarkInOut(0,179,'video'), 'Cannot mark test range')
    guard()
    bridge.ROOT = root
    bridge.connect()
    require(bridge.identify()==[uid,timeline.GetUniqueId()], 'Wrong test timeline')
    meta = bridge.describe(True)
    require(meta['frames']==180 and meta['fps']==30 and Path(meta['path'])==source, 'Wrong source range')
    # The fixture contains tones. Supply its transcript instead of invoking speech recognition.
    cache = root/'Drafts'/meta['key']
    cache.mkdir(parents=True)
    (cache/'words.json').write_text(json.dumps(json.loads((folder/'clip.json').read_text())['words']))
    data = bridge.load(True)
    guard()
    result = bridge.apply(dict(data, cuts=payload['cuts'], edits=payload['edits'],
                               style=payload['style'], movie=str(overlay)))
    guard()
    bridge.connect()
    require(bridge.identify()==result['id'] and project.GetTimelineCount()==2, 'Wrong reel selected')
    verify_tracks(bridge.t, payload)
    for codec in render.PRESETS:
        guard()
        args = dict(data, **result, codec=codec, filename='Verification '+codec, exportDir=str(root))
        path = Path(render.export(bridge,args)['file'])
        verify_sound(path)
        check_caption(path)
        verify_pixels(path)
        print('PASS Resolve export', codec)
    print('PASS live Resolve verification')


if __name__ == '__main__':
    try:
        if sys.argv[1:] == ['--preflight']:
            preflight()
        else:
            run(Path(sys.argv[1]))
    except RuntimeError as error:
        sys.exit(f'BLOCKED or failed live Resolve check: {error}')
