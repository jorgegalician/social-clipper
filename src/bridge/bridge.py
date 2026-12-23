"""Resolve Studio bridge. Only new duplicate timelines receive tracks."""
import sys, os, re, json, signal, subprocess, time, hashlib, uuid, traceback, tempfile
from datetime import date
from pathlib import Path
from media_tools import media_tool
import framing, math, render

sdk = None
r = None
p = None
CAPTION_TRACKS=('Social Clipper','Caption Studio')
FRAMING_TRACKS=('SC · Framing','SC · Split Top','CS · Framing','CS · Split Top')

ROOT=Path.home()/'Movies'/'Social Clipper'
LANG='en'
ES={
    'Open Resolve Studio and enable local scripting under Preferences → System → General.':'Abre Resolve Studio y activa el scripting local en Preferencias → Sistema → General.',
    'Open a Resolve project first.':'Abre primero un proyecto en Resolve.',
    'Open your Reel on the Edit page.':'Abre tu Reel en la página de Edición.',
    'The project changed. Refresh the timeline list.':'El proyecto cambió. Actualiza la lista de líneas de tiempo.',
    'Wait for the render to finish.':'Espera a que termine el render.',
    'Could not open that timeline.':'No se pudo abrir esa línea de tiempo.',
    'Timeline unavailable. Refresh the list.':'Línea de tiempo no disponible. Actualiza la lista.',
    'Resolve could not store the editable Reel data.':'Resolve no pudo guardar los datos editables del Reel.',
    'In Resolve, click the timeline. Press I at the start and O at the end, then click Load I/O.':'En Resolve, haz clic en la línea de tiempo. Pulsa I al principio y O al final, y luego pulsa Cargar I/O.',
    'Set the Out point after the In point.':'Coloca el punto de salida (O) después del punto de entrada (I).',
    'Choose a video file with embedded audio.':'Elige un archivo de vídeo con audio integrado.',
    render.MEDIA_ERROR:'No se pudo procesar el vídeo. Revisa el archivo original y el espacio libre en disco.',
    'There is no enabled video between I and O. Check the marks and the video tracks in Resolve.':'No hay vídeo activo entre I y O. Revisa las marcas y las pistas de vídeo en Resolve.',
    'This timeline has several clips. Press I at the start and O at the end, then click Load I/O.':'Esta línea de tiempo tiene varios clips. Pulsa I al principio y O al final, y luego pulsa Cargar I/O.',
    'Disable the Social Clipper tracks between I and O, then click Load I/O.':'Desactiva las pistas de Social Clipper entre I y O y pulsa Cargar I/O.',
    'Resolve could not prepare the marked section. Check free disk space. ':'Resolve no pudo preparar el tramo marcado. Comprueba el espacio libre en disco. ',
    'Resolve could not locate the original file.':'Resolve no pudo encontrar el archivo original.',
    'Resolve could not start preparing the marked section. Close any render window in Resolve and try again.':'Resolve no pudo empezar a preparar el tramo marcado. Cierra cualquier ventana de render en Resolve e inténtalo de nuevo.',
    'Could not import the marked section.':'No se pudo importar el tramo marcado.',
    'Open a vertical Reel or mark an episode section with I and O.':'Abre un Reel vertical o marca un tramo del episodio con I y O.',
    'Could not create an analysis bin.':'No se pudo crear la carpeta de análisis.',
    'Could not open analysis bin.':'No se pudo abrir la carpeta de análisis.',
    'Could not import the audio preview.':'No se pudo importar la vista previa de audio.',
    'Resolve could not start transcription. Check the speech model in Extras Download Manager.':'Resolve no pudo iniciar la transcripción. Revisa el modelo de voz en el gestor de descargas.',
    'No speech detected or transcription timed out.':'No se detectó voz o la transcripción agotó el tiempo.',
    'No spoken words detected.':'No se detectaron palabras habladas.',
    'Return to the new timeline.':'Vuelve a la nueva línea de tiempo.',
    'Resolve could not conform the source frame rate. Check the new timeline.':'Resolve no pudo ajustar la tasa de fotogramas. Revisa la nueva línea de tiempo.',
    'Resolve could not set the shot position.':'Resolve no pudo ajustar la posición del plano.',
    'Resolve could not set the split-screen position.':'Resolve no pudo ajustar la pantalla dividida.',
    'Cannot add a video track.':'No se pudo añadir una pista de vídeo.',
    'Could not name the new track.':'No se pudo nombrar la nueva pista.',
    'Your timeline or marks changed. Reload the clip before applying.':'Tu línea de tiempo o marcas cambiaron. Recarga el clip antes de aplicar.',
    'Review your framing cuts.':'Revisa los cortes de encuadre.',
    'Missing overlay.':'Falta la capa de subtítulos.',
    'Could not create a new timeline.':'No se pudo crear una nueva línea de tiempo.',
    'Could not set the vertical resolution.':'No se pudo establecer la resolución vertical.',
    'Check the new timeline settings.':'Revisa los ajustes de la nueva línea de tiempo.',
    'Check the audio in the new timeline.':'Revisa el audio en la nueva línea de tiempo.',
    'Could not hide the old overlay.':'No se pudo ocultar la capa anterior.',
    'Resolve left a gap in the framing track. Export stopped.':'Resolve dejó un hueco en la pista de encuadre. Operación detenida.',
    'Could not import captions.':'No se pudieron importar los subtítulos.',
    'Check the caption duration in the new timeline.':'Revisa la duración de los subtítulos en la nueva línea de tiempo.',
    'Check the exported resolution, audio and duration in ':'Revisa la resolución, el audio y la duración del archivo en ',
    'Choose another filename.':'Elige otro nombre de archivo.',
    'Load the finished Reel before exporting.':'Carga el Reel ya creado antes de exportar.',
    'Wait for the current render to finish.':'Espera a que termine la exportación actual.',
    'That Quick Export preset is unavailable.':'Ese ajuste de exportación rápida no está disponible.',
    'Reload the full Reel before exporting.':'Recarga el Reel completo antes de exportar.',
    'Clear the Reel’s In and Out marks before exporting.':'Limpia las marcas I y O del Reel antes de exportar.',
    'Resolve could not save this project. Export stopped.':'Resolve no pudo guardar el proyecto. Exportación detenida.',
    'Export folder is not valid.':'La carpeta de exportación no es válida.',
    'Return to the Reel and try again.':'Vuelve al Reel e inténtalo de nuevo.',
    'Resolve export did not finish. ':'La exportación de Resolve no terminó. ',
}

