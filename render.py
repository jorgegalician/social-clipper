"""Local-only Resolve Quick Export and output verification."""
import errno,json,re,shutil,subprocess,time,tempfile,os
from pathlib import Path
from media_tools import media_tool

PRESETS={'h264':'H.264 Master','hevc':'H.265 Master','prores':'ProRes 422 HQ'}
DEFAULT_EXPORT_DIR=Path.home()/'Desktop'

def resolve_export_dir(raw=None):
    path=Path(raw).expanduser() if raw and str(raw).strip() else DEFAULT_EXPORT_DIR
    if path.exists() and not path.is_dir():
        raise ValueError('Export folder is not valid.')
    path.mkdir(parents=True,exist_ok=True)
    return path

def _parse_rate(raw):
    if not raw:
        return None
    s = str(raw).strip()
    if '/' in s:
        a, b = s.split('/', 1)
        try:
            num, den = float(a), float(b)
            return num / den if num > 0 and den > 0 else None
        except ValueError:
            return None
    try:
        v = float(s)
        return v if v > 0 else None
    except ValueError:
        return None

def _parse_float(raw):
    try:
        v = float(raw)
        return v if v >= 0 else None
    except (TypeError, ValueError):
        return None

def _parse_int(raw):
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None

def verify(path,meta,codec,tr=lambda s:s):
    err = tr('Check the exported resolution, audio and duration in ')+str(path)
    try:
        raw=subprocess.check_output([media_tool('ffprobe'),'-v','error','-show_streams','-of','json',str(path)])
        streams=json.loads(raw).get('streams',[])
    except (OSError, subprocess.SubprocessError, ValueError):
        raise ValueError(err)
    video=next((x for x in streams if x.get('codec_type')=='video'),None)
    audio=next((x for x in streams if x.get('codec_type')=='audio'),None)
    if not video or not audio:
        raise ValueError(err)
    if video.get('codec_name')!=codec or video.get('width')!=meta['w'] or video.get('height')!=meta['h']:
        raise ValueError(err)
    expected_frames = meta['frames']
    expected_fps = meta.get('fps')
    nb = _parse_int(video.get('nb_frames'))
    if nb is not None:
        if nb != expected_frames:
            raise ValueError(err)
    elif expected_fps:
        vdur = _parse_float(video.get('duration'))
        if vdur is None or abs(vdur - expected_frames / expected_fps) > max(0.1, 1.5 / expected_fps):
            raise ValueError(err)
    else:
        raise ValueError(err)
    if expected_fps:
        actual_fps = _parse_rate(video.get('avg_frame_rate')) or _parse_rate(video.get('r_frame_rate'))
        if actual_fps is not None and abs(actual_fps - expected_fps) > max(0.05, expected_fps * 0.01):
            raise ValueError(err)
        expected_dur = expected_frames / expected_fps
        adur = _parse_float(audio.get('duration'))
        if adur is not None and adur < expected_dur - max(0.25, 2.0 / expected_fps):
            raise ValueError(err)
    if codec == 'prores':
        profile = str(video.get('profile') or '').strip().lower()
        tag = str(video.get('codec_tag_string') or '').strip().lower()
        if tag != 'apch':
            raise ValueError(err)
        if profile and profile not in ('hq', '422 hq', 'prores 422 hq'):
            raise ValueError(err)

def publish(src,dest,tr=lambda s:s):
    # Link or exclusively create only a new name. Never overwrite another export.
    for n in range(1,10000):
        output=dest if n==1 else dest.with_stem(dest.stem+' '+str(n))
        try:
            os.link(src,output)
            src.unlink()
            return output
        except FileExistsError:
            continue
        except OSError as err:
            if err.errno!=errno.EXDEV:raise
            try:
                fd=os.open(output,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o644)
            except FileExistsError:
                continue
            try:
                with os.fdopen(fd,'wb') as out_f, open(src,'rb') as in_f:
                    shutil.copyfileobj(in_f,out_f)
            except Exception:
                try:output.unlink()
                except OSError:pass
                raise
            src.unlink()
            return output
    raise ValueError(tr('Choose another filename.'))

