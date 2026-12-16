"""Local-only Resolve Quick Export and output verification."""
import errno,json,re,shutil,subprocess,time,tempfile,os
from pathlib import Path

PRESETS={'h264':'H.264 Master','hevc':'H.265 Master','prores':'ProRes 422 HQ'}
DEFAULT_EXPORT_DIR=Path.home()/'Desktop'

def resolve_export_dir(raw=None):
    path=Path(raw).expanduser() if raw and str(raw).strip() else DEFAULT_EXPORT_DIR
    if path.exists() and not path.is_dir():
        raise ValueError('Export folder is not valid.')
    path.mkdir(parents=True,exist_ok=True)
    return path

def verify(path,meta,codec,tr=lambda s:s):
    raw=subprocess.check_output(['/opt/homebrew/bin/ffprobe','-v','error','-show_streams','-of','json',str(path)])
    streams=json.loads(raw)['streams']
    video=next((x for x in streams if x['codec_type']=='video'),{})
    if (video.get('codec_name')!=codec or video.get('width')!=meta['w'] or video.get('height')!=meta['h']
            or int(video.get('nb_frames',0))!=meta['frames'] or not any(x['codec_type']=='audio' for x in streams)):
        raise ValueError(tr('Check the exported resolution, audio and duration in ')+str(path))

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
    preset=PRESETS[d['codec']]
    b.require(b.identify()==d['id'] and not d['marked'],'Load the finished Reel before exporting.')
    b.require(not p.IsRenderingInProgress(),'Wait for the current render to finish.')
    b.require(preset in p.GetQuickExportRenderPresets(),'That Quick Export preset is unavailable.')
    b.require(t.GetStartFrame()==d['record'] and t.GetEndFrame()-t.GetStartFrame()==d['frames'],'Reload the full Reel before exporting.')
    b.require(not any(t.GetMarkInOut().values()),'Clear the Reel’s In and Out marks before exporting.')
    b.require(b.r.GetProjectManager().SaveProject(),'Resolve could not save this project. Export stopped.')
    try:dest_dir=resolve_export_dir(d.get('exportDir'))
    except (OSError,ValueError):raise ValueError(tr('Export folder is not valid.'))
    staging=b.ROOT/'Exports'
    staging.mkdir(exist_ok=True)
    name=re.sub(r'[^\w .()+-]','_',d.get('filename',''))[:80].strip('. ') or 'Reel'
    codec=d['codec']
    folder=Path(tempfile.mkdtemp(prefix='Render-',dir=staging))
    info=dict(TargetDir=str(folder),CustomName='Reel',EnableUpload=False)
    if codec!='prores':info['VideoQuality']={0:0,8000:8000,16000:16000}[int(d['rate'])]
    b.require(p.GetCurrentTimeline().GetUniqueId()==t.GetUniqueId(),'Return to the Reel and try again.')
    result=p.RenderWithQuickExport(preset,info)
    deadline=time.monotonic()+1800
    while isinstance(result,dict) and result.get('JobStatus')=='Rendering' and time.monotonic()<deadline:
        time.sleep(.5)
        result=p.GetRenderWithQuickExportStatus()
    files=[f for f in folder.iterdir() if f.suffix.lower() in ('.mov','.mp4') and not f.name.startswith('.')]
    b.require(len(files)==1 and isinstance(result,dict) and result.get('JobStatus')=='Render Complete',
              tr('Resolve export did not finish. ')+str(result))
    src=files[0]
    ext='.mov' if codec=='prores' else '.mp4'
    if src.suffix.lower()!=ext:
        target=folder/('Ready'+ext)
        subprocess.run(['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error','-i',str(src),'-map','0:v:0','-map','0:a:0',
                        '-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',str(target)],check=True)
        verify(target,d,codec,tr)
        src.unlink()
        src=target
    else:verify(src,d,codec,tr)
    out=publish(src,dest_dir/(name+ext),tr)
    try:folder.rmdir()
    except OSError:pass
    return dict(file=str(out),name=out.name,dir=str(dest_dir))
