"""Refuse release files that show the publisher's email address or an Apple Development certificate."""
from pathlib import Path
import re
import subprocess
import sys

# Apple puts the owner's email address in this name. Signing a file again can
# leave the old name in unused bytes, where codesign does not show it.
CERTIFICATE = 'Apple Development: '
EMAIL = re.compile(r'[\w.+-]+@[\w-]+(?:\.[\w-]+)+')


def addresses():
    """Every address in this checkout's Git identity and history, and in the Keychain's signing identities."""
    found = set()
    for command in (['git', 'config', 'user.email'], ['git', 'log', '--format=%ae'],
                    ['security', 'find-identity', '-p', 'codesigning']):
        found.update(EMAIL.findall(subprocess.run(command, capture_output=True, text=True).stdout))
    return found


def leaks(folder, private):
    """Yield files holding any of these strings. Messages leave the address out, since logs get shared."""
    needles = [text.lower().encode(encoding) for text in (*private, CERTIFICATE) for encoding in ('utf-8', 'utf-16-le')]
    for path in sorted(Path(folder).rglob('*')):
        if path.is_file() and not path.is_symlink():
            data = path.read_bytes().lower()
            if any(needle in data for needle in needles):
                yield path


if __name__ == '__main__':
    private = addresses()
    if not private:
        raise SystemExit('Found no email address to look for. Set git config user.email.')
    found = [str(path) for path in leaks(sys.argv[1], private)]
    if found:
        raise SystemExit('Private email address or Apple Development signature in:\n' + '\n'.join(found))
    print(f'No private email address in the release ({len(private)} checked)')
