"""Local-only Resolve Quick Export and output verification."""
import array,json,re,shutil,subprocess,threading,time,tempfile,os
from fractions import Fraction
from pathlib import Path
from media_tools import media_tool

PRESETS={'h264':'H.264 Master','hevc':'H.265 Master','prores':'ProRes 422 HQ'}
RANGE_NAME=re.compile(r'Range-[0-9a-f]{20}\.mov')
DEFAULT_EXPORT_DIR=Path.home()/'Desktop'
MEDIA_ERROR='Could not process the video. Check the source file and free disk space.'
# Cuts decoded together. Each one keeps its own scaler and frame buffers, up to 70 MB.
CUT_BATCH=8
REC709='setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709'

def exact_rate(fps):
    """Resolve rounds NTSC rates. Rounded rates make later seeks skip a frame."""
    nominal=round(fps*1.001)
    if abs(fps-round(fps))>.01 and abs(fps-nominal/1.001)<.005:
        return Fraction(nominal*1000,1001)
    return Fraction(str(fps))

def default_name(now=None):
    t=time.localtime(now) if now is not None else time.localtime()
    return time.strftime('SC %Y-%m-%d %H-%M-%S',t)

def sanitize_filename(raw):
    return re.sub(r'[^\w .()+-]','_',str(raw or ''))[:80].strip('. ') or default_name()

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
        except OSError:
            # Another volume, or a filesystem without hard links such as exFAT.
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

def quick_export_busy(p):
    # The render queue can be idle while Quick Export is still writing.
    status=p.GetRenderWithQuickExportStatus()
    return (isinstance(status,dict) and status.get('JobStatus')=='Rendering') or p.IsRenderingInProgress()

def quick_export(b,preset,folder,name,seconds,quality=None,progress=lambda fraction:None,*,drain_on_cancel=False):
    """Render the current timeline, limited to its marks when it has any."""
    p=b.p
    info=dict(TargetDir=str(folder),CustomName=name,EnableUpload=False)
    if quality is not None:info['VideoQuality']=quality
    try:
        result=p.RenderWithQuickExport(preset,info)
        deadline=time.monotonic()+max(1800.0,seconds*4.0)
        while isinstance(result,dict) and result.get('JobStatus')=='Rendering' and time.monotonic()<deadline:
            percent=result.get('CompletionPercentage')
            if isinstance(percent,(int,float)):progress(percent/100)
            time.sleep(.5)
            result=p.GetRenderWithQuickExportStatus()
    except b.Cancelled:
        if drain_on_cancel:
            # Stopping a range mid-render can wedge subsequent Quick Exports
            # at frame zero in Resolve 21.1. Stay within the helper's 10s grace.
            deadline=time.monotonic()+7
            while quick_export_busy(p) and time.monotonic()<deadline:
                time.sleep(.2)
            raise
        p.StopRendering()
        for _ in range(10):
            if not p.IsRenderingInProgress():break
            time.sleep(.5)
        raise
    files=[f for f in folder.iterdir() if f.suffix.lower() in ('.mov','.mp4') and not f.name.startswith('.')]
    return result,files

def range_path(root,name):
    """Reels link to files in root. Files in Ranges are not linked to anything."""
    if not isinstance(name,str) or not RANGE_NAME.fullmatch(name):return None
    return next((f for f in (root/name,root/'Ranges'/name) if f.is_file()),None)

def audio_levels(path):
    """Return the average level of every 100 ms."""
    raw=subprocess.check_output([media_tool('ffmpeg'),'-nostdin','-v','error','-i',str(path),
                                 '-map','0:a:0','-ac','2','-ar','8000','-f','s16le','-'])
    samples=array.array('h',raw)
    blocks=(samples[i:i+1600] for i in range(0,len(samples),1600))
    return [round(sum(map(abs,block))/len(block),2) for block in blocks]

def same_sound(a,b):
    """Compare two audio_levels lists from renders of the same picture.

    Resolve's audio is never identical. The first 100 ms vary by up to 17% while its
    engine starts, and compressed audio can shift by 11 ms after a cut. Averages
    over 5 s still reveal a volume change, and single blocks a muted word.
    """
    if len(a)!=len(b):return False
    if len(a)<3:return True
    size=min(50,len(a)-1)
    for i in {*range(1,len(a)-size,size),len(a)-size}:
        x,y=sum(a[i:i+size]),sum(b[i:i+size])
        if abs(x-y)>(.02+.8/size)*max(x,y)+2*size:return False
    for k in range(1,len(a)):
        near=a[k-1:k+2]
        if not .4*min(near)-20<=b[k]<=2.5*max(near)+20:return False
    return True

