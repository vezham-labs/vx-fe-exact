"""Read up to three small JSON reports from standard input. Never extract archive paths."""

import base64
import io
import json
import re
import stat
import sys
import zipfile

result = {}
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as archive:
    entries = archive.infolist()
    if not 1 <= len(entries) <= 3:
        raise ValueError("Unexpected report count")
    for entry in entries:
        name = entry.filename
        if (not re.fullmatch(r"[a-z][a-z0-9-]{0,63}\.json", name)
                or name in result or entry.orig_filename != name
                or entry.flag_bits & 1
                or stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG)
                or not 0 < entry.file_size <= 1024 * 1024):
            raise ValueError("Invalid report entry")
        result[name] = base64.b64encode(archive.read(entry)).decode("ascii")
print(json.dumps(result))
