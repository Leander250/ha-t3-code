"""Stream a disposable cold backup to tar using Supervisor's path matching."""
from pathlib import Path
import re
import sys
import tarfile

manifest = Path("/opt/config.yaml").read_text()
section = manifest.split("\nbackup_exclude:\n", 1)[1]
patterns = re.findall(r'^  - "(/data/[^"]+)"$', section, re.M)
assert patterns


def include(entry):
    # Supervisor matches the full source path, even though the archive is relative.
    def excluded(root):
        path = Path("/data", root, "data/local_t3_code_test", entry.name)
        return any(path.match(pattern) for pattern in patterns)

    skip = excluded("apps")
    assert skip == excluded("addons")
    return None if skip else entry


with tarfile.open(fileobj=sys.stdout.buffer, mode="w|") as archive:
    archive.add("/source", arcname=".", filter=include)