def range_name(store,path,levels):
    """Name a render after its content, so an unchanged range finds the same draft
    and new content never replaces media that a Reel uses."""
    digest=subprocess.check_output([media_tool('ffmpeg'),'-nostdin','-v','error','-i',str(path),
                                    '-map','0:v:0','-c','copy','-f','md5','-'],text=True).strip().split('=')[-1]
    # The levels stay in store after the video itself is deleted.
    for n in range(0x10000):
        name=f'Range-{digest[:16]}{n:04x}.mov'
        known=store/(name+'.json')
        try:old=json.loads(known.read_text())
        except (FileNotFoundError,ValueError):
            known.write_text(json.dumps(levels))
            return name
        if same_sound(old,levels):return name
    raise ValueError('Too many versions of one range.')

def render_range(b,frames,fps,w,h):
    """Flatten the marked range to one file and return its path."""
    p,r,preset=b.p,b.r,PRESETS['prores']
    b.require(not quick_export_busy(p),'Wait for the current render to finish.')
    b.require(preset in p.GetQuickExportRenderPresets(),'That Quick Export preset is unavailable.')
    marks=b.t.GetMarkInOut()['video']
    # Resolve 21.1 can crash in Quick Export on the Deliver page, and refuses to
    # transcribe on the Color page.
    if r.GetCurrentPage() not in ('media','cut','edit'):r.OpenPage('edit')
    store=b.ROOT/'Ranges'
    store.mkdir(parents=True,exist_ok=True)
    for stale in store.glob('.Render-*'):shutil.rmtree(stale,ignore_errors=True)
    folder=Path(tempfile.mkdtemp(prefix='.Render-',dir=store))
    def render():
        # Leaving the Deliver page clears marks that span the whole timeline.
        if b.t.GetMarkInOut().get('video')!=marks:
            b.require(b.t.SetMarkInOut(marks['in'],marks['out']),'Your timeline or marks changed. Reload the clip before applying.')
        result,files=quick_export(b,preset,folder,'Range',frames/fps,drain_on_cancel=True)
        # Resolve returns nothing when it refuses to start, such as right after a cancel.
        b.require(result,'Resolve could not start preparing the marked section. Close any render window in Resolve and try again.')
        b.require(len(files)==1 and isinstance(result,dict) and result.get('JobStatus')=='Render Complete',
                  b.tr('Resolve could not prepare the marked section. Check free disk space. ')+str(result))
        verify(files[0],dict(w=w,h=h,frames=frames,fps=fps),'prores',b.tr)
        return files[0],audio_levels(files[0])
    try:
        file,levels=render()
        if not any(levels):
            # After any transcription, Resolve 21.1 renders the open timeline without
            # sound until the page or timeline changes. Selecting it again is not enough.
            file.unlink()
            page=r.GetCurrentPage()
            r.OpenPage('cut' if page=='edit' else 'edit')
            r.OpenPage(page)
            file,levels=render()
        name=range_name(store,file,levels)
        target=range_path(b.ROOT,name)
        if not target:
            target=store/name
            os.replace(file,target)
    finally:
        # Resolve may still be writing here after a timeout or a lost connection.
        if not quick_export_busy(p):shutil.rmtree(folder,ignore_errors=True)
    for old in store.glob('Range-*.mov'):
        if old!=target:old.unlink(missing_ok=True)
    return target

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
    name=sanitize_filename(d.get('filename'))
    folder=Path(tempfile.mkdtemp(prefix='Render-',dir=staging))
    keep_folder=False
    try:
        b.require(p.GetCurrentTimeline().GetUniqueId()==t.GetUniqueId(),'Return to the Reel and try again.')
        keep_folder=True
        dur=d['frames']/d['fps'] if d.get('frames') and d.get('fps') else 0.0
        try:result,files=quick_export(b,preset,folder,'Reel',dur,rate_val,b.progress)
        except b.Cancelled:
            # Resolve may still be writing here if it ignored the request.
            keep_folder=bool(p.IsRenderingInProgress())
            raise
        if isinstance(result,dict) and result.get('JobStatus') in ('Failed','Cancelled'):
            keep_folder=False
        b.require(len(files)==1 and isinstance(result,dict) and result.get('JobStatus')=='Render Complete',
                  tr('Resolve export did not finish. ')+str(result))
        src=files[0]
        ext='.mov' if codec=='prores' else '.mp4'
        if src.suffix.lower()!=ext:
            target=folder/('Ready'+ext)
            try:
                subprocess.run([media_tool('ffmpeg'),'-nostdin','-v','error','-i',str(src),'-map','0:v:0','-map','0:a:0',
                                '-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',str(target)],check=True)
            except subprocess.CalledProcessError:raise ValueError(tr(MEDIA_ERROR))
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


