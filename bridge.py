"""Resolve Studio bridge. Only new duplicate timelines receive tracks."""
import sys, os, json, subprocess, time, hashlib, uuid, traceback
from pathlib import Path
sys.path.append('/Library/Application Support/Blackmagic Design/DaVinci Resolve/Developer/Scripting/Modules')
import DaVinciResolveScript as sdk
import framing, math, render

ROOT=Path.home()/'Movies'/'Caption Studio'
ROOT.mkdir(parents=True,exist_ok=True)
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
    'Set I and O inside one continuous camera shot and click Load I/O.':'Marca I y O dentro de un único plano continuo y pulsa Cargar I/O.',
    'Keep both marks inside one continuous camera clip.':'Mantén ambas marcas dentro de un único clip continuo.',
    'Choose a video file with embedded audio.':'Elige un archivo de vídeo con audio integrado.',
    'Resolve could not locate the original file.':'Resolve no pudo encontrar el archivo original.',
    'Set I and O up to three minutes apart.':'Marca I y O con un máximo de tres minutos de duración.',
    'Use a normal-speed clip.':'Usa un clip a velocidad normal.',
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

def tr(message):
    return ES.get(message,message) if LANG=='es' else message

def require(cond,message):
    if not cond: raise ValueError(tr(message))

def connect():
    global r,p,t,pool
    r=sdk.scriptapp('Resolve')
    require(r,'Open Resolve Studio and enable local scripting under Preferences → System → General.')
    p=r.GetProjectManager().GetCurrentProject()
    require(p,'Open a Resolve project first.')
    t=p.GetCurrentTimeline()
    require(t,'Open your Reel on the Edit page.')
    pool=p.GetMediaPool()

def identify():
    return [p.GetUniqueId(),t.GetUniqueId()]

def timelines():
    items=[]
    for i in range(1,p.GetTimelineCount()+1):
        x=p.GetTimelineByIndex(i)
        marks=x.GetMarkInOut().get('video',{})
        fps=float(x.GetSetting('timelineFrameRate'))
        seconds=(marks['out']-marks['in']+1)/fps if 'in' in marks and 'out' in marks and marks['in']>=0 else 0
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
    require(item.SetThirdPartyMetadata({'CaptionStudio.v1':value}) and
            item.GetThirdPartyMetadata('CaptionStudio.v1')==value,'Resolve could not store the editable Reel data.')

def describe(marked=None):
    global source
    fps=float(str(t.GetSetting('timelineFrameRate')).split()[0])
    marks=t.GetMarkInOut().get('video',{})
    w,h=[int(t.GetSetting('timelineResolution'+key)) for key in ('Width','Height')]
    ready=all(isinstance(marks.get(k),int) and marks[k]>=0 for k in ('in','out'))
    if marked is None: marked=w>=h or ready
    if marked:
        require(ready,'In Resolve, click the timeline. Press I at the start and O at the end, then click Load I/O.')
        left=t.GetStartFrame()+marks['in']
        right=t.GetStartFrame()+marks['out']+1
        require(right>left,'Set the Out point after the In point.')
    clips=[]
    for i in range(1,t.GetTrackCount('video')+1):
        if t.GetTrackName('video',i) in ('Caption Studio','CS · Framing','CS · Split Top') or not t.GetIsTrackEnabled('video',i): continue
        for x in t.GetItemListInTrack('video',i):
            if x.GetClipEnabled() and (not marked or x.GetStart()<right and x.GetEnd()>left):clips.append(x)
    require(len(clips)==1,'Set I and O inside one continuous camera shot and click Load I/O.')
    v=clips[0]
    if not marked:left,right=v.GetStart(),v.GetEnd()
    require(v.GetStart()<=left<right<=v.GetEnd(),'Keep both marks inside one continuous camera clip.')
    source=v.GetMediaPoolItem()
    require(source,'Choose a video file with embedded audio.')
    path=source.GetClipProperty('File Path')
    require(path and Path(path).is_file(),'Resolve could not locate the original file.')
    frames=int(right-left)
    require(0<frames<=fps*180,'Set I and O up to three minutes apart.')
    sfps=float(source.GetClipProperty('FPS'))
    require(abs((v.GetSourceEndFrame()-v.GetSourceStartFrame())/sfps-v.GetDuration()/fps)<.16,'Use a normal-speed clip.')
    start=round(v.GetSourceStartFrame()+(left-v.GetStart())*sfps/fps)
    if marked:w,h=1080,1920
    require(h>w and w<=2160,'Open a vertical Reel or mark an episode section with I and O.')
    fingerprint=[path,os.stat(path).st_mtime_ns,start,frames,fps,sfps]
    key=hashlib.sha256(json.dumps(fingerprint).encode()).hexdigest()[:20]
    return dict(id=identify(),name=t.GetName(),key=key,path=path,offset=start/sfps,frames=frames,fps=fps,
                w=w,h=h,pan=0 if marked else v.GetProperty('Pan') or 0,record=int(left),marked=marked,
                start=start,sfps=sfps,relative=int(left-t.GetStartFrame()))

