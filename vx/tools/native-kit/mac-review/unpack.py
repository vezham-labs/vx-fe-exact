from io import BytesIO
from pathlib import Path
from stat import S_IFDIR, S_IFREG, S_IFMT
from sys import stdin
from zipfile import ZipFile
from shutil import copyfileobj
from unicodedata import normalize

# vx-bot/NOTE: Validate all names before writing. Use the same ZIP parser for extraction.
with ZipFile(BytesIO(stdin.buffer.read())) as archive:
    target = Path.cwd()
    if any(target.iterdir()):
        raise ValueError("Expected an empty destination")
    entries = archive.infolist()
    if len(entries) > 8192 or sum(e.file_size for e in entries) > 640 * 1024 ** 2:
        raise ValueError("Unexpected app size")
    names, roots = set(), set()
    for entry in entries:
        name = entry.filename.removesuffix("/")
        parts = name.split("/")
        key = normalize("NFD", name).casefold()
        kind = S_IFMT(entry.external_attr >> 16)
        if (key in names or set(parts) & {"", ".", ".."} or
                any(c in name for c in "\\:\x00\r\n") or
                kind not in (0, S_IFDIR if entry.is_dir() else S_IFREG)):
            raise ValueError("Unsafe app archive")
        roots.add(parts[0])
        names.add(key)
    if len(roots) != 1 or not roots.pop().endswith(".app"):
        raise ValueError("Expected a single Mac app")
    for entry in entries:
        dest = target / entry.filename
        if entry.is_dir():
            dest.mkdir(exist_ok=True, parents=True)
            continue
        dest.parent.mkdir(exist_ok=True, parents=True)
        with archive.open(entry) as src, dest.open("xb") as out:
            copyfileobj(src, out)
        dest.chmod(0o700 if (entry.external_attr >> 16) & 0o111 else 0o600)