def shot_filter(cut, w, h, tag=''):
    """Match the preview's normalized framing on the original camera pixels.

    tag keeps the link names apart when one graph holds several cuts.
    """
    if cut[1] != 'split':
        zoom, y = cut[2:] if len(cut) == 4 else (1, .5)
        return (f"crop=w='min(iw,ih*{w}/{h})/{zoom}':h='min(ih,iw*{h}/{w})/{zoom}':"
                f"x=iw*{cut[1]}-ow/2:y=ih*{y}-oh/2:exact=1,scale={w}:{h},setsar=1")

    top, bottom = cut[2], cut[3]
    top_scale = cut[4] if len(cut) >= 5 else 0.68
    top_y = cut[5] if len(cut) >= 7 else 0.28
    bottom_y = cut[6] if len(cut) >= 7 else 0.28
    bottom_scale = cut[7] if len(cut) == 8 else top_scale
    panels = []
    for label, center, face, scale in [('a', top, top_y, top_scale), ('b', bottom, bottom_y, bottom_scale)]:
        panels.append(
            f"[{label}{tag}]crop=w='min(iw,ih*{w}/{h}/{scale})':h=ih/2/{scale}:"
            f"x='clip(iw*{center}-ow/2,0,iw-ow)':y='clip(ih*{face}-oh*0.42,0,ih-oh)':exact=1,"
            f"scale={w}:{h//2},setsar=1[{label}out{tag}]")
    return f'split[a{tag}][b{tag}];' + ';'.join(panels) + f';[aout{tag}][bout{tag}]vstack'


def cut_graph(cuts, end, cadence, w, h, tag_input, to_rec709):
    """Frame several consecutive cuts in one decoding pass, starting at the first one."""
    first = cuts[0][0]
    ends = [c[0] for c in cuts[1:]] + [end]
    graph = [f'{tag_input}fps={cadence}:start_time=0,format=yuv444p10le,split={len(cuts)}'
             + ''.join(f'[in{i}]' for i in range(len(cuts)))]
    # An odd crop offset in subsampled video corrupts chroma in FFmpeg's scaler, so
    # the 4:4:4 conversion comes first.
    for i, (cut, stop) in enumerate(zip(cuts, ends)):
        graph.append(f'[in{i}]trim=start_frame={cut[0]-first}:end_frame={stop-first},setpts=PTS-STARTPTS,'
                     + shot_filter(cut, w, h, i) + to_rec709 + f'[out{i}]')
    return ';'.join(graph) + ';' + ''.join(f'[out{i}]' for i in range(len(cuts))) + f'concat=n={len(cuts)}'


def prores_hq(w, h):
    """Return encoder options for ProRes 422 HQ.

    Apple's hardware encoder is much faster and slightly closer to the source. Its
    software version loses color detail, so Macs without the hardware keep FFmpeg's.
    """
    hardware = ['-c:v','prores_videotoolbox','-profile:v','hq','-pix_fmt','p210le']
    test = [media_tool('ffmpeg'),'-nostdin','-v','quiet','-f','lavfi','-i',f'color=s={w}x{h}','-frames:v','1',*hardware,'-f','null','-']
    if subprocess.run(test).returncode == 0: return hardware
    return ['-c:v','prores_ks','-profile:v','3','-pix_fmt','yuv422p10le']


def color_filters(path):
    """Return input tagging and Rec.709 conversion filters for a camera file."""
    raw = subprocess.check_output([media_tool('ffprobe'),'-v','error','-select_streams','v:0','-show_entries',
                                   'stream=pix_fmt,color_space,color_transfer,color_primaries','-of','json',str(path)])
    info = (json.loads(raw).get('streams') or [{}])[0]
    def tag(key):
        value = info.get(key)
        return None if value in (None, 'unknown', 'reserved') else value
    before = []
    if not tag('color_space') and str(info.get('pix_fmt')).startswith(('yuv','nv','p0','p2')):
        before.append('colorspace=bt709')  # Otherwise FFmpeg assumes SD coefficients.
    convert = 'scale=out_color_matrix=bt709:out_range=tv'
    hdr = tag('color_transfer') in ('arib-std-b67','smpte2084')
    if hdr or tag('color_primaries') in ('bt2020','smpte431','smpte432'):
        if not tag('color_transfer'): before.append('color_trc=bt709')
        if not tag('color_primaries'): before.append('color_primaries=bt2020')
        convert += ':out_primaries=bt709:out_transfer=bt709'
        if hdr: convert += ':intent=perceptual'  # Roll off highlights instead of clipping them.
    return ('setparams='+':'.join(before)+',' if before else ''), f',{convert},{REC709}'


