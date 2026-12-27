"""Publish an already pushed main commit. All GitHub writes happen in publish()."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import xml.etree.ElementTree as ET

REPO = 'jorgegalician/social-clipper'
URL = f'https://github.com/{REPO}'
FEED = URL + '/releases/latest/download/appcast.xml'
NS = '{http://www.andymatuschak.org/xml-namespaces/sparkle}'
SUCCESS = '==> All checks passed, including captured playback audio'


def require(condition, message):
    if not condition:
        raise ValueError(message)


def output(*cmd):
    return subprocess.check_output(cmd, text=True).strip()


def gh(*args):
    return output('gh', 'release', *args, '--repo', REPO)


def version(value):
    require(re.fullmatch(r'(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}', value, re.ASCII),
            f'Expected patch, minor, major or X.Y.Z, got {value!r}')
    return tuple(map(int, value.split('.')))


def bump(current, request):
    major, minor, patch = version(current)
    result = {'patch': f'{major}.{minor}.{patch+1}', 'minor': f'{major}.{minor+1}.0',
              'major': f'{major+1}.0.0'}.get(request, request)
    require(version(result) > version(current), f'Version must exceed {current}')
    return result


def digest(path):
    with path.open('rb') as file:
        return 'sha256:' + hashlib.file_digest(file, 'sha256').hexdigest()


def download(url, path):
    subprocess.run(['curl', '-fsSL', '--proto', '=https', '--retry', '2',
                    '--max-time', '180', url, '-o', path], check=True)


def latest():
    return json.loads(gh('view', '--json', 'tagName,assets'))


def feed_version(xml, tag):
    channel = ET.parse(xml).getroot().find('channel')
    require(channel.findtext(NS + 'bundleIdentifier') == 'local.amiga.SocialClipper',
            'Unexpected appcast identity')
    item, = channel.findall('item')
    current = item.findtext(NS + 'shortVersionString')
    number = item.findtext(NS + 'version')
    require('v' + current == tag and re.fullmatch('[1-9][0-9]*', number),
            'Appcast and latest release disagree')
    return current, int(number)


def preflight(head, old_tag, tag, dry):
    require(output('git', 'remote', 'get-url', 'origin') in
            (URL, URL+'.git', f'git@github.com:{REPO}.git'), 'Unexpected origin')
    refs = {ref: sha for sha, ref in (line.split() for line in output(
        'git', 'ls-remote', 'origin', 'refs/heads/main', 'refs/tags/v*').splitlines())}
    require(f'refs/tags/{tag}' not in refs, f'{tag} already exists')
    old = refs.get(f'refs/tags/{old_tag}^{{}}') or refs.get(f'refs/tags/{old_tag}')
    require(old, f'Missing remote tag {old_tag}')
    subprocess.run(['git', 'merge-base', '--is-ancestor', old, head], check=True)
    require(output('git', 'rev-parse', 'HEAD') == head, 'HEAD changed during release')
    if not dry:
        require(output('git', 'branch', '--show-current') == 'main' and
                refs.get('refs/heads/main') == head, 'Push and sync main before publishing')
        require(not output('git', 'status', '--porcelain', '--untracked-files=all'),
                'Commit or set aside local changes before publishing')
        require(old != head, 'No new commits since the last release')
    return old


def read_notes(path):
    text = Path(path).read_text().strip()
    require(text, f'{path} is empty')
    return text


def verify_checkout():
    with subprocess.Popen(['bash', 'scripts/verify.sh'], stdout=subprocess.PIPE, text=True) as proc:
        last = ''
        for line in proc.stdout:
            print(line, end='')
            last = line.strip()
        require(proc.wait() == 0 and last == SUCCESS, 'Full captured-audio verification failed')
    subprocess.run(['bash', 'tests/e2e/run.sh', '--self-test'], check=True)


def check_assets(release, tag, head, hashes):
    require(release['isDraft'] and release['tagName'] == tag and
            release['targetCommitish'] == head, 'Wrong draft or target commit')
    require({a['name']: a['digest'] for a in release['assets']} == hashes,
            'Uploaded files differ from local release')


def check_live(tag, hashes, work):
    for delay in (0, 2, 5, 10, 20):
        time.sleep(delay)
        try:
            live = latest()
            require(live['tagName'] == tag and
                    {a['name']: a['digest'] for a in live['assets']} == hashes,
                    'GitHub latest release has not updated')
            for name in ('appcast.xml', f'Social-Clipper-{tag[1:]}.dmg'):
                url = FEED if name == 'appcast.xml' else f'{URL}/releases/download/{tag}/{name}'
                download(url, work / name)
                require(digest(work / name) == hashes[name], f'Public {name} differs')
            return
        except (ValueError, subprocess.CalledProcessError) as error:
            print(error, file=sys.stderr)
    raise ValueError(f'{tag} is published but public verification failed. Inspect it before retrying.')


def publish(head, previous, tag, assets, notes, work):
    hashes = {p.name: digest(p) for p in assets}
    preflight(head, previous, tag, False)
    require(latest()['tagName'] == previous, 'Latest release changed during build')
    print(gh('create', tag, '--draft', '--target', head, '--title',
             f'Social Clipper {tag[1:]} for Mac', '--notes-file', notes, *assets))
    draft = json.loads(gh('view', tag, '--json', 'assets,targetCommitish,isDraft,tagName'))
    check_assets(draft, tag, head, hashes)
    preflight(head, previous, tag, False)
    require(latest()['tagName'] == previous, 'Latest release changed during upload')
    print(gh('edit', tag, '--draft=false', '--latest'))
    check_live(tag, hashes, work)
    print(f'Published and verified {URL}/releases/tag/{tag}')


def main():
    parser = argparse.ArgumentParser(description=__doc__, prog='scripts/publish.sh')
    parser.add_argument('version', help='patch, minor, major or X.Y.Z')
    parser.add_argument('--dry-run', action='store_true', help='Test and sign locally, allow uncommitted changes')
    parser.add_argument('--notes', metavar='FILE', help='Release notes to use instead of the commit subjects')
    args = parser.parse_args()
    written = read_notes(args.notes) if args.notes else None
    require(os.environ['RELEASES_URL'] == URL + '/releases', 'Unexpected Sparkle destination')
    head = output('git', 'rev-parse', 'HEAD')
    live = latest()
    previous = live['tagName']
    with tempfile.TemporaryDirectory(dir='build') as temp:
        work = Path(temp).resolve()
        feed = work / 'appcast.xml'
        download(FEED, feed)
        require(any(a['name'] == feed.name and a['digest'] == digest(feed) for a in live['assets']),
                'Public appcast differs from latest release')
        subprocess.run([Path(os.environ['SPARKLE_BIN'])/'sign_update', '--account',
                        os.environ['SPARKLE_ACCOUNT'], '--verify', feed], check=True)
        current, number = feed_version(feed, previous)
        new = bump(current, args.version)
        tag = 'v' + new
        old = preflight(head, previous, tag, args.dry_run)
        changes = written or output('git', 'log', '--no-merges', '--format=- %s', f'{old}..{head}')
        changes = changes or f'Updates since {previous}'
        print(f'{previous} → {tag}, build {number+1}\n{changes}')
        verify_checkout()
        notes = work / 'notes.txt'
        notes.write_text(changes + '\n')
        directory = Path(tempfile.mkdtemp(prefix=tag+'-', dir='build')).resolve()
        print(f'Local output: {directory}')
        subprocess.run(['bash', 'scripts/release.sh', new, str(number+1), notes], check=True,
                       env={**os.environ, 'RELEASE_DIR': str(directory), 'INCLUDE_SOURCES': '1'})
        folder = directory / new
        assets = [folder / name for name in (f'Social-Clipper-{new}.dmg', 'appcast.xml',
                                               f'Media-Sources-{new}.tar')]
        if args.dry_run:
            print('Dry run complete. No GitHub changes.')
            return
        github_notes = work / 'notes.md'
        github_notes.write_text(
            f'[Download Social Clipper {new} for Mac]({URL}/releases/download/{tag}/{assets[0].name})\n\n'
            f'## Changes since {previous}\n\n{changes}\n\n'
            'Requires Apple silicon, macOS 15+ and DaVinci Resolve Studio. '
            f'[Installation and first-launch instructions]({URL}/blob/{tag}/README.md#using-the-mac-app)\n\n'
            f'DMG SHA-256 `{digest(assets[0]).split(":")[1]}`\n')
        publish(head, previous, tag, assets, github_notes, work)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        sys.exit(f'Release stopped: {error}')
