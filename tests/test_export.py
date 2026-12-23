from pathlib import Path
from unittest import mock
import bridge,errno,json,os,signal,subprocess,tempfile,time,unittest,render

class OutputTests(unittest.TestCase):
    def test_existing_file_is_preserved(self):
        with tempfile.TemporaryDirectory() as folder:
            original=Path(folder)/'clip.mp4'
            original.write_bytes(b'original')
            incoming=Path(folder)/'incoming.mp4'
            incoming.write_bytes(b'new')
            result=render.publish(incoming,original)
            self.assertEqual(result.name,'clip 2.mp4')
            self.assertEqual(result.read_bytes(),b'new')
            self.assertEqual(original.read_bytes(),b'original')
            self.assertFalse(incoming.exists())

    def test_publish_without_hard_links_preserves_existing(self):
        for code in (errno.EXDEV,errno.ENOTSUP,errno.EPERM):
         with self.subTest(code=code),  tempfile.TemporaryDirectory() as folder:
            original=Path(folder)/'clip.mp4'
            original.write_bytes(b'first')
            incoming=Path(folder)/'incoming.mp4'
            incoming.write_bytes(b'second')
            def exdev(*_a,**_k): raise OSError(code,'No hard links')
            with mock.patch('render.os.link',side_effect=exdev):
                result=render.publish(incoming,original)
            self.assertEqual(result.name,'clip 2.mp4')
            self.assertEqual(result.read_bytes(),b'second')
            self.assertEqual(original.read_bytes(),b'first')
            self.assertFalse(incoming.exists())

    def test_resolve_export_dir_defaults_and_validation(self):
        with tempfile.TemporaryDirectory() as folder:
            fake_default=Path(folder)/'Desktop'
            with mock.patch.object(render,'DEFAULT_EXPORT_DIR',fake_default):
                self.assertEqual(render.resolve_export_dir(None),fake_default)
                self.assertEqual(render.resolve_export_dir('   '),fake_default)
                self.assertTrue(fake_default.is_dir())
            custom=Path(folder)/'MyExports'/'Sub'
            resolved=render.resolve_export_dir(str(custom))
            self.assertEqual(resolved,custom)
            self.assertTrue(custom.is_dir())
            regular=Path(folder)/'not_a_dir.txt'
            regular.write_text('x')
            with self.assertRaises(ValueError):
                render.resolve_export_dir(str(regular))

    def test_verify_validates_fps_audio_profile_and_na_frames(self):
        meta={'w':1080,'h':1920,'frames':30,'fps':30.0}
        def run_probe(streams,codec='prores'):
            raw=json.dumps({'streams':streams}).encode()
            with mock.patch('render.subprocess.check_output',return_value=raw):
                render.verify(Path('/tmp/out.mov'),meta,codec)

        # Valid ProRes 422 HQ passes (ffprobe reports profile "HQ" with tag "apch")
        run_probe([
            {'codec_type':'video','codec_name':'prores','profile':'HQ','codec_tag_string':'apch',
             'width':1080,'height':1920,'nb_frames':'30','avg_frame_rate':'30/1','duration':'1.000'},
            {'codec_type':'audio','duration':'1.000'},
        ],'prores')

        # Wrong ProRes profile (even with apch tag) fails
        with self.assertRaises(ValueError):
            run_probe([
                {'codec_type':'video','codec_name':'prores','profile':'Proxy','codec_tag_string':'apch',
                 'width':1080,'height':1920,'nb_frames':'30','avg_frame_rate':'30/1','duration':'1.000'},
                {'codec_type':'audio','duration':'1.000'},
            ],'prores')

        # Wrong or missing ProRes tag (even with HQ profile) fails
        for bad_tag in ('apco', ''):
            with self.subTest(tag=bad_tag), self.assertRaises(ValueError):
                run_probe([
                    {'codec_type':'video','codec_name':'prores','profile':'HQ','codec_tag_string':bad_tag,
                     'width':1080,'height':1920,'nb_frames':'30','avg_frame_rate':'30/1','duration':'1.000'},
                    {'codec_type':'audio','duration':'1.000'},
                ],'prores')

        # Wrong frame rate fails
        with self.assertRaises(ValueError):
            run_probe([
                {'codec_type':'video','codec_name':'h264','width':1080,'height':1920,
                 'nb_frames':'30','avg_frame_rate':'60/1','duration':'0.500'},
                {'codec_type':'audio','duration':'1.000'},
            ],'h264')

        # Truncated audio fails
        with self.assertRaises(ValueError):
            run_probe([
                {'codec_type':'video','codec_name':'h264','width':1080,'height':1920,
                 'nb_frames':'30','avg_frame_rate':'30/1','duration':'1.000'},
                {'codec_type':'audio','duration':'0.100'},
            ],'h264')

        # nb_frames == 'N/A' falls back cleanly to duration check
        run_probe([
            {'codec_type':'video','codec_name':'h264','width':1080,'height':1920,
             'nb_frames':'N/A','avg_frame_rate':'30/1','duration':'1.000'},
            {'codec_type':'audio','duration':'1.000'},
        ],'h264')

    def test_export_validates_before_save_and_cleans_staging(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            bad_dir=root/'not_a_dir'
            bad_dir.write_text('x')
            save_mock=mock.Mock(return_value=True)
            timeline=mock.Mock()
            timeline.GetUniqueId.return_value='tl1'
            timeline.GetStartFrame.return_value=0
            timeline.GetEndFrame.return_value=30
            timeline.GetMarkInOut.return_value={}
            project=mock.Mock()
            project.IsRenderingInProgress.return_value=False
            project.GetQuickExportRenderPresets.return_value=['H.264 Master']
            project.GetCurrentTimeline.return_value=timeline
            project.RenderWithQuickExport.return_value={'JobStatus':'Failed'}
            resolve=mock.Mock()
            resolve.GetProjectManager.return_value.SaveProject=save_mock
            fake_b=mock.Mock(t=timeline,p=project,r=resolve,ROOT=root)
            fake_b.identify.return_value=['p1','tl1']
            fake_b.tr=lambda s:s
            fake_b.Cancelled=bridge.Cancelled
            def req(cond,msg):
                if not cond: raise ValueError(msg)
            fake_b.require=req

            # Invalid exportDir fails BEFORE SaveProject
            with self.assertRaises(ValueError):
                render.export(fake_b,{'id':['p1','tl1'],'marked':False,'record':0,'frames':30,
                                      'fps':30.0,'w':1080,'h':1920,'codec':'h264','rate':0,
                                      'filename':None,'exportDir':str(bad_dir)})
            save_mock.assert_not_called()

            # Failed render with filename=None cleans up staging folder
            out_dir=root/'out'
            with self.assertRaises(ValueError):
                render.export(fake_b,{'id':['p1','tl1'],'marked':False,'record':0,'frames':30,
                                      'fps':30.0,'w':1080,'h':1920,'codec':'h264','rate':0,
                                      'filename':None,'exportDir':str(out_dir)})
            save_mock.assert_called_once()
            self.assertEqual(list((root/'Exports').iterdir()),[])

            # Publish failure preserves the completed staging folder
            def make_render(_preset,info):
                (Path(info['TargetDir'])/'Reel.mp4').write_bytes(b'ok')
                return {'JobStatus':'Render Complete'}
            project.RenderWithQuickExport.side_effect=make_render
            with mock.patch.object(render,'verify'), \
                 mock.patch.object(render,'publish',side_effect=PermissionError('read-only')):
                with self.assertRaises(PermissionError):
                    render.export(fake_b,{'id':['p1','tl1'],'marked':False,'record':0,'frames':30,
                                          'fps':30.0,'w':1080,'h':1920,'codec':'h264','rate':0,
                                          'filename':'Clip','exportDir':str(out_dir)})
            kept=list((root/'Exports').iterdir())
            self.assertEqual(len(kept),1)
            self.assertTrue((kept[0]/'Reel.mp4').is_file())

            # Interrupted status poll preserves active render staging folder
            project.RenderWithQuickExport.side_effect=None
            project.RenderWithQuickExport.return_value={'JobStatus':'Rendering'}
            project.GetRenderWithQuickExportStatus.side_effect=RuntimeError('ipc drop')
            with self.assertRaises(RuntimeError):
                render.export(fake_b,{'id':['p1','tl1'],'marked':False,'record':0,'frames':30,
                                      'fps':30.0,'w':1080,'h':1920,'codec':'h264','rate':0,
                                      'filename':'Clip','exportDir':str(out_dir)})
            self.assertEqual(len(list((root/'Exports').iterdir())),2)

    def test_cancelled_quick_export_stops_resolve_and_cleans_staging(self):
        for ignores in (False,True):
            with self.subTest(ignores=ignores), tempfile.TemporaryDirectory() as folder:
                root=Path(folder)
                timeline=mock.Mock()
                timeline.GetStartFrame.return_value=0
                timeline.GetEndFrame.return_value=30
                timeline.GetMarkInOut.return_value={}
                state=dict(rendering=False)
                project=mock.Mock()
                project.GetQuickExportRenderPresets.return_value=list(render.PRESETS.values())
                project.GetCurrentTimeline.return_value=timeline
                project.IsRenderingInProgress.side_effect=lambda:state['rendering']
                def begin(*_):
                    state['rendering']=True
                    return dict(JobStatus='Rendering',CompletionPercentage=40)
                project.RenderWithQuickExport.side_effect=begin
                project.GetRenderWithQuickExportStatus.side_effect=bridge.Cancelled('Cancelled.')
                def stop():
                    if not ignores:state['rendering']=False
                project.StopRendering.side_effect=stop
                fake_b=mock.Mock(t=timeline,p=project,ROOT=root,Cancelled=bridge.Cancelled,require=bridge.require,tr=lambda s:s)
                fake_b.identify.return_value=['p1','tl1']
                with mock.patch.object(render.time,'sleep'), self.assertRaises(bridge.Cancelled):
                    render.export(fake_b,dict(id=['p1','tl1'],marked=False,record=0,frames=30,fps=30.0,w=1080,h=1920,
                                              codec='h264',rate=0,filename='x',exportDir=str(root/'out')))
                project.StopRendering.assert_called_once()
                fake_b.progress.assert_called_with(.4)
                # Never delete a folder Resolve is still writing to.
                self.assertEqual(len(list((root/'Exports').iterdir())),int(ignores))

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(),'requires FFmpeg')
    def test_terminate_stops_local_export_without_leftovers(self):
        ffmpeg=['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error']
        previous=signal.getsignal(signal.SIGTERM)
        self.addCleanup(signal.signal,signal.SIGTERM,previous)
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'long.mp4'
            subprocess.run(ffmpeg+['-f','lavfi','-i','testsrc2=s=1280x720:r=30:d=60','-f','lavfi','-i','anullsrc','-shortest',
                                   '-preset','ultrafast',str(source)],check=True)
            seen=[]
            def progress(fraction):
                seen.append(fraction)
                if len(seen)==2:os.kill(os.getpid(),signal.SIGTERM)
            out=Path(folder)/'out'
            meta=dict(w=1080,h=1920,fps=30.0,frames=1800,path=str(source),offset=0)
            bridge.stop_on_terminate()
            started=time.monotonic()
            with self.assertRaises(bridge.Cancelled):
                render.local_export(meta,[[0,.5]],None,dict(codec='h264',exportDir=str(out)),progress=progress)
            self.assertLess(time.monotonic()-started,20)
            self.assertLess(seen[-1],1)
            self.assertEqual(list(out.iterdir()),[])
            running=subprocess.run(['pgrep','-f',str(source)],capture_output=True,text=True).stdout
            self.assertEqual(running,'')

    def test_exact_rate(self):
        for label,rate in [(23.976,'24000/1001'),(23.98,'24000/1001'),(29.97,'30000/1001'),(47.952,'48000/1001'),
                           (59.94,'60000/1001'),(119.88,'120000/1001'),(24.0,'24'),(25.0,'25'),(30,'30'),(12.5,'25/2')]:
            self.assertEqual(str(render.exact_rate(label)),rate)

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(),'requires FFmpeg')
    def test_local_export_keeps_every_source_frame_across_cuts(self):
        ffmpeg=['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error']
        with tempfile.TemporaryDirectory() as folder:
            for label,rate in [(23.976,'24000/1001'),(59.94,'60000/1001'),(25.0,'25')]:
                source=Path(folder)/f'{label}.mp4'
                # Each frame has its own brightness. The fault begins past frame 1000.
                subprocess.run(ffmpeg+['-f','lavfi','-i',f"color=gray:s=64x36:r={rate},format=yuv420p,geq=lum='40+4*mod(N,40)':cb=128:cr=128",
                    '-f','lavfi','-i','anullsrc','-frames:v','1240','-shortest','-crf','2','-preset','ultrafast',str(source)],check=True)
                exact=render.exact_rate(label)
                for first in (0,1007,1200):
                    with self.subTest(rate=rate,first=first):
                        meta=dict(w=18,h=32,fps=label,frames=40,path=str(source),offset=float(first/exact))
                        out=render.local_export(meta,[[0,.5],[17,.4]],None,dict(codec='prores',exportDir=folder))['file']
                        luma=subprocess.check_output(ffmpeg+['-i',out,'-vf','extractplanes=y,crop=1:1:8:16','-pix_fmt','gray10le','-f','rawvideo','-'])
                        frames=[round((int.from_bytes(luma[i:i+2],'little')/4-40)/4) for i in range(0,len(luma),2)]
                        self.assertEqual(frames,[(first+i)%40 for i in range(40)])

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(),'requires FFmpeg')
    def test_many_cuts_keep_their_frames_and_high_rates(self):
        ffmpeg=['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error']
        with tempfile.TemporaryDirectory() as folder:
            for label,rate in [(47.952,'48000/1001'),(119.88,'120000/1001')]:
                source=Path(folder)/f'{label}.mp4'
                # Brightness counts frames. A bright right half shows which cut was used.
                subprocess.run(ffmpeg+['-f','lavfi','-i',f"color=gray:s=64x36:r={rate},format=yuv420p,geq=lum='40+4*mod(N,20)+100*gte(X,32)':cb=128:cr=128",
                    '-f','lavfi','-i','anullsrc','-frames:v','400','-shortest','-crf','2','-preset','ultrafast',str(source)],check=True)
                # More cuts than one decoding pass holds, including cuts of a single frame.
                starts=[0,1,2,9,20,21,40,55,70,71,90,130,131,150,170,200,230,299]
                cuts=[[frame,(.2,.8)[i%2]] for i,frame in enumerate(starts)]
                self.assertGreater(len(cuts),2*render.CUT_BATCH)
                for codec in ('h264','prores'):
                    with self.subTest(rate=rate,codec=codec):
                        meta=dict(w=18,h=32,fps=label,frames=300,path=str(source),offset=0)
                        out=render.local_export(meta,cuts,None,dict(codec=codec,exportDir=folder))['file']
                        self.assertEqual(subprocess.check_output(['/opt/homebrew/bin/ffprobe','-v','error','-select_streams','v',
                            '-show_entries','stream=r_frame_rate','-of','csv=p=0',out],text=True).strip(),rate)
                        luma=subprocess.check_output(ffmpeg+['-i',out,'-vf','extractplanes=y,crop=1:1:8:16','-pix_fmt','gray10le','-f','rawvideo','-'])
                        frames=[round((int.from_bytes(luma[i:i+2],'little')/4-40)/4) for i in range(0,len(luma),2)]
                        cut=[sum(s<=i for s in starts)-1 for i in range(300)]
                        self.assertEqual(frames,[i%20+25*(cut[i]%2) for i in range(300)])

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(),'requires FFmpeg')
    def test_sources_taller_than_the_reel_keep_their_proportions(self):
        ffmpeg=['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error','-y']
        with tempfile.TemporaryDirectory() as folder:
            source=Path(folder)/'tall.mp4'
            subprocess.run(ffmpeg+['-f','lavfi','-i','color=black:s=180x480:r=30,drawbox=x=60:y=210:w=60:h=60:color=white:t=fill',
                '-f','lavfi','-i','anullsrc','-frames:v','4','-shortest','-crf','2',str(source)],check=True)
            for cut,size,top in ([0,.5],60,130),([0,.5,1,.6],60,82),([0,.5,2,.5],120,100):
                with self.subTest(cut=cut):
                    meta=dict(w=180,h=320,fps=30.0,frames=4,path=str(source),offset=0)
                    out=render.local_export(meta,[cut],None,dict(codec='h264',exportDir=folder))['file']
                    raw=subprocess.check_output(ffmpeg+['-i',out,'-frames:v','1','-pix_fmt','gray','-f','rawvideo','-'])
                    lit=[i for i,v in enumerate(raw) if v>128]
                    columns,rows={i%180 for i in lit},{i//180 for i in lit}
                    for value,expected in ((len(columns),size),(len(rows),size),(min(rows),top)):
                        self.assertAlmostEqual(value,expected,delta=1)

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(),'requires FFmpeg')
    def test_local_export_converts_to_tagged_rec709(self):
        ffmpeg=['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error']
        def tags(space,trc,prim,range='tv'):
            return f'setparams=range={range}:colorspace={space}:color_trc={trc}:color_primaries={prim}'
        # Source pixels, their tags, and the expected Rec.709 limited-range luma.
        cases=dict(untagged=('yuv420p',208,'null',(207,209)),
                   full=('yuvj420p',224,tags('bt709','bt709','bt709','pc'),(207,209)),
                   hlg_white=('yuv420p10le',721,tags('bt2020nc','arib-std-b67','bt2020'),(155,200)),
                   hlg_peak=('yuv420p10le',940,tags('bt2020nc','arib-std-b67','bt2020'),(230,236)),
                   pq_white=('yuv420p10le',580,tags('bt2020nc','smpte2084','bt2020'),(130,205)))
        with tempfile.TemporaryDirectory() as folder:
            for name,(pix,luma,tag,(low,high)) in cases.items():
                source=Path(folder)/f'{name}.mov'
                subprocess.run(ffmpeg+['-f','lavfi','-i',f'color=gray:s=320x180:r=30:d=1,format={pix},geq=lum={luma}:cb={512 if "10" in pix else 128}:cr={512 if "10" in pix else 128},{tag}',
                    '-f','lavfi','-i','anullsrc','-shortest','-c:v','libx265' if '10' in pix else 'libx264','-crf','2',
                    *(['-x265-params','log-level=error'] if '10' in pix else []),str(source)],check=True)
                for codec in ('h264','hevc','prores'):
                    with self.subTest(name=name,codec=codec):
                        meta=dict(w=90,h=160,fps=30.0,frames=10,path=str(source),offset=0)
                        out=render.local_export(meta,[[0,.43],[5,'split',.4,.6,.68]],None,dict(codec=codec,exportDir=folder))['file']
                        info=json.loads(subprocess.check_output(['/opt/homebrew/bin/ffprobe','-v','error','-select_streams','v','-show_streams','-of','json',out]))['streams'][0]
                        self.assertEqual([info.get(k) for k in ('color_range','color_space','color_transfer','color_primaries')],['tv']+['bt709']*3)
                        raw=subprocess.check_output(ffmpeg+['-i',out,'-pix_fmt','yuv444p10le','-f','rawvideo','-'])
                        self.assertEqual(len(raw),10*90*160*6)
                        # A single crop and both split panels, 40 pixels into each.
                        for frame,row in ((0,80),(9,40),(9,120)):
                            y,cb,cr=(int.from_bytes(raw[i:i+2],'little')/4 for i in
                                     (2*(90*160*(3*frame+plane)+90*row+40) for plane in range(3)))
                            self.assertTrue(low<=y<=high,(frame,row,y))
                            self.assertLess(max(abs(cb-128),abs(cr-128)),2,'Neutral gray gained a tint')

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(),'requires FFmpeg')
    def test_caption_colors_survive_the_overlay_and_composite(self):
        import re
        ffmpeg=['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error','-y']
        # Run the overlay filter shipped in Studio.swift, at its real caption position.
        graph,encoder=re.search(r'"-vf","(format=rgba[^"]+)","-r",rate,(.+?),targetMovie',(Path(__file__).parents[1]/'src/app/Studio.swift').read_text()).groups()
        w,h=180,320
        graph=graph.replace('\\(top)',str(h//4)).replace('\\(w)',str(w)).replace('\\(h)',str(h))
        self.assertNotIn('\\',graph)
        with tempfile.TemporaryDirectory() as folder:
            source,movie=Path(folder)/'source.mp4',Path(folder)/'captions.mov'
            subprocess.run(ffmpeg+['-f','lavfi','-i','color=gray:s=320x180:r=30:d=1','-f','lavfi','-i','anullsrc','-shortest',str(source)],check=True)
            for color in ('ffde73','ff0000','00ff00','0000ff','ffffff'):
                strip=(bytes.fromhex(color)+b'\xff')*(w*(h//2)*10)
                subprocess.run(ffmpeg+['-f','rawvideo','-pix_fmt','rgba','-s',f'{w}x{h//2}','-framerate','30','-i','pipe:0','-vf',graph,
                                       *json.loads(f'[{encoder}]'),str(movie)],input=strip,check=True)
                meta=dict(w=w,h=h,fps=30.0,frames=10,path=str(source),offset=0)
                out=render.local_export(meta,[[0,.5]],movie,dict(codec='prores',exportDir=folder))['file']
                pixel=subprocess.check_output(ffmpeg+['-i',out,'-frames:v','1','-vf','scale=in_color_matrix=bt709,format=rgb24,crop=1:1:90:160','-f','rawvideo','-'])
                with self.subTest(color=color):
                    self.assertLessEqual(max(abs(a-b) for a,b in zip(pixel,bytes.fromhex(color))),4,tuple(pixel))

    @unittest.skipUnless(Path('/opt/homebrew/bin/ffmpeg').exists(),'requires FFmpeg')
    def test_render_range_restores_sound_and_keeps_linked_media(self):
        ffmpeg=['/opt/homebrew/bin/ffmpeg','-nostdin','-v','error','-y']
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder)
            def take(name,color,audio):
                file=root/f'{name}.mov'
                subprocess.run(ffmpeg+['-f','lavfi','-i',f'color={color}:s=64x36:r=30','-f','lavfi','-i',f'aevalsrc={audio}:s=48000',
                    '-frames:v','30','-t','1','-c:v','prores_ks','-profile:v','3','-pix_fmt','yuv422p10le','-c:a','pcm_s16le',str(file)],check=True)
                return file
            tone='0.2*sin(1000*t)'
            silent,first,dithered,louder,other=(take('silent','red','0'),take('first','red',tone),
                take('dithered','red',f'{tone}*(1-0.4*lt(t\\,0.05))+(random(0)-0.5)/16384'),take('louder','red','0.3*sin(1000*t)'),take('other','blue',tone))
            marks=dict(video={'in':0,'out':29})
            state=dict(page='edit',marks=marks)
            pages=[]
            def open_page(name):
                if state['page']=='deliver':state['marks']={}  # Marks over the whole timeline vanish here.
                state['page']=name;pages.append(name)
                return True
            timeline=mock.Mock()
            timeline.GetMarkInOut.side_effect=lambda:state['marks']
            def set_marks(a,b):
                state['marks']=dict(video={'in':a,'out':b})
                return True
            timeline.SetMarkInOut.side_effect=set_marks
            project=mock.Mock()
            project.IsRenderingInProgress.return_value=False
            project.GetQuickExportRenderPresets.return_value=list(render.PRESETS.values())
            resolve=mock.Mock()
            resolve.GetCurrentPage.side_effect=lambda:state['page']
            resolve.OpenPage.side_effect=open_page
            fake_b=mock.Mock(t=timeline,p=project,r=resolve,ROOT=root,Cancelled=bridge.Cancelled,require=bridge.require,tr=lambda s:s)
            takes=[]
            def begin(_preset,info):
                self.assertEqual(state['marks'],marks)
                self.assertNotEqual(state['page'],'deliver')
                (Path(info['TargetDir'])/'Range.mov').write_bytes(takes.pop(0).read_bytes())
                return dict(JobStatus='Render Complete')
            project.RenderWithQuickExport.side_effect=begin
            def run(*files):
                takes[:]=files;pages.clear()
                file=render.render_range(fake_b,30,30.0,64,36)
                self.assertEqual(takes,[])
                self.assertEqual(list((root/'Ranges').glob('.Render-*')),[])
                return file

            a=run(first)
            self.assertEqual(pages,[])  # Resolve's page only changes when needed.
            self.assertTrue(render.RANGE_NAME.fullmatch(a.name))
            self.assertEqual(run(silent,dithered),a)  # Silent renders are redone. Dither and a softer start keep the draft.
            self.assertEqual(pages,['cut','edit'])
            louder_file=run(louder)
            self.assertNotEqual(louder_file.name,a.name)
            self.assertFalse(a.exists())  # Only one unused render stays on disk.
            linked=root/a.name
            linked.write_bytes(b'linked')
            self.assertEqual(run(first),linked)  # Recognized after its video was removed.
            self.assertEqual(linked.read_bytes(),b'linked')
            self.assertNotEqual(run(other).name[:22],a.name[:22])
            self.assertTrue(linked.exists())

            state['page']='deliver'
            run(first)
            self.assertEqual((state['page'],state['marks']),('edit',marks))

            project.RenderWithQuickExport.side_effect=bridge.Cancelled('Cancelled.')
            idle=dict(JobStatus='Inactive')
            busy=dict(JobStatus='Rendering')
            done=dict(JobStatus='Render Complete')
            project.GetRenderWithQuickExportStatus.side_effect=[idle,busy,done,done]
            with mock.patch.object(render.time,'sleep') as pause,self.assertRaises(bridge.Cancelled):
                render.render_range(fake_b,30,30.0,64,36)
            pause.assert_called_once()
            project.StopRendering.assert_not_called()
            project.GetRenderWithQuickExportStatus.side_effect=None
            project.GetRenderWithQuickExportStatus.return_value=busy
            with self.assertRaisesRegex(ValueError,'Wait for the current render'):
                render.render_range(fake_b,30,30.0,64,36)
            project.GetRenderWithQuickExportStatus.return_value=done
            self.assertEqual(list((root/'Ranges').glob('.Render-*')),[])
            project.RenderWithQuickExport.side_effect=lambda *_:dict(JobStatus='Render Failed')
            with self.assertRaisesRegex(ValueError,'could not prepare'):render.render_range(fake_b,30,30.0,64,36)
            project.RenderWithQuickExport.side_effect=lambda *_:None
            with self.assertRaisesRegex(ValueError,'could not start'):render.render_range(fake_b,30,30.0,64,36)

    def test_same_sound_allows_resolve_jitter_but_not_mix_changes(self):
        import random
        speech=random.Random(4)
        # 10 ms steps with pauses, like talking.
        fine=[speech.choice((20,300,1500,3000))*speech.uniform(.7,1.3) if i//30%4 else 15 for i in range(2600)]
        blocks=lambda x:[sum(x[i:i+10])/10 for i in range(0,len(x),10)]
        base=blocks(fine)
        for cut in (0,800,2300):
            self.assertTrue(render.same_sound(base,blocks(fine[:cut]+fine[cut+1:]+[15])),cut)
        self.assertTrue(render.same_sound(base,[base[0]*1.17]+base[1:]))
        self.assertFalse(render.same_sound(base,[x*1.06 for x in base]))  # +0.5 dB
        self.assertFalse(render.same_sound(base,base[:100]+[x*1.1 for x in base[100:180]]+base[180:]))
        loud=max(range(5,250),key=lambda i:min(base[i-1:i+2]))
        self.assertFalse(render.same_sound(base,base[:loud]+[0]+base[loud+1:]))
        self.assertFalse(render.same_sound(base,base[:-1]))

    def test_default_name_and_sanitize_filename(self):
        import re
        stamp = render.default_name()
        self.assertRegex(stamp, r'^SC \d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}$')
        self.assertEqual(render.sanitize_filename('Guest Quote'), 'Guest Quote')
        self.assertEqual(render.sanitize_filename('SC 2026-12-21 20-38-28'), 'SC 2026-12-21 20-38-28')
        with mock.patch.object(render, 'default_name', return_value='SC 2026-12-21 20-38-28'):
            self.assertEqual(render.sanitize_filename(None), 'SC 2026-12-21 20-38-28')
            self.assertEqual(render.sanitize_filename('   ...  '), 'SC 2026-12-21 20-38-28')

    def test_shot_filter_split_has_no_midpoint_limit(self):
        graph = render.shot_filter([0, 'split', 0.45, 0.75, 0.5, 0.28, 0.30, 0.9], 1080, 1920)
        self.assertNotIn('iw/2', graph)
        self.assertNotIn('iw*0.5', graph)
        self.assertIn("w='min(iw,ih*1080/1920/0.5)'", graph)
        self.assertIn("x='clip(iw*0.45-ow/2,0,iw-ow)'", graph)
        self.assertIn("w='min(iw,ih*1080/1920/0.9)'", graph)
        self.assertIn("x='clip(iw*0.75-ow/2,0,iw-ow)'", graph)