def local_export(meta, cuts, movie, options, tr=lambda s:s, progress=lambda fraction:None):
    """Export the current edit without creating or changing any Resolve timeline."""
    codec = options.get('codec')
    rate = options.get('rate', 0)
    if codec not in PRESETS or rate not in (0, 8000, 16000):
        raise ValueError(tr('That Quick Export preset is unavailable.'))
    dest = resolve_export_dir(options.get('exportDir'))
    name = sanitize_filename(options.get('filename'))
    w, h, fps, frames = (meta[k] for k in ('w','h','fps','frames'))
    exact = exact_rate(fps)
    cadence = str(exact)
    source, offset = meta['path'], meta['offset']
    ffmpeg = [media_tool('ffmpeg'),'-nostdin','-v','error']
    ext = '.mov' if codec == 'prores' else '.mp4'
    try: tag_input, to_rec709 = color_filters(source)
    except (subprocess.CalledProcessError, ValueError): raise ValueError(tr(MEDIA_ERROR))
    with tempfile.TemporaryDirectory(dir=dest, prefix='.SocialClipper-') as tmp:
        target = Path(tmp)/('video'+ext)
        # One encoder and continuous audio across cuts. Decode a few cuts at a time
        # so a long clip never queues full-resolution frames in memory.
        cmd = ffmpeg + ['-f','rawvideo','-pixel_format','yuv444p10le','-video_size',f'{w}x{h}',
                        '-framerate',cadence,'-i','pipe:0','-ss',str(offset),'-i',source]
        if movie and 'captionBand' in options:
            # Both local overlay sizes use RGB QTRLE, unlike Resolve's YUV ProRes.
            band = options['captionBand']
            overlay = f'overlay=0:{h//4}' if band else 'overlay=0:0'
            cmd += ['-i',str(movie),'-filter_complex',
                    f'[0:v]{REC709}[bg];[2:v]scale={w}:{h//2 if band else h}:out_color_matrix=bt709:out_range=tv,format=yuva444p10le,{REC709}[fg];'
                    f'[bg][fg]{overlay}:format=auto,{REC709}[out]','-map','[out]']
        elif movie:
            cmd += ['-i',str(movie),'-filter_complex',
                    f'[0:v]{REC709}[bg];[2:v]scale={w}:{h},{REC709}[fg];[bg][fg]overlay=format=auto,{REC709}[out]','-map','[out]']
        else:
            cmd += ['-map','0:v','-vf',REC709]
        # Without -r, FFmpeg takes 120000/1001 for 120. The export then runs fast, and
        # long ones gain a frame.
        cmd += ['-map','1:a:0','-af','apad','-t',str(float(frames/exact)),'-r',cadence]
        if codec == 'prores':
            cmd += [*prores_hq(w,h),'-c:a','pcm_s16le']
        else:
            cmd += ['-c:v','libx264' if codec=='h264' else 'libx265','-pix_fmt','yuv420p',
                    '-c:a','aac','-b:a','192k','-movflags','+faststart']
            if codec == 'hevc':
                cmd += ['-tag:v','hvc1','-x265-params','log-level=error']
            cmd += ['-b:v',f'{rate}k'] if rate else ['-crf','18']
        cmd += ['-progress','pipe:1','-nostats',str(target)]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as encoder:
            def report():
                for line in encoder.stdout:
                    if line.startswith(b'frame='):progress(int(line[6:])/frames)
            reader = threading.Thread(target=report,daemon=True)
            reader.start()
            try:
                for i in range(0, len(cuts), CUT_BATCH):
                    batch = cuts[i:i+CUT_BATCH]
                    start = batch[0][0]
                    end = cuts[i+CUT_BATCH][0] if i+CUT_BATCH < len(cuts) else frames
                    graph = cut_graph(batch, end, cadence, w, h, tag_input, to_rec709)
                    # Aim just before the frame so timestamp rounding cannot skip it.
                    seek = max(0, offset+float(start/exact)-.001)
                    subprocess.run(ffmpeg+['-ss',f'{seek:.6f}','-i',source,'-an','-vf',graph,'-fps_mode','passthrough',
                                           '-frames:v',str(end-start),'-pix_fmt','yuv444p10le','-f','rawvideo','pipe:1'],
                                   stdout=encoder.stdin,check=True)
                encoder.stdin.close()
                encoder.wait()
            except subprocess.CalledProcessError:
                raise ValueError(tr(MEDIA_ERROR))
            finally:
                if encoder.poll() is None:encoder.kill()
                reader.join()
        if encoder.returncode:
            raise ValueError(tr(MEDIA_ERROR))
        verify(target,meta,codec,tr)
        output = publish(target,dest/(name+ext),tr)
        return dict(file=str(output),name=output.name,dir=str(dest))