class Cancelled(Exception):
    """The app asked this process to stop. Cleanup and rollback still run."""

def stop_on_terminate():
    def stop(*_):
        signal.signal(signal.SIGTERM,signal.SIG_IGN)  # Let cleanup finish once.
        raise Cancelled('Cancelled.')
    signal.signal(signal.SIGTERM,stop)

def progress(fraction):
    print(json.dumps(dict(progress=round(max(0,min(1,fraction)),3))),flush=True)

def tr(message):
    return ES.get(message,message) if LANG=='es' else message

def require(cond,message):
    if not cond: raise ValueError(tr(message))

def parse_fps(raw):
    parts=str(raw or '').split()
    if not parts: raise ValueError('Invalid frame rate')
    val=float(parts[0])
    if not math.isfinite(val) or val<=0: raise ValueError('Invalid frame rate')
    return val

def _atomic_write_text(path,text):
    fd,tmp_name=tempfile.mkstemp(prefix='.'+path.name+'.',suffix='.tmp',dir=path.parent)
    tmp=Path(tmp_name)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as f: f.write(text)
        os.replace(tmp,path)
    except Exception:
        try: tmp.unlink()
        except OSError: pass
        raise

def connect():
    global r,p,t,pool,sdk
    if sdk is None:
        modules='/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting/Modules'
        if modules not in sys.path: sys.path.append(modules)
        try: import DaVinciResolveScript as sdk
        except ImportError:
            require(False,'Open Resolve Studio and enable local scripting under Preferences → System → General.')
    r=sdk.scriptapp('Resolve')
    require(r,'Open Resolve Studio and enable local scripting under Preferences → System → General.')
    p=r.GetProjectManager().GetCurrentProject()
    require(p,'Open a Resolve project first.')
    pool=p.GetMediaPool()
    t=p.GetCurrentTimeline()
    require(t,'Open your Reel on the Edit page.')

def identify():
    return [p.GetUniqueId(),t.GetUniqueId()]

def timelines():
    items=[]
    for i in range(1,p.GetTimelineCount()+1):
        x=p.GetTimelineByIndex(i)
        raw_marks=x.GetMarkInOut()
        marks=raw_marks.get('video') if isinstance(raw_marks,dict) else None
        if not isinstance(marks,dict): marks={}
        seconds=0
        try:
            fps=parse_fps(x.GetSetting('timelineFrameRate'))
            if all(isinstance(marks.get(k),int) and not isinstance(marks.get(k),bool) and marks[k]>=0 for k in ('in','out')) and marks['out']>=marks['in']:
                seconds=(marks['out']-marks['in']+1)/fps
        except (ValueError,TypeError):
            seconds=0
        items.append(dict(uid=x.GetUniqueId(),name=x.GetName(),seconds=seconds))
    return dict(items=items,active=t.GetUniqueId(),project=p.GetUniqueId())

def select(args):
    global t
    if not args.get('uid'):return
    require(args['project']==p.GetUniqueId(),'The project changed. Refresh the timeline list.')
    if args['uid']==t.GetUniqueId():return
    require(not p.IsRenderingInProgress(),'Wait for the render to finish.')
    for i in range(1,p.GetTimelineCount()+1):
        x=p.GetTimelineByIndex(i)
        if x.GetUniqueId()==args['uid']:
            require(p.SetCurrentTimeline(x),'Could not open that timeline.')
            t=x
            return
    raise ValueError(tr('Timeline unavailable. Refresh the list.'))

def snapshot(timeline,d,edits):
    value=json.dumps(dict(key=d['key'],edits=edits),ensure_ascii=False,separators=(',',':'))
    item=timeline.GetMediaPoolItem()
    require(item.SetThirdPartyMetadata({'SocialClipper.v1':value}) and
            item.GetThirdPartyMetadata('SocialClipper.v1')==value,'Resolve could not store the editable Reel data.')

