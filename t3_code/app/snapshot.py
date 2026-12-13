# Runs before SSH and T3, as nobody with the coder group. Only the snapshot
# is exposed to coder. The live configuration stays behind the /ha gate.
import json
import os
from pathlib import Path
import re
import stat
import sys

source = Path('/ha/config')
target = Path('/run/ha-selected')
excluded = re.compile(r'secret|password|credential|token|private[_-]?key', re.I)
extensions = {'.yaml', '.yml', '.json', '.jinja', '.jinja2', '.j2', '.md'}


def copy_selected():
    selection = json.load(sys.stdin)
    if not isinstance(selection, list) or not selection:
        raise ValueError()
    remaining = 64 * 1024 * 1024
    entries = 10000
    os.umask(0o027)
    for name in selection:
        if not isinstance(name, str) or not re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_.-]*', name):
            raise ValueError()
        base = source / name
        if base.is_symlink() or not base.is_dir() or excluded.search(name):
            raise ValueError()
        for root, dirs, files, parent in os.fwalk(base, follow_symlinks=False):
            entries -= len(dirs) + len(files) + 1
            if entries < 0:
                raise ValueError()
            dirs[:] = [d for d in dirs if not d.startswith('.') and not excluded.search(d)]
            dest = target / Path(root).relative_to(source)
            dest.mkdir(parents=True, exist_ok=True)
            for file in files:
                if file.startswith('.') or excluded.search(file) or Path(file).suffix.lower() not in extensions:
                    continue
                info = os.stat(file, dir_fd=parent, follow_symlinks=False)
                if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
                    continue
                try:
                    fd = os.open(file, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
                except PermissionError:
                    continue
                with os.fdopen(fd, 'rb') as stream:
                    if not os.path.samestat(info, os.fstat(fd)):
                        raise ValueError()
                    data = stream.read(min(remaining, 4 * 1024 * 1024) + 1)
                    if len(data) > min(remaining, 4 * 1024 * 1024):
                        raise ValueError()
                    remaining -= len(data)
                    (dest / file).write_bytes(data)


try:
    copy_selected()
except (ValueError, OSError, RecursionError):
    sys.exit('Cannot create selected configuration snapshot. Check directories, access and size.')
