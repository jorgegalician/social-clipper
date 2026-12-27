"""Undo each fix in a temporary copy and require its own check to fail.

Usage: mutations.py [FOLDER], where FOLDER is prepared by run.sh.
Without FOLDER only the unit checks run. The checkout is never changed.
"""
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
JS = ['node', 'tests/test_studio_js.mjs']
HELPER = dict(os.environ, PYTHONPATH=str(ROOT/'src/bridge'))


def unit(name):
    return ['python3', '-m', 'unittest', 'tests.' + name]


# (name, file, original, broken, command, text required in the failure)
UNIT = [
    ('unused interface text', 'src/web/js/language.js', "$('#retranscribe').title=tr('retranscribeHint');", "", JS, 'Unused or untranslated text'),
    ('Space on a focused button', 'src/web/js/settings.js', "if(space&&el?.matches?.(", "if(false&&el?.matches?.(", JS, 'Space on a focused button'),
    ('Backspace on a slider', 'src/web/js/settings.js', "if(tag==='INPUT'&&['Backspace','Delete'].includes(e.key))return;", '', JS, 'Backspace on a slider'),
    ('grouped caption frames', 'src/web/js/export.js', 'run.count<120', 'false', JS, 'must be grouped'),
    ('caption frame count', 'src/web/js/export.js', '{run.count++;continue}', '{continue}', JS, '!== 600'),
    ('space check before export', 'src/web/js/export.js', "await send('checkSpace'", "void ({}", JS, 'checkSpace'),
    ('cancelled load', 'src/web/js/clip.js', 'if(wasCancelled(e)&&d){', 'if(false){', JS, 'Error: SC_CANCELLED|open clip must survive|Cannot read|Loading cancelled'),
    ('timeline kept after cancel', 'src/web/js/export.js', 'created=result.name;', '', JS, 'Reel 2'),
    ('saved cut alignment', 'src/bridge/framing.py', 'changes = _cached_panel_changes(', 'changes = panel_changes(',
     unit('test_framing.FramingTests.test_panel_pass_is_cached_until_the_preview_changes'), 'AssertionError'),
    ('stale cut alignment', 'src/bridge/framing.py', 'cache.stat().st_mtime_ns >= video.stat().st_mtime_ns', 'cache.stat()',
     unit('test_framing.FramingTests.test_panel_pass_is_cached_until_the_preview_changes'), 'AssertionError'),
    ('failed transcription keeps the words', 'src/bridge/bridge.py', '    words=transcribe(video)\n    require(words,',
     "    (cache/'words.json').unlink()\n    words=transcribe(video)\n    require(words,",
     unit('test_bridge.BridgeTests.test_transcribe_again_replaces_words_only_on_success'), 'FileNotFoundError'),
    ('stopping Quick Export', 'src/bridge/render.py', '        p.StopRendering()\n', '',
     unit('test_export.OutputTests.test_cancelled_quick_export_stops_resolve_and_cleans_staging'), "StopRendering|1 != 0"),
    ('folder still in use', 'src/bridge/render.py', 'keep_folder=bool(p.IsRenderingInProgress())', 'keep_folder=False',
     unit('test_export.OutputTests.test_cancelled_quick_export_stops_resolve_and_cleans_staging'), '0 != 1'),
    ('silent range render', 'src/bridge/render.py', 'if not any(levels):', 'if False:',
     unit('test_export.OutputTests.test_render_range_restores_sound_and_keeps_linked_media'), 'AssertionError'),
    ('range changed after loading', 'src/bridge/bridge.py', "if prepared.get('layout')==layout else None", '',
     unit('test_bridge.BridgeTests.test_several_clips_are_rendered_once_and_saved_from_that_file'), 'ValueError not raised|AssertionError'),
    ('project that could not be read', 'src/bridge/bridge.py', "if value is None:raise RuntimeError('Resolve did not return the project media.')", 'if value is None:return []',
     unit('test_bridge.MediaTests.test_failed_reads_change_no_records'), 'AssertionError'),
    ('media shared by projects', 'src/bridge/bridge.py', "if use['projectId']!=project]", 'if False]',
     unit('test_bridge.MediaTests.test_projects_are_tracked_separately_until_none_uses_a_file'), 'AssertionError'),
    ('media inside compound clips', 'src/bridge/bridge.py', "if name in names and str(item.GetClipProperty('Usage') or 0)!='0'", 'if False',
     unit('test_bridge.MediaTests.test_compound_clips_audio_and_missing_pool_items_count_as_uses'), 'AssertionError'),
    ('damaged media records', 'src/bridge/bridge.py', "and all(map(valid,entry['usedBy']))", '',
     unit('test_bridge.MediaTests.test_damaged_records_make_files_unknown'), 'AssertionError|Error:'),
    ('tracking after a save', 'src/bridge/bridge.py', '        try:track_media()\n        except Exception:traceback.print_exc()\n\nif', '        track_media()\n\nif',
     unit('test_bridge.MediaTests.test_tracking_problems_do_not_fail_a_finished_save'), 'ZeroDivisionError'),
    ('still picture before a cut', 'src/bridge/framing.py', 'changes[i][side] < 360', 'changes[i][side] < 720',
     unit('test_framing.FramingTests.test_panel_alignment_accepts_a_moderate_jump_from_a_still_picture'), 'AssertionError'),
    ('false view change', 'src/bridge/framing.py', 'min(abs(x-y) for y in centers) < .05', 'min(abs(x-y) for y in centers) < 0',
     unit('test_framing.FramingTests.test_face_missed_at_first_does_not_split_a_continuous_shot'), 'AssertionError'),
    ('shots after merging views', 'src/web/js/people.js', 's[1]=speakerMode(map[speakerIndex(s[1])])', '0', JS, 'Shots must follow the same people'),
    ('snapped cuts on one frame', 'src/bridge/framing.py', '            shots = [s for s in shots if s[0] < frame]\n', '',
     unit('test_framing.FramingTests.test_cuts_never_share_a_frame_after_snapping_to_edits'), 'AssertionError'),
    ('face helper left running', 'src/bridge/bridge.py', 'if faces:faces.stop()', 'pass',
     unit('test_bridge.BridgeTests.test_failed_transcription_stops_the_face_helper'), 'still running'),
    ('cuts across decoding passes', 'src/bridge/render.py', 'trim=start_frame={cut[0]-first}', 'trim=start_frame={cut[0]}',
     unit('test_export.OutputTests.test_many_cuts_keep_their_frames_and_high_rates'), 'AssertionError|Error:'),
    ('exact high frame rates', 'src/bridge/render.py', "'-t',str(float(frames/exact)),'-r',cadence]", "'-t',str(float(frames/exact))]",
     unit('test_export.OutputTests.test_many_cuts_keep_their_frames_and_high_rates'), '120000/1001'),
    ('source taller than the Reel', 'src/bridge/render.py', "/{h})/{zoom}':h='min(ih,iw*{h}/{w})/{zoom}':", "/{h}/{zoom})':h=ih/{zoom}:",
     unit('test_export.OutputTests.test_sources_taller_than_the_reel_keep_their_proportions'), 'AssertionError'),
    ('caption pictures one at a time', 'src/web/js/export.js', '    await sent;\n    if(!run)return;', '    if(!run)return;', JS, 'one picture may be in flight'),
    ('stopping a local export', 'src/bridge/bridge.py', "raise Cancelled('Cancelled.')", 'return',
     unit('test_export.OutputTests.test_terminate_stops_local_export_without_leftovers'), 'Cancelled not raised'),
    ('local build number', 'scripts/build.sh', 'number="$number.$ahead"', ':', unit('test_build'), 'AssertionError'),
    ('release branch', 'scripts/build.sh', '--merged HEAD ', '', unit('test_build'), 'AssertionError'),
    ('release certificate', 'scripts/signing.sh', ' and certificate leaf = H\\"$certificate\\"', '', unit('test_build'), 'AssertionError'),
    ('email in a release', 'scripts/check_private.py', '(*private, CERTIFICATE)', '(CERTIFICATE,)', unit('test_build'), 'AssertionError'),
    ('Apple Development certificate', 'scripts/check_private.py', '(*private, CERTIFICATE)', 'private', unit('test_build'), 'AssertionError'),
]