def source_dimensions(media):
    try:
        sw,sh=map(float,str(media.GetClipProperty('Resolution')).lower().split('x'))
        if 0<sw<math.inf and 0<sh<math.inf:return sw,sh
    except ValueError:pass
    return 1920.0,1080.0

def panel_scale(w,h,sw,sh):
    # Fill one half-height panel within the full source frame.
    return max(.5,w*sh/(h*sw))

def visible_height(w,h,sw,sh):
    """Fraction of the source height that fits the frame. Below 1 for sources taller than it."""
    return min(1.0,(sw/sh)/(w/h)) if h and sw and sh else 1.0

def original_framing(clip,w,h,sw,sh):
    """Return [center, zoom, y] when the preview crop can reproduce a clip exactly."""
    def prop(key,default=0):
        value=clip.GetProperty(key)
        return value if _is_num(value) else default
    scaling=clip.GetProperty('Scaling')
    fill=getattr(r,'SCALE_FILL',None)
    if (sw,sh)!=(w,h) and (fill is None or scaling!=fill):return None
    if any(prop(key) for key in ('RotationAngle','AnchorPointX','AnchorPointY','Pitch','Yaw','Distortion',
                                 'CropLeft','CropRight','CropTop','CropBottom')):return None
    if clip.GetProperty('FlipX') or clip.GetProperty('FlipY') or prop('Opacity',100)!=100:return None
    zoom=prop('ZoomX',1)
    if abs(zoom-prop('ZoomY',1))>1e-3 or not 1<=zoom<=3:return None
    x,y=.5-prop('Pan')/(w*zoom),.5+prop('Tilt')/(h*zoom)*visible_height(w,h,sw,sh)
    if abs(x-clamp_center(x,w,h,sw,sh,zoom))>1e-3 or abs(y-clamp_crop_y(y,zoom,visible_height(w,h,sw,sh)))>1e-3:return None
    return [max(0,min(1,x)),zoom,max(0,min(1,y))]

def direct_source(v,left,right,fps):
    """Return the start frame and rate when one camera file covers the range, else None."""
    media=v.GetMediaPoolItem()
    if not media or not v.GetStart()<=left<right<=v.GetEnd():return None
    path=media.GetClipProperty('File Path')
    if not path:return None  # Compound, multicam and Fusion clips have no file.
    require(Path(path).is_file(),'Resolve could not locate the original file.')
    try:sfps=parse_fps(media.GetClipProperty('FPS'))
    except ValueError:return None
    if abs((v.GetSourceEndFrame()-v.GetSourceStartFrame())/sfps-v.GetDuration()/fps)>=.16:return None
    return round(v.GetSourceStartFrame()+(left-v.GetStart())*sfps/fps),sfps

def range_layout(left,right,fps,w,h):
    """Identify the edit between the marks, to notice changes before saving."""
    rows=[left,right,fps,w,h]
    for kind in ('video','audio'):
        for i in range(1,t.GetTrackCount(kind)+1):
            if not t.GetIsTrackEnabled(kind,i):continue
            for x in t.GetItemListInTrack(kind,i):
                if x.GetClipEnabled() and x.GetStart()<right and x.GetEnd()>left:
                    media=x.GetMediaPoolItem()
                    rows.append([kind,i,x.GetName(),x.GetStart(),x.GetEnd(),x.GetSourceStartFrame(),
                                 media.GetUniqueId() if media else None])
    return hashlib.sha256(json.dumps(rows).encode()).hexdigest()[:20]