def export(b,d):
    t,p=b.t,b.p
    tr=getattr(b,'tr',lambda s:s)
    codec=d.get('codec')
    b.require(codec in PRESETS,'That Quick Export preset is unavailable.')
    preset=PRESETS[codec]
    b.require(b.identify()==d['id'] and not d['marked'],'Load the finished Reel before exporting.')
    b.require(not p.IsRenderingInProgress(),'Wait for the current render to finish.')
    b.require(preset in p.GetQuickExportRenderPresets(),'That Quick Export preset is unavailable.')
    b.require(t.GetStartFrame()==d['record'] and t.GetEndFrame()-t.GetStartFrame()==d['frames'],'Reload the full Reel before exporting.')
    b.require(not any((t.GetMarkInOut() or {}).values()),'Clear the Reel’s In and Out marks before exporting.')
    rate_val=None
    if codec!='prores':
        rate_map={0:0,8000:8000,16000:16000}
        try: raw_rate=int(d.get('rate',0))
        except (TypeError,ValueError): raw_rate=-1
        b.require(raw_rate in rate_map,'That Quick Export preset is unavailable.')
        rate_val=rate_map[raw_rate]
    try:dest_dir=resolve_export_dir(d.get('exportDir'))
    except (OSError,ValueError):raise ValueError(tr('Export folder is not valid.'))
    b.require(p.GetCurrentTimeline().GetUniqueId()==t.GetUniqueId(),'Return to the Reel and try again.')
    b.require(b.r.GetProjectManager().SaveProject(),'Resolve could not save this project. Export stopped.')
    staging=b.ROOT/'Exports'
    staging.mkdir(parents=True,exist_ok=True)
    name=re.sub(r'[^\w .()+-]','_',str(d.get('filename') or ''))[:80].strip('. ') or 'Reel'
    folder=Path(tempfile.mkdtemp(prefix='Render-',dir=staging))
    keep_folder=False
    try:
        info=dict(TargetDir=str(folder),CustomName='Reel',EnableUpload=False)
        if codec!='prores':info['VideoQuality']=rate_val
        b.require(p.GetCurrentTimeline().GetUniqueId()==t.GetUniqueId(),'Return to the Reel and try again.')
        keep_folder=True
        result=p.RenderWithQuickExport(preset,info)
        deadline=time.monotonic()+1800
        while isinstance(result,dict) and result.get('JobStatus')=='Rendering' and time.monotonic()<deadline:
            time.sleep(.5)
            result=p.GetRenderWithQuickExportStatus()
        if isinstance(result,dict) and result.get('JobStatus') in ('Failed','Cancelled'):
            keep_folder=False
        files=[f for f in folder.iterdir() if f.suffix.lower() in ('.mov','.mp4') and not f.name.startswith('.')]
        b.require(len(files)==1 and isinstance(result,dict) and result.get('JobStatus')=='Render Complete',
                  tr('Resolve export did not finish. ')+str(result))
        src=files[0]
        ext='.mov' if codec=='prores' else '.mp4'
        if src.suffix.lower()!=ext:
            target=folder/('Ready'+ext)
            subprocess.run([media_tool('ffmpeg'),'-nostdin','-v','error','-i',str(src),'-map','0:v:0','-map','0:a:0',
                            '-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',str(target)],check=True)
            verify(target,d,codec,tr)
            src.unlink()
            src=target
        else:
            verify(src,d,codec,tr)
        out=publish(src,dest_dir/(name+ext),tr)
        keep_folder=False
        return dict(file=str(out),name=out.name,dir=str(dest_dir))
    finally:
        if not keep_folder:
            shutil.rmtree(folder,ignore_errors=True)