# These run the editor in WebKit after reopening a draft.
EDITOR = [
    ('Enter on a shot', "e.preventDefault();e.stopPropagation();clip.onclick()", '', 'Enter selects a shot'),
    ('arrow keys on a cut', "shift(i,shots[i][0]+step*(e.shiftKey?5:1));scheduleSave()", '', 'arrows move a cut'),
    ('speech bars', 'rebuild=shownWords!==d.words', 'rebuild=true', 'speech bars were rebuilt'),
    ('helper progress', 'if(busy&&!cancelled)setProgress(100*fraction)', '', 'helper progress'),
    ('confirm before the Trash', 'onclick(){confirmTrash=true;renderMedia()}', 'onclick:()=>showMedia(names)', 'confirm before using the Trash'),
    ('settings anchored to the top', 'place-items:start center', 'place-items:center', 'must not move the settings'),
    ('export fields kept in place', "$('#videoFields').disabled=!video", "$('#videoFields').hidden=$('#videoFields').disabled=!video", 'must not move the dialog'),
    ('Cancel during a helper', "send('cancelJob',{op:jobId}).catch(()=>{})", '', 'cancel a running helper'),
]

# These rebuild the Swift test host.
HOST = [
    ('full disk', 'total + margin > item.free', 'false', 'edit', 'one volume must hold both files'),
    ('shared disk', '$1.0?.id.isEqual(item.id) == true', '$1.0?.id.isEqual(item.id) == false', 'edit', 'one volume must hold both files|full export volume'),
    ('open clip preview', '$0.lastPathComponent != key', '$0.lastPathComponent != ""', 'edit', 'rebuildable files'),
    ('open range render', '$0.lastPathComponent != range', 'true', 'edit', 'unused range renders'),
    ('old preview sound', '[".mp4", ".wav", "-panels.json"]', '[".mp4", "-panels.json"]', 'edit', 'rebuildable files'),
    ('media still in use', 'file["state"] as? String == "unused" else', 'true else', 'edit', 'only unused Reel media'),
    ('Trash without a project', 'guard report["project"] is String else', 'guard true else', 'edit', 'Trash without a project check'),
    ('render of the open clip', 'names.contains(name), name != open,', 'names.contains(name),', 'edit', 'render of the open clip'),
    ('cancel before start', 'if closed || (op != nil && op == cancelledOp) { throw', 'if closed { throw', 'edit', 'cancel before start'),
    ('stuck helper', 'if job.isRunning { kill(job.processIdentifier, SIGKILL) }', '', 'edit', 'stuck helper'),
    ('missed encoder exit', '''    private let done = DispatchSemaphore(value: 0)
    init(of job: Process) { job.terminationHandler = { [done] _ in done.signal() } }
    func wait() { done.wait(); done.signal() }''', '''    private let job: Process
    init(of job: Process) { self.job = job }
    func wait() { job.waitUntilExit() }''', 'edit', 'missed the end of an encoder'),
    ('repeated caption frames', 'for _ in 0..<repeats {try', 'for _ in 0..<1 {try', 'restore', 'Wrong caption strip|Incorrect ProRes'),
    ('edit pending on quit', 'return await flushSave()', 'return true', 'quit', 'LOST EDIT'),
]