def describe(marked=None,prepared=None):
    """Describe the clip to edit. Several clips are rendered to one file on load.

    prepared is the range from an earlier load. It is reused, never rendered again.
    """
    global source
    fps=parse_fps(t.GetSetting('timelineFrameRate'))
    raw_marks=t.GetMarkInOut()
    marks=raw_marks.get('video') if isinstance(raw_marks,dict) else None
    if not isinstance(marks,dict): marks={}
    w,h=[int(t.GetSetting('timelineResolution'+key)) for key in ('Width','Height')]
    ready=all(isinstance(marks.get(k),int) and marks[k]>=0 for k in ('in','out'))
    if marked is None: marked=w>=h or ready
    if marked:
        require(ready,'In Resolve, click the timeline. Press I at the start and O at the end, then click Load I/O.')
        left=t.GetStartFrame()+marks['in']
        right=t.GetStartFrame()+marks['out']+1
        require(right>left,'Set the Out point after the In point.')
    clips,framed,overlaid=[],False,False
    for i in range(1,t.GetTrackCount('video')+1):
        if not t.GetIsTrackEnabled('video',i): continue
        name=t.GetTrackName('video',i)
        if name in FRAMING_TRACKS: framed=True
        found=[x for x in t.GetItemListInTrack('video',i)
               if x.GetClipEnabled() and (not marked or x.GetStart()<right and x.GetEnd()>left)]
        if name in CAPTION_TRACKS+FRAMING_TRACKS: overlaid=overlaid or bool(found)
        else: clips+=found
    require(clips,'There is no enabled video between I and O. Check the marks and the video tracks in Resolve.')
    v=clips[0]
    if not marked:left,right=v.GetStart(),v.GetEnd()
    frames=int(right-left)
    require(frames>0,'Set the Out point after the In point.')
    direct=direct_source(v,left,right,fps) if len(clips)==1 else None
    flat=None
    if direct:
        source=v.GetMediaPoolItem()
        path,size=source.GetClipProperty('File Path'),source_dimensions(source)
        start,sfps=direct
    else:
        require(marked,'This timeline has several clips. Press I at the start and O at the end, then click Load I/O.')
        # The render includes every enabled track, so old captions would be burned in.
        require(not overlaid,'Disable the Social Clipper tracks between I and O, then click Load I/O.')
        source=None
        layout=range_layout(left,right,fps,w,h)
        if prepared is not None:
            file=render.range_path(ROOT,prepared.get('file')) if prepared.get('layout')==layout else None
            require(file,'Your timeline or marks changed. Reload the clip before applying.')
        else:file=render.render_range(sys.modules[__name__],frames,fps,w,h)
        path,size,start,sfps=str(file),(w,h),0,fps
        edges={int(edge-left) for x in clips if x.GetMediaPoolItem() for edge in (x.GetStart(),x.GetEnd())}
        flat=dict(file=file.name,layout=layout,edits=sorted(e for e in edges if 0<e<frames))
    if marked:w,h=1080,1920
    require(h>w and w<=2160,'Open a vertical Reel or mark an episode section with I and O.')
    # A range file is named after its contents. Its folder and date can change.
    ranged=render.RANGE_NAME.fullmatch(Path(path).name)
    fingerprint=[*([ranged.group(),0] if ranged else [path,os.stat(path).st_mtime_ns]),start,frames,fps,sfps]
    key=hashlib.sha256(json.dumps(fingerprint).encode()).hexdigest()[:20]
    return dict(id=identify(),name=t.GetName(),key=key,path=path,offset=float(start/render.exact_rate(sfps)),frames=frames,fps=fps,
                panelScale=panel_scale(w,h,*size),size=size,range=flat,
                framing=None if marked or framed else original_framing(v,w,h,*size),
                w=w,h=h,pan=0 if marked else v.GetProperty('Pan') or 0,record=int(left),marked=marked,
                start=start,sfps=sfps,relative=int(left-t.GetStartFrame()))

def stamp(s):
    h,m,sec,f=map(int,s.replace(';',':').split(':'))
    return h*3600+m*60+sec+f/30

def transcribe(video):
    original=pool.GetCurrentFolder()
    temp=pool.AddSubFolder(pool.GetRootFolder(),'Social Clipper analysis '+uuid.uuid4().hex[:8])
    require(temp,'Could not create an analysis bin.')
    try:
        require(pool.SetCurrentFolder(temp),'Could not open analysis bin.')
        items=pool.ImportMedia([str(video)])
        require(items,'Could not import the audio preview.')
        clip=items[0]
        pool.SetCurrentFolder(original)
        require(clip.TranscribeAudio(True),'Resolve could not start transcription. Check the speech model in Extras Download Manager.')
        dur=0.0
        try: dur=int(clip.GetClipProperty('Frames'))/parse_fps(clip.GetClipProperty('FPS'))
        except (TypeError,ValueError):
            try: dur=stamp(str(clip.GetClipProperty('Duration')))
            except (TypeError,ValueError): dur=0.0
        polls=max(180,int(math.ceil(max(0.0,dur))))
        for _ in range(polls):
            time.sleep(2)
            result=clip.GetTranscription()
            if result and result.get('segments'):
                return [[round(stamp(x['start']),4),round(stamp(x['end']),4),x['text'].strip()]
                        for s in result['segments'] for x in s['words'] if x['text'].strip() not in ('','(...)')]
        raise ValueError(tr('No speech detected or transcription timed out.'))
    finally:
        if pool.GetCurrentFolder().GetUniqueId()==temp.GetUniqueId(): pool.SetCurrentFolder(original)
        if not temp.GetSubFolderList() and all(x.GetClipProperty('File Path')==str(video) for x in temp.GetClipList()):
            pool.DeleteFolders([temp])

def has_audio(path):
    try:
        raw=subprocess.check_output([media_tool('ffprobe'),'-v','error','-show_entries','stream=codec_type','-of','json',path])
        return any(s.get('codec_type')=='audio' for s in json.loads(raw).get('streams',[]))
    except (subprocess.CalledProcessError,ValueError):
        return True  # Unreadable file. Report that instead of blaming its audio.

