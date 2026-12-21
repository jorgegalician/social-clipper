"""Use only private executables inside the app, even if a copy is damaged."""
from pathlib import Path

HERE = Path(__file__).resolve().parent


def media_tool(name):
    if HERE.name == 'Resources' and HERE.parent.name == 'Contents':
        return str(HERE / 'runtime' / 'bin' / name)
    return name  # Checkout tests use the developer's PATH.
