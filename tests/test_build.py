import os, shutil, subprocess, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class LocalVersionTests(unittest.TestCase):
    def test_local_builds_sort_between_releases(self):
        env = {k: v for k, v in os.environ.items() if k not in ('VERSION', 'BUILD_NUMBER') and not k.startswith('GIT_')}
        with tempfile.TemporaryDirectory() as folder:
            scripts = Path(folder)/'scripts'
            scripts.mkdir()
            for name in ('build.sh', 'sparkle.sh'):
                shutil.copy(ROOT/'scripts'/name, scripts)
            def git(*args):
                subprocess.run(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                                '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', *args],
                               cwd=folder, env=env, check=True, capture_output=True)
            def commit():
                git('commit', '--allow-empty', '-m', 'change')
            def version():
                return subprocess.check_output(['bash', 'scripts/build.sh', '--print-version'], cwd=folder, env=env, text=True).strip()
            self.assertEqual(version(), '1.0.0 2')
            git('init', '-b', 'main')
            commit()
            self.assertEqual(version(), '1.0.0 2')
            git('tag', 'v1.0.0')
            self.assertEqual(version(), '1.0.0 2')
            commit()
            self.assertEqual(version(), '1.0.0 2.1')
            git('tag', 'v1.9.0')
            commit()
            git('tag', 'v1.10.0')
            self.assertEqual(version(), '1.10.0 4')
            commit()
            commit()
            self.assertEqual(version(), '1.10.0 4.2')
            # A release on another branch is not part of this build.
            git('checkout', '-b', 'other')
            commit()
            git('tag', 'v2.0.0')
            git('checkout', 'main')
            self.assertEqual(version(), '1.10.0 4.2')


if __name__ == '__main__':
    unittest.main()
