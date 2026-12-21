from pathlib import Path
from unittest import mock
import errno,json,tempfile,unittest,render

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

    def test_cross_device_publish_preserves_existing(self):
        with tempfile.TemporaryDirectory() as folder:
            original=Path(folder)/'clip.mp4'
            original.write_bytes(b'first')
            incoming=Path(folder)/'incoming.mp4'
            incoming.write_bytes(b'second')
            def exdev(*_a,**_k): raise OSError(errno.EXDEV,'Cross-device link')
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