def load(marked=None):
    d=describe(marked)
    cache=ROOT/'Drafts'/d['key']
    cache.mkdir(parents=True,exist_ok=True)
    video=cache/'preview-v4.mp4'
    data=cache/'words.json'
    def _valid_file(f,min_size=1):
        try: return f.is_file() and f.stat().st_size>=min_size
        except OSError: return False
    if not _valid_file(video,1024):
        dur=d['frames']/d['fps']
        dur_s=f'{dur:.6f}'
        coarse=max(0.0,d['offset']-2.0)
        fine=d['offset']-coarse
        tmp_id=uuid.uuid4().hex[:8]
        tmp_video=cache/f'.{video.stem}.{tmp_id}.mp4'
        # Output -ss trims after filtering, so the fades include the fine seek.
        # Suppress short speech remnants at the in-point without shifting audio.
        fade_in=min(0.035,dur/2)
        fade_out=min(0.005,dur/2)
        audio=('aresample=48000:async=1:first_pts=0,apad,'
               f'afade=t=in:st={fine:.6f}:d={fade_in:.6f}:curve=cub,'
               f'afade=t=out:st={fine+dur-fade_out:.6f}:d={fade_out:.6f}')
        try:
            subprocess.run([
                media_tool('ffmpeg'),'-nostdin','-loglevel','error','-y',
                '-ss',f'{coarse:.6f}','-i',d['path'],
                '-ss',f'{fine:.6f}','-t',dur_s,'-map','0:v:0','-map','0:a:0',
                '-vf','scale=960:-2,fps=30,setpts=PTS-STARTPTS',
                '-af',audio,
                '-c:v','libx264','-preset','veryfast','-crf','20','-bf','0','-g','15','-pix_fmt','yuv420p',
                '-c:a','aac','-b:a','128k','-write_tmcd','0','-metadata','timecode=00:00:00:00','-movflags','+faststart',str(tmp_video)
            ],check=True)
            os.replace(tmp_video,video)
        except subprocess.CalledProcessError:
            require(has_audio(d['path']),'Choose a video file with embedded audio.')
            raise ValueError(tr(render.MEDIA_ERROR))
        finally:
            tmp_video.unlink(missing_ok=True)
    def _valid_words(obj):
        return (isinstance(obj,list) and bool(obj) and all(
            isinstance(w,list) and len(w)==3 and _is_num(w[0]) and _is_num(w[1]) and isinstance(w[2],str)
            for w in obj))
    words=None
    if data.exists():
        try:
            loaded=json.loads(data.read_text(encoding='utf-8'))
            if _valid_words(loaded): words=loaded
        except (OSError,ValueError):
            words=None
    # Finding faces does not need the words, so it runs while Resolve transcribes.
    faces=framing.start_faces(video)
    try:
        if words is None:
            words=transcribe(video)
            require(words,'No spoken words detected.')
            _atomic_write_text(data,json.dumps(words))
        d['words']=words
        d['video']=str(video)
        try:d.update(framing.analyze(video,d,faces))
        except (OSError,ValueError,TypeError,IndexError,ZeroDivisionError,subprocess.SubprocessError):
            d.update(centers=[.32,.68],shots=[[0,0]],reliable=False)
    finally:
        if faces:faces.stop()
    if not d['marked']:
        media_item=t.GetMediaPoolItem()
        raw=media_item.GetThirdPartyMetadata('SocialClipper.v1') or media_item.GetThirdPartyMetadata('CaptionStudio.v1')
        if raw:
            try:
                stored=json.loads(raw)
                if isinstance(stored,dict) and stored.get('key')==d['key'] and 'edits' in stored:d['saved']=stored['edits']
            except ValueError:
                pass
    render_name=Path(d.pop('path')).name
    if render.RANGE_NAME.fullmatch(render_name):d['render']=render_name
    return d

def place(new,media,record,first,length,ratio,track=None):
    # Resolve treats append endFrame as exclusive, in source-frame units.
    args=dict(mediaPoolItem=media,startFrame=round(first),endFrame=round(first)+math.ceil(length*ratio-1e-7),recordFrame=record)
    if track:args.update(trackIndex=track,mediaType=1)
    require(p.GetCurrentTimeline().GetUniqueId()==new.GetUniqueId(),'Return to the new timeline.')
    items=pool.AppendToTimeline([args])
    require(items and items[0].GetStart()==record and items[0].GetDuration()==length,
            'Resolve could not conform the source frame rate. Check the new timeline.')
    return items[0]

def clamp_center(center,w,h,sw,sh,zoom=1.0):
    c=float(center)
    if h and sw and sh and w>0 and h>0 and sw>0 and sh>0 and zoom>0:
        scale_factor=(sw/sh)/(w/h)
        vis_w=1.0/(max(1.0,scale_factor)*zoom)
        half_w=min(0.5,vis_w/2.0)
        return max(half_w,min(1.0-half_w,c))
    return max(0.0,min(1.0,c))

def clamp_crop_y(crop_y,zoom=1.0,visible=1.0):
    y=float(crop_y)
    z=max(1.0,float(zoom))
    half_h=min(0.5,0.5*visible/z)
    return max(half_h,min(1.0-half_h,y))

def crop(clip,center,width,h=None,sw=None,sh=None,zoom=1.0,crop_y=0.5):
    z=max(1.0,min(4.0,float(zoom)))
    eff_center=clamp_center(center,width,h,sw,sh,z)
    ok=clip.SetProperty('Scaling',r.SCALE_FILL) and clip.SetProperty('Pan',(0.5-eff_center)*width*z)
    visible=visible_height(width,h,sw,sh)
    tilt=(clamp_crop_y(crop_y,z,visible)-0.5)*h/visible*z if h else 0.0
    if z>1.0001 or abs(tilt)>.01:
        ok=ok and clip.SetProperty('ZoomX',z) and clip.SetProperty('ZoomY',z) and clip.SetProperty('Tilt',tilt)
    require(ok,'Resolve could not set the shot position.')