def broken(text, name, old, new):
    if text.count(old) != 1:
        raise SystemExit(f'FAIL: update the broken copy for "{name}": its line appears {text.count(old)} times')
    return text.replace(old, new)


def run(command, cwd, env=None, timeout=90):
    # Log to a file, because a helper that outlives the probe keeps a pipe open.
    with tempfile.TemporaryFile('w+') as log:
        p = subprocess.Popen(command, cwd=cwd, env=env, stdout=log, stderr=log, stdin=subprocess.DEVNULL, start_new_session=True)
        try:
            code = p.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            code = None
        finally:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except (ProcessLookupError, PermissionError):
                pass
            p.wait()
        log.seek(0)
        output = log.read()
        return (1, output + 'TIMEOUT') if code is None else (code, output)


def reject(name, result, expected):
    code, output = result
    if code == 0 or not re.search(expected, output):
        print(output[-3000:], file=sys.stderr)
        raise SystemExit(f'FAIL: the checks did not catch a broken copy: {name} (exit {code})')
    print(f'PASS: broken copy rejected: {name}', flush=True)


def units(tmp):
    for n, (name, file, old, new, command, expected) in enumerate(UNIT):
        copy = tmp/f'unit{n}'
        copy.mkdir()
        for part in ('src', 'scripts', 'tests'):
            shutil.copytree(ROOT/part, copy/part, ignore=shutil.ignore_patterns('__pycache__'))
        (copy/file).write_text(broken((copy/file).read_text(), name, old, new))
        reject(name, run(command, copy), expected)


