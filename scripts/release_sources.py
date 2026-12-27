"""Prepare the source companion from the packages recorded in this build."""
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile

from publish import digest, download, require, URL

PYTHON_URL = ('https://github.com/astral-sh/python-build-standalone/releases/download/20260623/'
              'cpython-3.12.13%2B20260623-aarch64-apple-darwin-pgo%2Blto-full.tar.zst')
PYTHON_HASH = 'ce5a2d552077d869f69dc25d834c2fe4d036f9d78e770fb5d916273db802cabc'
X264_REV = 'b35605ace3ddf7c1a5d67a2eb553f034aef41d55'
X264_HASH = 'cd71a7515b0e9a012e1ac9b1f8415bebcaf6fc97d4db32286642ac4c0fbe24f9'


def cached(url, sha):
    require(url.startswith('https://') and len(sha) == 64, f'Missing source pin for {url}')
    cache = Path('build/source-cache')
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / sha
    if not target.exists():
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            part = Path(tmp) / 'download'
            download(url, part)
            require(digest(part) == 'sha256:' + sha, f'Source checksum mismatch for {url}')
            part.replace(target)
    require(digest(target) == 'sha256:' + sha, f'Corrupt cache file {target}')
    return target


def source(notices, root):
    name = notices.parent.name
    package = Path('/opt/homebrew/Cellar') / name / notices.name
    folder = root / f'{name}-{notices.name}'
    folder.mkdir()
    formula = package / '.brew' / (name + '.rb')
    shutil.copyfile(formula, folder / formula.name)
    shutil.copytree(notices, folder / 'licenses')
    records = json.loads((package / 'sbom.spdx.json').read_text())['packages']
    record = next(r for r in records if r['name'] == name)
    url = record['downloadLocation']
    if name == 'x264':
        require(X264_REV in formula.read_text(), 'Review and pin the new x264 revision')
        url = f'https://code.videolan.org/videolan/x264/-/archive/{X264_REV}/x264-{X264_REV}.tar.gz'
        sha = X264_HASH
    else:
        sha = next(c['checksumValue'] for c in record['checksums'] if c['algorithm'] == 'SHA256')
    print(f'Checking source for {folder.name}', flush=True)
    archive = folder / Path(url).name
    shutil.copyfile(cached(url, sha), archive)
    (folder / 'source.txt').write_text(f'{url}\n{sha}\n')
    return f'{sha}  {archive.relative_to(root)}\n'


def build(resources, target, version, number):
    runtime = resources / 'runtime'
    interpreter = subprocess.check_output(['uv', '--no-cache', 'python', 'find', '--managed-python', '3.12'],
                                          text=True).strip()
    prefix = Path(interpreter).resolve().parents[1]
    require((prefix/'BUILD').read_text().strip() == '20260623' and
            subprocess.check_output([runtime/'bin/python3', '-V'], text=True).strip() == 'Python 3.12.13',
            'Review and pin the updated Python notices before release')
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        root = Path(tmp)
        packages = sorted((runtime/'notices').glob('*/*'))
        require({'ffmpeg', 'x264'} <= {p.parent.name for p in packages}, 'Missing encoder notices')
        (root/'SHA256SUMS').write_text(''.join(source(p, root) for p in packages))
        subprocess.run(['tar', 'xf', cached(PYTHON_URL, PYTHON_HASH), '-C', root, 'python/licenses'], check=True)
        shutil.copyfile('/opt/homebrew/LICENSE.txt', root/'Homebrew-LICENSE.txt')
        for path in (resources/'Sparkle-LICENSE.txt', *(Path('scripts')/name for name in ('build.sh', 'bundle_runtime.py', 'signing.sh', 'sparkle.sh'))):
            shutil.copyfile(path, root/path.name)
        (root/'README.txt').write_text(
            f'Social Clipper {version} (build {number}) for Apple silicon\n{URL}/tree/v{version}\n\n'
            'Each directory contains upstream media sources, license files and a Homebrew formula. '
            'Use the formulae with /opt/homebrew to build the libraries first, then FFmpeg. '
            'Run scripts/build.sh from the tagged checkout. bundle_runtime.py rewrites library paths '
            'and signs the copies without modifying media source code.\n'
            f'Python notices from {PYTHON_URL}\n')
        with tarfile.open(target, 'x') as out:
            out.add(root, arcname='Media-Sources')


if __name__ == '__main__':
    build(Path(sys.argv[1]), Path(sys.argv[2]), *sys.argv[3:])