def crop_split(clip,center,w,h,sw,sh,is_top,zoom=0.68,face_y=0.28,other_center=None):
    zoom=max(panel_scale(w,h,sw,sh),min(3.0,float(zoom)))
    rend_h=h*zoom
    half_h=rend_h/2.0
    vis_h=1.0/(2.0*zoom)
    src_top=max(0.0,min(1.0-vis_h,float(face_y)-0.42*vis_h))
    top_margin=src_top*rend_h
    scale_factor=(sw/sh)/(w/h)
    radius=min(0.5,0.5/(scale_factor*zoom))
    eff_center=max(radius,min(1.0-radius,center))
    if is_top:
        tilt=(h/2.0+top_margin)-half_h
        cb=max(0.0,(half_h-tilt)/(zoom*scale_factor))
    else:
        tilt=top_margin-half_h
        cb=0.0
    ok=(clip.SetProperty('Scaling',r.SCALE_FILL) and clip.SetProperty('ZoomX',zoom) and clip.SetProperty('ZoomY',zoom)
        and clip.SetProperty('Pan',(0.5-eff_center)*w*zoom) and clip.SetProperty('Tilt',tilt)
        and clip.SetProperty('CropTop',0.0) and clip.SetProperty('CropBottom',cb))
    require(ok,'Resolve could not set the split-screen position.')

def _is_num(v):
    return isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v)

def valid_cut(s):
    if not isinstance(s,list) or len(s)<2 or not isinstance(s[0],int) or isinstance(s[0],bool):return False
    if len(s)==2 and _is_num(s[1]):return 0<=s[1]<=1
    if len(s)==4 and all(_is_num(v) for v in s[1:]):
        return 0<=s[1]<=1 and 1.0<=s[2]<=4.0 and 0<=s[3]<=1
    if len(s) in (4,5,7,8) and s[1]=='split' and all(_is_num(v) for v in s[2:]):
        if not (0<=s[2]<=1 and 0<=s[3]<=1):return False
        if len(s)>=5 and not (0.5<=s[4]<=4):return False
        if len(s)>=7 and not (0<=s[5]<=1 and 0<=s[6]<=1):return False
        if len(s)==8 and not (0.5<=s[7]<=4):return False
        return True
    return False

def track(new,label):
    require(new.AddTrack('video'),'Cannot add a video track.')
    n=new.GetTrackCount('video')
    require(new.SetTrackName('video',n,label),'Could not name the new track.')
    return n

def current(d):
    cur=describe(d['marked'],d.get('range') or {})
    require(all(cur[k]==d[k] for k in ('id','key','record','w','h')),'Your timeline or marks changed. Reload the clip before applying.')
    return cur

def transcribe_again(d):
    cache=ROOT/'Drafts'/current(d)['key']
    video=cache/'preview-v4.mp4'
    require(video.is_file(),'Your timeline or marks changed. Reload the clip before applying.')
    words=transcribe(video)
    require(words,'No spoken words detected.')
    _atomic_write_text(cache/'words.json',json.dumps(words))
    return dict(words=words)

def validate_edits(d):
    cur=current(d)
    shots=d.get('cuts',[])
    require(isinstance(shots,list) and all(valid_cut(s) for s in shots),'Review your framing cuts.')
    bounds=[s[0] for s in shots]+[cur['frames']]
    require(not shots or (bounds[0]==0 and all(a<b for a,b in zip(bounds,bounds[1:]))),'Review your framing cuts.')
    sw,sh=cur['size']
    movie=Path(d['movie']).resolve() if d.get('movie') else None
    require(not movie or movie.parent==ROOT.resolve() and movie.is_file() and movie.suffix=='.mov','Missing overlay.')
    return cur,shots,bounds,sw,sh,movie

def file_only(d):
    cur,shots,bounds,sw,sh,movie=validate_edits(d)
    require(shots,'Review your framing cuts.')
    return render.local_export(cur,shots,movie,d,tr,progress)

def unique_timeline_name(raw):
    base=re.sub(r'[\r\n\t]+',' ',str(raw or '')).strip()[:80].strip() or render.default_name()
    existing={tl.GetName() for i in range(1,p.GetTimelineCount()+1) if (tl:=p.GetTimelineByIndex(i))}
    if base not in existing:return base
    for n in range(2,10000):
        candidate=f'{base} {n}'
        if candidate not in existing:return candidate
    raise ValueError(tr('Choose another filename.'))

def import_range(cur):
    """Keep a rendered range beside the captions and add it to the media pool.

    Resolve returns the existing item if another Reel already uses this file, so
    never delete it when a save fails.
    """
    path=ROOT/cur['range']['file']
    if Path(cur['path'])!=path:os.replace(cur['path'],path)
    items=pool.ImportMedia([str(path)])
    require(items,'Could not import the marked section.')
    return items[0]

