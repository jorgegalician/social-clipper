"""Inline the web sources into the single page that the app copies next to its media.

The page's security policy blocks external files, and all scripts share one scope.
"""
from pathlib import Path
import re
import sys

WEB = Path(__file__).resolve().parent.parent / 'src/web'


def inline(tag, pattern, page):
    def block(match):
        files = re.findall(pattern, match.group())
        return f'<{tag}>\n' + ''.join((WEB / name).read_text() for name in files) + f'</{tag}>\n'
    return re.sub(f'(?:{pattern}\n)+', block, page)


def bundle():
    page = (WEB / 'studio.html').read_text()
    page = inline('style', r'<link rel="stylesheet" href="([^"]+)">', page)
    return inline('script', r'<script src="([^"]+)"></script>', page)


if __name__ == '__main__':
    Path(sys.argv[1]).write_text(bundle())
