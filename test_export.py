from pathlib import Path
from unittest import mock
import errno,tempfile,unittest,render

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

    def test_default_export_dir_is_desktop(self):
        self.assertEqual(render.DEFAULT_EXPORT_DIR,Path.home()/'Desktop')

    def test_custom_export_dir_and_invalid_file(self):
        with tempfile.TemporaryDirectory() as folder:
            custom=Path(folder)/'MyExports'/'Sub'
            resolved=render.resolve_export_dir(str(custom))
            self.assertEqual(resolved,custom)
            self.assertTrue(custom.is_dir())
            regular=Path(folder)/'not_a_dir.txt'
            regular.write_text('x')
            with self.assertRaises(ValueError):
                render.resolve_export_dir(str(regular))