def stamp(s):
    h,m,sec,f=map(int,s.replace(';',':').split(':'))
    return h*3600+m*60+sec+f/30

def transcribe(video):
    original=pool.GetCurrentFolder()
    temp=pool.AddSubFolder(pool.GetRootFolder(),'Caption Studio analysis '+uuid.uuid4().hex[:8])
    require(temp,'Could not create an analysis bin.')
    try:
        require(pool.SetCurrentFolder(temp),'Could not open analysis bin.')
        items=pool.ImportMedia([str(video)])
        require(items,'Could not import the audio preview.')
        clip=items[0]
        pool.SetCurrentFolder(original)
        require(clip.TranscribeAudio(True),'Resolve could not start transcription. Check the speech model in Extras Download Manager.')
        for _ in range(180):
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

def load(marked=None):
    d=describe(marked)
    cache=ROOT/'Drafts'/d['key']
    cache.mkdir(parents=True,exist_ok=True)
    video=cache/'preview-v2.mp4'
    audio=cache/'preview-v2.wav'
    data=cache/'words.json'
    if not video.exists() or not audio.exists():
        dur=d['frames']/d['fps']
        dur_s=f'{dur:.6f}'
        coarse=max(0.0,d['offset']-2.0)
        fine=d['offset']-coarse
        subprocess.run([
            '/opt/homebrew/bin/ffmpeg','-nostdin','-loglevel','error','-y',
            '-ss',f'{coarse:.6f}','-i',d['path'],
            '-ss',f'{fine:.6f}','-t',dur_s,'-map','0:v:0','-map','0:a:0',
            '-vf','scale=960:-2,fps=30,setpts=PTS-STARTPTS',
            '-af','aresample=48000:async=1:first_pts=0,apad',
            '-c:v','libx264','-preset','veryfast','-crf','20','-bf','0','-g','15','-pix_fmt','yuv420p',
            '-c:a','aac','-b:a','128k','-movflags','+faststart',str(video),
            '-ss',f'{fine:.6f}','-t',dur_s,'-map','0:a:0',
            '-af','aresample=48000:async=1:first_pts=0,apad',
            '-c:a','pcm_s16le','-ac','2','-ar','48000',str(audio)
        ],check=True)
    if not data.exists():
        words=transcribe(video)
        require(words,'No spoken words detected.')
        data.write_text(json.dumps(words))
    d['words']=json.loads(data.read_text())
    d['video']=str(video)
    d['audio']=str(audio)
    try:d.update(framing.analyze(video,d))
    except (OSError,ValueError,subprocess.SubprocessError):
        d.update(centers=[.32,.68],shots=[[0,0]],reliable=False)
    if not d['marked']:
        raw=t.GetMediaPoolItem().GetThirdPartyMetadata('CaptionStudio.v1')
        if raw:
            stored=json.loads(raw)
            if stored.get('key')==d['key']:d['saved']=stored['edits']
    d.pop('path')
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

def crop(clip,center,width):
    require(clip.SetProperty('Scaling',r.SCALE_FILL) and clip.SetProperty('Pan',(0.5-center)*width),
            'Resolve could not set the shot position.')

def crop_split(clip,center,w,h,sw,sh,is_top,zoom=0.68,face_y=0.28):
    zoom=max(0.55,min(1.25,float(zoom)))
    rend_h=h*zoom
    half_h=rend_h/2.0
    vis_h=1.0/(2.0*zoom)
    src_top=max(0.0,min(1.0-vis_h,float(face_y)-0.42*vis_h))
    top_margin=src_top*rend_h
    scale_factor=(sw/sh)/(w/h)
    vis_w=1.0/(scale_factor*zoom)
    half_w=min(0.5,vis_w/2.0)
    eff_center=max(half_w,min(1.0-half_w,float(center)))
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

def valid_cut(s):
    if not isinstance(s,list) or len(s)<2 or not isinstance(s[0],int):return False
    if len(s)==2 and isinstance(s[1],(int,float)):return 0<=s[1]<=1
    if len(s) in (4,5,7) and s[1]=='split' and all(isinstance(v,(int,float)) for v in s[2:]):
        if not (0<=s[2]<=1 and 0<=s[3]<=1):return False
        if len(s)>=5 and not (0.5<=s[4]<=1.3):return False
        if len(s)==7 and not (0<=s[5]<=1 and 0<=s[6]<=1):return False
        return True
    return False

def track(new,label):
    require(new.AddTrack('video'),'Cannot add a video track.')
    n=new.GetTrackCount('video')
    require(new.SetTrackName('video',n,label),'Could not name the new track.')
    return n