def apply(d):
    global source
    cur,shots,bounds,sw,sh,movie=validate_edits(d)
    name=unique_timeline_name(d.get('timelineName'))
    orig_timeline=t
    new=pool.CreateEmptyTimeline(name) if cur['marked'] else t.DuplicateTimeline(name)
    require(new,'Could not create a new timeline.')
    imported_items=None
    import_attempted=False
    try:
        require(p.SetCurrentTimeline(new),'Could not create a new timeline.')
        ratio=cur['sfps']/cur['fps']
        if cur['range']:source=import_range(cur)
        if cur['marked']:
            require(new.SetSettings(dict(useCustomSettings='1',timelineResolutionWidth='1080',timelineResolutionHeight='1920',
                                        timelineOutputResMatchTimelineRes='1')),
                    'Could not set the vertical resolution.')
            require(int(new.GetSetting('timelineResolutionWidth'))==1080 and int(new.GetSetting('timelineResolutionHeight'))==1920
                    and abs(parse_fps(new.GetSetting('timelineFrameRate'))-cur['fps'])<1e-3,'Check the new timeline settings.')
            record=new.GetStartFrame()
            base=place(new,source,record,cur['start'],cur['frames'],ratio)
            if shots and shots[0][1]=='split':
                crop(base,shots[0][2],cur['w'],cur['h'],sw,sh)
            elif shots and len(shots[0])==4:
                crop(base,shots[0][1],cur['w'],cur['h'],sw,sh,shots[0][2],shots[0][3])
            else:
                crop(base,shots[0][1] if shots else .5,cur['w'],cur['h'],sw,sh)
            require(any(a.GetDuration()==cur['frames'] and a.GetStart()==record for i in range(1,new.GetTrackCount('audio')+1)
                        for a in new.GetItemListInTrack('audio',i)),'Check the audio in the new timeline.')
        else:
            record=cur['record']
            for i in range(1,new.GetTrackCount('video')+1):
                # Without new cuts, keep whatever framing the Reel already shows.
                if new.GetTrackName('video',i) in CAPTION_TRACKS+(FRAMING_TRACKS if shots else ()):
                    require(new.SetTrackEnable('video',i,False),'Could not hide the old overlay.')
        if shots:
            n=track(new,'SC · Framing')
            has_split=any(s[1]=='split' for s in shots)
            n_top=track(new,'SC · Split Top') if has_split else None
            for s,end in zip(shots,bounds[1:]):
                start=s[0]
                item=place(new,source,record+start,cur['start']+start*ratio,end-start,ratio,n)
                if s[1]=='split':
                    sz_top=s[4] if len(s)>=5 else 0.68
                    sz_bot=s[7] if len(s)==8 else sz_top
                    fy_top=s[5] if len(s)>=7 else 0.28
                    fy_bot=s[6] if len(s)>=7 else 0.28
                    crop_split(item,s[3],cur['w'],cur['h'],sw,sh,False,sz_bot,fy_bot,s[2])
                    top_item=place(new,source,record+start,cur['start']+start*ratio,end-start,ratio,n_top)
                    crop_split(top_item,s[2],cur['w'],cur['h'],sw,sh,True,sz_top,fy_top,s[3])
                elif len(s)==4:
                    crop(item,s[1],cur['w'],cur['h'],sw,sh,s[2],s[3])
                else:
                    crop(item,s[1],cur['w'],cur['h'],sw,sh)
            actual=sorted(new.GetItemListInTrack('video',n),key=lambda x:x.GetStart())
            require([(a.GetStart()-record,a.GetEnd()-record) for a in actual]==list(zip(bounds,bounds[1:])),
                    'Resolve left a gap in the framing track. Export stopped.')
        if movie:
            n=track(new,'Social Clipper')
            import_attempted=True
            items=pool.ImportMedia([str(movie)])
            require(items,'Could not import captions.')
            imported_items=items
            require(p.GetCurrentTimeline().GetUniqueId()==new.GetUniqueId(),'Return to the new timeline.')
            out=pool.AppendToTimeline([dict(mediaPoolItem=items[0],recordFrame=record,trackIndex=n,mediaType=1)])
            require(out and out[0].GetDuration()==cur['frames'] and out[0].GetStart()==record,'Check the caption duration in the new timeline.')
            placed=new.GetItemListInTrack('video',n) or []
            require(any(c.GetStart()==record and c.GetDuration()==cur['frames'] for c in placed),'Check the caption duration in the new timeline.')
        if d.get('edits'):snapshot(new,d,d['edits'])
        return dict(name=name,id=[p.GetUniqueId(),new.GetUniqueId()],record=record,marked=False)
    except Exception as err:
        try: p.SetCurrentTimeline(orig_timeline)
        except Exception: pass
        deleted_tl=False
        try: deleted_tl=bool(pool.DeleteTimelines([new]))
        except Exception: pass
        deleted_clips=True
        if imported_items:
            deleted_clips=False
            try: deleted_clips=bool(pool.DeleteClips(imported_items))
            except Exception: pass
        if (imported_items and not (deleted_tl and deleted_clips)) or (import_attempted and not imported_items):
            err.keep_movie=True
        raise

CAPTION_NAME=re.compile(r'Captions-[0-9A-F]{8}\.mov')

