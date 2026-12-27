"""Assemble the private arm64 runtime from local build tools, never user packages."""
from pathlib import Path
import shutil
import subprocess
import sys

SYSTEM = ('/usr/lib/', '/System/Library/')


def dependencies(binary):
    lines = subprocess.check_output(['otool', '-L', binary], text=True).splitlines()
    # The first entry for a dylib is its own install name.
    for line in lines[2 if binary.suffix == '.dylib' else 1:]:
        name = line.strip().split(' (compatibility version')[0]
        if not name.startswith(SYSTEM):
            yield name


def bundle(resources, identity):
    runtime = resources / 'runtime'
    tools = runtime / 'bin'
    tools.mkdir(parents=True)
    python = Path(sys.executable).resolve()
    if sys.version_info[:2] != (3, 12) or list(dependencies(python)):
        raise SystemExit('Use the standalone uv-managed CPython 3.12 for Apple silicon.')
    shutil.copyfile(python, tools / 'python3')
    stdlib = Path(sys.base_prefix) / 'lib/python3.12'
    shutil.copytree(stdlib, runtime / 'lib/python3.12',
                    ignore=shutil.ignore_patterns('site-packages', '__pycache__', '*.pyc',
                                                  'lib-dynload', 'ensurepip', 'idlelib', 'tkinter',
                                                  'test', 'config-*', 'turtledemo'))
    # CPython discovers its platform prefix from this directory. Keep it
    # through archive round trips even though our extensions are built in.
    dynload = runtime / 'lib/python3.12/lib-dynload'
    dynload.mkdir()
    (dynload / 'README.txt').write_text('The bridge uses built-in extension modules.\n')
    sources = {}
    packages = set()

    def copy_tool(source):
        target = tools / source.name
        original = source.resolve(strict=True)
        if target in sources:
            if sources[target] != original:
                raise ValueError(f'Conflicting libraries for {target}')
            return
        sources[target] = original
        packages.add(original.parent.parent)
        shutil.copyfile(original, target)
        options = []
        if target.suffix == '.dylib':
            options.extend(['-id', '@loader_path/' + target.name])
        for name in dependencies(original):
            if not name.startswith('/opt/homebrew/'):
                raise ValueError(f'Unexpected dependency of {original}: {name}')
            copy_tool(Path(name))
            options.extend(['-change', name, '@loader_path/' + Path(name).name])
        if options:
            subprocess.run(['install_name_tool', *options, target], check=True)

    for name in ('ffmpeg', 'ffprobe'):
        copy_tool(Path('/opt/homebrew/bin') / name)
    for package in sorted(packages):
        notices = runtime / 'notices' / package.parent.name / package.name
        notices.mkdir(parents=True)
        for file in package.iterdir():
            if file.is_file() and file.name.upper().startswith(('LICENSE', 'COPYING', 'NOTICE', 'COPYRIGHT')):
                shutil.copyfile(file, notices / file.name)
    for binary in tools.iterdir():
        binary.chmod(0o755)
        subprocess.run(['lipo', binary, '-verify_arch', 'arm64'], check=True)
        for name in dependencies(binary):
            if name != '@loader_path/' + Path(name).name or not (tools / Path(name).name).is_file():
                raise ValueError(f'Unresolved dependency of {binary}: {name}')
        subprocess.run(['codesign', '--force', '-s', identity, binary], check=True)


if __name__ == '__main__':
    bundle(Path(sys.argv[1]), sys.argv[2])