def fixture(base, tmp, name):
    """A fresh copy of the draft as it was right after editing."""
    folder = tmp/name
    shutil.copytree(base/'after-edit', folder)
    # The app only plays sound from its own folder, so point the clip at this copy.
    clip = folder/'clip.json'
    clip.write_text(clip.read_text().replace(str(base)+'/', str(folder)+'/'))
    return folder


def control(base, tmp):
    """An unbroken copy must pass, or the rejections below prove nothing."""
    folder = fixture(base, tmp, 'control')
    for command in ([base/'probe', folder, 'restore'], ['python3', ROOT/'tests/e2e/check_media.py', folder]):
        code, output = run(command, ROOT, HELPER)
        if code:
            raise SystemExit(f'FAIL: the unbroken copy was rejected\n{output[-3000:]}')
    print('PASS: unbroken copy accepted', flush=True)


def editor(base, tmp):
    page = (base/'Social Clipper.app/Contents/Resources/studio.html').read_text()
    for n, (name, old, new, expected) in enumerate(EDITOR):
        folder = fixture(base, tmp, f'editor{n}')
        (folder/'studio.html').write_text(broken(page, name, old, new))
        reject(name, run([base/'probe', folder, 'restore'], ROOT), expected)


def host(base, tmp):
    for n, (name, old, new, phase, expected) in enumerate(HOST):
        folder = fixture(base, tmp, f'host{n}')
        build = tmp/f'build{n}'
        build.mkdir()
        (build/'runtime').symlink_to((base/'runtime').resolve())
        for path in (ROOT/'src/app').glob('*.swift'):
            shutil.copy(path, build)
        # An edit whose line is gone still has to report how often it appears.
        path = next((p for p in build.glob('*.swift') if old in p.read_text()), build/'main.swift')
        path.write_text(broken(path.read_text(), name, old, new))
        code, output = run(['swiftc', '-D', 'VERIFICATION', *build.glob('*.swift'), ROOT/'tests/e2e/Probe.swift', '-module-cache-path',
                            '/tmp/social-clipper-cache', '-o', build/'probe'], ROOT, timeout=300)
        if code:
            raise SystemExit(f'FAIL: the broken copy for "{name}" does not compile\n{output}')
        result = run([build/'probe', folder, phase], ROOT, timeout=95)
        if phase == 'quit' and result[0] == 0:
            saved = any('Saved on quit' in p.read_text() for p in (folder/'Drafts').rglob('*.json'))
            result = (0, 'saved') if saved else (1, 'LOST EDIT')
        if phase == 'restore' and result[0] == 0:
            result = run(['python3', 'tests/e2e/check_media.py', folder], ROOT, HELPER)
        reject(name, result, expected)


def composite(base, tmp):
    copy = tmp/'composite'
    copy.mkdir()
    for path in (ROOT/'src/bridge').glob('*.py'):
        shutil.copy(path, copy)
    render = copy/'render.py'
    render.write_text(broken(render.read_text(), 'caption strip position', 'overlay=0:{h//4}', 'overlay=0:0'))
    reject('caption strip position', run(['python3', ROOT/'tests/e2e/check_media.py', base], copy, dict(os.environ, PYTHONPATH=str(copy))),
           'Missing rendered caption')


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as folder:
        tmp = Path(folder)
        units(tmp)
        if len(sys.argv) > 1:
            base = Path(sys.argv[1])
            control(base, tmp)
            composite(base, tmp)
            editor(base, tmp)
            host(base, tmp)