def apply(d):
    cur=describe(d['marked'])
    require(all(cur[k]==d[k] for k in ('id','key','record','w','h')),'Your timeline or marks changed. Reload the clip before applying.')
    shots=d.get('cuts',[])
    bounds=[s[0] for s in shots]+[cur['frames']]
    require(not shots or (bounds[0]==0 and all(isinstance(a,int) and a<b for a,b in zip(bounds,bounds[1:]))
                          and all(valid_cut(s) for s in shots)),'Review your framing cuts.')
    res_str=str(source.GetClipProperty('Resolution') or '1920x1080')
    try:sw,sh=map(float,res_str.lower().split('x'))
    except ValueError:sw,sh=1920.0,1080.0
    movie=Path(d['movie']).resolve() if d.get('movie') else None
    require(not movie or movie.parent==ROOT and movie.is_file() and movie.suffix=='.mov','Missing overlay.')
    name=('Reel' if cur['marked'] else t.GetName().split(' · CS ')[0])+' · CS '+d['style']+' '+time.strftime('%H%M%S')
    new=pool.CreateEmptyTimeline(name) if cur['marked'] else t.DuplicateTimeline(name)
    require(new and p.SetCurrentTimeline(new),'Could not create a new timeline.')
    ratio=cur['sfps']/cur['fps']
    if cur['marked']:
        require(new.SetSettings(dict(useCustomSettings='1',timelineResolutionWidth='1080',timelineResolutionHeight='1920',
                                    timelineOutputResMatchTimelineRes='1')),
                'Could not set the vertical resolution.')
        require(int(new.GetSetting('timelineResolutionWidth'))==1080 and int(new.GetSetting('timelineResolutionHeight'))==1920
                and float(new.GetSetting('timelineFrameRate'))==cur['fps'],'Check the new timeline settings.')
        record=new.GetStartFrame()
        base=place(new,source,record,cur['start'],cur['frames'],ratio)
        first_c=shots[0][2] if shots and shots[0][1]=='split' else (shots[0][1] if shots else .5)
        crop(base,first_c,cur['w'])
        require(any(a.GetDuration()==cur['frames'] and a.GetStart()==record for i in range(1,new.GetTrackCount('audio')+1)
                    for a in new.GetItemListInTrack('audio',i)),'Check the audio in the new timeline.')
    else:
        record=cur['record']
        for i in range(1,new.GetTrackCount('video')+1):
            if new.GetTrackName('video',i) in ('Caption Studio','CS · Framing','CS · Split Top'):
                require(new.SetTrackEnable('video',i,False),'Could not hide the old overlay.')
    if shots:
        n=track(new,'CS · Framing')
        has_split=any(s[1]=='split' for s in shots)
        n_top=track(new,'CS · Split Top') if has_split else None
        for s,end in zip(shots,bounds[1:]):
            start=s[0]
            item=place(new,source,record+start,cur['start']+start*ratio,end-start,ratio,n)
            if s[1]=='split':
                sz=s[4] if len(s)>=5 else 0.68
                fy_top=s[5] if len(s)==7 else 0.28
                fy_bot=s[6] if len(s)==7 else 0.28
                crop_split(item,s[3],cur['w'],cur['h'],sw,sh,False,sz,fy_bot)
                top_item=place(new,source,record+start,cur['start']+start*ratio,end-start,ratio,n_top)
                crop_split(top_item,s[2],cur['w'],cur['h'],sw,sh,True,sz,fy_top)
            else:
                crop(item,s[1],cur['w'])
        actual=sorted(new.GetItemListInTrack('video',n),key=lambda x:x.GetStart())
        require([(a.GetStart()-record,a.GetEnd()-record) for a in actual]==list(zip(bounds,bounds[1:])),
                'Resolve left a gap in the framing track. Export stopped.')
    if movie:
        n=track(new,'Caption Studio')
        items=pool.ImportMedia([str(movie)])
        require(items,'Could not import captions.')
        out=pool.AppendToTimeline([dict(mediaPoolItem=items[0],recordFrame=record,trackIndex=n,mediaType=1)])
        require(out and out[0].GetDuration()==cur['frames'] and out[0].GetStart()==record,'Check the caption duration in the new timeline.')
    if d.get('edits'):snapshot(new,d,d['edits'])
    return dict(name=name,id=[p.GetUniqueId(),new.GetUniqueId()],record=record,marked=False)

if __name__=='__main__':
    try:
        action=sys.argv[1]
        args=json.load(sys.stdin) if not sys.stdin.isatty() else {}
        if args.get('lang') in ('en','es'):LANG=args['lang']
        connect()
        if action=='list':result=timelines()
        elif action=='export':result=render.export(sys.modules[__name__],args)
        elif action=='apply':result=apply(args)
        else:
            select(args)
            result=load(True if action=='marks' else None)
        print(json.dumps(result))
    except Exception as e:
        traceback.print_exc()
        print(json.dumps(dict(error=str(e))))
