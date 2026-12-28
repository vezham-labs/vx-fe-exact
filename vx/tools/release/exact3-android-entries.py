"""Fingerprint every payload member of a locally built, verified APK."""

import hashlib
import json
import stat
import sys
import zipfile

entries = []
with zipfile.ZipFile(sys.argv[1]) as apk:
    for entry in apk.infolist():
        mode = entry.external_attr >> 16
        if (entry.is_dir() or entry.flag_bits & 1 or
                stat.S_IFMT(mode) not in (0, stat.S_IFREG) or
                entry.filename != entry.orig_filename or
                not 0 < entry.file_size <= 128 * 1024 * 1024):
            raise ValueError("Expected a regular, nonempty APK member")
        with apk.open(entry) as data:
            checksum = hashlib.sha256()
            for chunk in iter(lambda: data.read(256 * 1024), b""):
                checksum.update(chunk)
        entries.append(dict(file=entry.filename, size=entry.file_size,
                            mode=stat.S_IMODE(mode), method=entry.compress_type,
                            sha256=checksum.hexdigest()))
print(json.dumps(entries))