def reel_media():
    """Return the movies that saved Reels link to, by name."""
    return {f.name:f for f in ROOT.glob('*.mov') if CAPTION_NAME.fullmatch(f.name) or render.RANGE_NAME.fullmatch(f.name)}

def read_media():
    """Return the recorded uses of each file.

    A file with any unreadable use is left out, so it counts as unknown and not as unused.
    """
    def valid(use):
        return (isinstance(use,dict) and all(isinstance(use.get(k),str) for k in ('projectId','project','checked'))
                and isinstance(use.get('used'),bool) and isinstance(use.get('timelines'),list)
                and all(isinstance(x,str) for x in use['timelines']))
    try:data=json.loads((ROOT/'media.json').read_text(encoding='utf-8'))
    except (OSError,ValueError):return {}
    if not isinstance(data,dict):return {}
    return {name:entry['usedBy'] for name,entry in data.items()
            if isinstance(entry,dict) and isinstance(entry.get('usedBy'),list) and entry['usedBy'] and all(map(valid,entry['usedBy']))}

def media_uses(names):
    """Find which files the open project uses, as {name: timeline names}. Only reads from Resolve.

    Resolve returns None when a call fails. That must stop the scan, because a
    timeline that was not read could still use a file.
    """
    def read(value):
        if value is None:raise RuntimeError('Resolve did not return the project media.')
        return value
    uses={}
    # Usage also counts clips inside compound clips, which the timelines do not list.
    folders=[read(pool.GetRootFolder())]
    while folders:
        folder=folders.pop()
        folders+=read(folder.GetSubFolderList())
        for item in read(folder.GetClipList()):
            name=Path(item.GetClipProperty('File Path') or '').name
            if name in names and str(item.GetClipProperty('Usage') or 0)!='0':uses.setdefault(name,[])
    for i in range(1,read(p.GetTimelineCount())+1):
        timeline=read(p.GetTimelineByIndex(i))
        for kind in ('video','audio'):
            for n in range(1,read(timeline.GetTrackCount(kind))+1):
                for clip in read(timeline.GetItemListInTrack(kind,n)):
                    item=clip.GetMediaPoolItem()
                    # A clip keeps its file name when its media pool item is gone.
                    name=Path(item.GetClipProperty('File Path') or '').name if item else clip.GetName()
                    if name in names:
                        found=uses.setdefault(name,[])
                        if timeline.GetName() not in found:found.append(timeline.GetName())
    return uses

def track_media():
    """Record which files the open project uses. Records of other projects are kept."""
    files=reel_media()
    if not files:return
    project,uses,known=p.GetUniqueId(),media_uses(files),read_media()
    data={}
    for name in sorted(files):
        entry=[use for use in known.get(name,[]) if use['projectId']!=project]
        # A file this project never used stays unknown.
        if name in uses or len(entry)<len(known.get(name,[])):
            entry.append(dict(projectId=project,project=p.GetName(),used=name in uses,timelines=uses.get(name,[]),
                              checked=date.today().isoformat()))
        if entry:data[name]=dict(usedBy=entry)
    _atomic_write_text(ROOT/'media.json',json.dumps(data,ensure_ascii=False,indent=1))

def media_report(args):
    """List the files for Settings. project is None if the open project could not be checked."""
    checked=None
    try:
        try:connect()
        except ValueError:pass  # A project without timelines can still be checked.
        if p:
            track_media()
            checked=p.GetName()
    except Exception:traceback.print_exc()
    known,files=read_media(),[]
    for name,file in reel_media().items():
        uses=known.get(name,[])
        state='used' if name==args.get('open') or any(x['used'] for x in uses) else 'unused' if uses else 'unknown'
        files.append(dict(name=name,size=file.stat().st_size,state=state,
                          uses=[{k:x[k] for k in ('project','timelines','checked')} for x in uses if x['used'] or state=='unused']))
    return dict(project=checked,files=sorted(files,key=lambda x:-x['size']))

def reply(result,track=False):
    """Send the result first, so a problem while tracking cannot undo a finished save or load."""
    print(json.dumps(result),flush=True)
    if track:
        try:track_media()
        except Exception:traceback.print_exc()

if __name__=='__main__':
    stop_on_terminate()
    try:
        action=sys.argv[1]
        args=json.load(sys.stdin) if not sys.stdin.isatty() else {}
        if args.get('lang') in ('en','es'):LANG=args['lang']
        if action=='media':
            reply(media_report(args))
            sys.exit()
        connect()
        if action=='list':result=timelines()
        elif action=='export':result=render.export(sys.modules[__name__],args)
        elif action=='apply':result=apply(args)
        elif action=='fileOnly':result=file_only(args)
        elif action=='transcribe':result=transcribe_again(args)
        else:
            select(args)
            result=load(True if action=='marks' else None)
        signal.signal(signal.SIGTERM,signal.SIG_IGN)  # Too late to cancel.
        reply(result,track=action in ('apply','load','marks'))
    except Exception as e:
        traceback.print_exc()
        err_out=dict(error=str(e))
        if getattr(e,'keep_movie',False): err_out['keepMovie']=True
        if isinstance(e,Cancelled): err_out['cancelled']=True
        print(json.dumps(err_out))
