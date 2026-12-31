"""Prepare and refresh filtered working copies. Only write modes permit applying edits."""
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import secrets
import socket
import stat
import subprocess
import sys
import time
from typing import NamedTuple

LIVE = Path('/ha-live/config')
FULL = Path('/ha/config')
SELECTED = Path('/run/ha-selected')
SOCKET = '/run/ha-config.sock'
DOS_ATTRIBUTE = 'user.DOSATTRIB'
MAX_FILE = 4 * 1024 * 1024
MAX_LOG = 16 * 1024 * 1024
MAX_TOTAL = 512 * 1024 * 1024
MAX_ENTRIES = 50000
# Longer than the kernel's 45 second lease break time.
LEASE_WAIT = 50
EXCLUDED = re.compile(r'secret|password|credential|token|private[_-]?key', re.I)
DATABASE = re.compile(r'\.(?:db[0-9]*|sqlite[0-9]*|s[23]db)(?:$|[-.])', re.I)
SQLITE_HEADER = b'SQLite format 3\x00'
LOG = re.compile(r'(?:\.log(?:$|[.-])|^OZW_Log\.txt$)', re.I)
PRIVATE = {'.git', '.idea', '.storage', '.ssh', '.cloud', '.ha_run.lock', '.ha_version', '__pycache__'}
EXTENSIONS = {'.yaml', '.yml', '.json', '.jinja', '.jinja2', '.j2', '.md'}
ROOT_FILES = {'configuration.yaml', 'automations.yaml', 'scripts.yaml', 'scenes.yaml',
              'groups.yaml', 'customize.yaml'}
INSTRUCTIONS = """# Home Assistant working copy

Before planning or editing Home Assistant files, run `ha-config refresh` yourself.
Wait for "Refreshed" and re-read the relevant files. If refresh fails, stop and
report it. Never discard unapplied edits or restart the app to force a refresh.
"""
WRITE_INSTRUCTIONS = """
After editing, review the diff and run `ha-config apply FILE` yourself for each
intended change. Use the file's absolute path. Check for "Applied and verified"
before reporting success. On conflict, stop and report it. Never overwrite another
edit, reload or restart Home Assistant without authorization. Unapplied changes
disappear when this app restarts.
"""


class Selection(NamedTuple):
    folders: tuple[str, ...] = ()
    files: frozenset[str] = frozenset()
    full: bool = False

    def __bool__(self):
        # Only a path selection restricts the snapshot to specific folders or files.
        return bool(self.folders or self.files)


def access(options):
    mode = options.get('homeassistant_access_mode', 'automatic')
    if mode == 'disabled':
        return 'off', Selection()
    selection = options.get('homeassistant_selection', {})
    if not isinstance(selection, dict) or selection.keys() - {'files', 'folders', 'custom_folders'}:
        raise ValueError()
    files = selection.get('files', [])
    if not isinstance(files, list) or any(not isinstance(f, str) or f not in ROOT_FILES for f in files):
        raise ValueError()
    legacy = [options.get('homeassistant_common_folders', []), options.get('homeassistant_directories', [])]
    folders = []
    for names in [*legacy, selection.get('folders', []), selection.get('custom_folders', [])]:
        if not isinstance(names, list):
            raise ValueError()
        for name in names:
            if (not isinstance(name, str) or not re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_.-]*', name)
                    or EXCLUDED.search(name)):
                raise ValueError()
            folders.append(name)
    selected = Selection(tuple(dict.fromkeys(folders)), frozenset(files))
    if mode == 'automatic':
        if not selected and options.get('homeassistant_config_access') is not True:
            return 'off', Selection()
        mode = 'read-only'
    if mode == 'read-only':
        return ('selected' if selected else 'read-only'), selected
    if mode == 'write-selected' and selected:
        return mode, selected
    # Keep formerly invalid write-all + legacy lists blocked on upgrade. New
    # picker values are retained by Supervisor when switching between modes.
    if mode in ('write-all', 'write-full') and not any(legacy):
        return mode, Selection(full=mode == 'write-full')
    raise ValueError()


def permitted(name, selected):
    if selected.full:
        return (name.lower() not in PRIVATE and not name.startswith('.ha-t3-')
                and not DATABASE.search(name))
    return (not name.startswith('.') and name != 'AGENTS.md'
            and Path(name).suffix.lower() in EXTENSIONS
            and not (selected and EXCLUDED.search(name)))


def identity(info):
    return info.st_dev, info.st_ino


class NotRegular(ValueError):
    pass


class ReplacedFile(ValueError):
    pass


def open_file(parent, name):
    """Open for reading, waiting while Samba holds a lease on a file a computer has open."""
    deadline = time.monotonic() + LEASE_WAIT
    while True:
        try:
            return os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
        except BlockingIOError:
            # The refused open asked the holder to release. The kernel enforces it.
            if time.monotonic() >= deadline:
                raise
            time.sleep(0.1)


def read_file(parent, name, *, full_scan=False, log_copy=False):
    info = os.stat(name, dir_fd=parent, follow_symlinks=False)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise NotRegular()
    fd = open_file(parent, name)
    with os.fdopen(fd, 'rb') as stream:
        opened = os.fstat(fd)
        if not os.path.samestat(info, opened):
            raise ReplacedFile()
        # The holder may have saved its changes before releasing the file.
        info = opened
        tail = full_scan and LOG.search(name)
        # Only the live scan may truncate. Check the entire working copy for edits.
        limit = MAX_LOG if tail or log_copy else MAX_FILE
        if full_scan:
            if info.st_size > MAX_FILE and not tail:
                raise NotRegular()
            if stream.read(len(SQLITE_HEADER)) == SQLITE_HEADER:
                raise NotRegular()
            stream.seek(max(0, info.st_size - limit))
        data = stream.read(limit if tail else limit + 1)
        if len(data) > limit:
            raise ValueError()
        return data, info


class Version(NamedTuple):
    identity: tuple[int, int]
    ctime_ns: int
    digest: bytes
    mtime_ns: int


def version(data, info):
    return Version(identity(info), info.st_ctime_ns, hashlib.sha256(data).digest(), info.st_mtime_ns)


class RefreshProgress:
    """Keep only the current step. Never report request data or exception text."""
    operation = 'request'
    path = Path('.')

    def at(self, operation, path=Path('.')):
        self.operation, self.path = operation, path

    def failure(self, error, action='Refresh'):
        path = self.path
        if path.is_absolute() or '..' in path.parts:
            label = '[redacted]'
        else:
            label = '/'.join(
                part if re.fullmatch(r'[A-Za-z0-9_.-]{1,128}', part) and not EXCLUDED.search(part)
                else '[redacted]' for part in path.parts
            ) or '.'
        number = getattr(error, 'errno', None)
        if number is None and isinstance(error.__cause__, OSError):
            number = error.__cause__.errno
        return (f'{action} failed. {type(error).__name__} operation={self.operation} '
                f'path={label[:256]} errno={number if number is not None else "n/a"}')


def scan(source_fd, selection, *, contents=True, progress=None):
    """Use the same file filters, size limits and directory checks on every scan."""
    directories, versions, files_by_path = {}, {}, {}
    progress = progress or RefreshProgress()
    side = 'live' if contents else 'copy'
    progress.at('scan-' + side)
    remaining = MAX_TOTAL
    entries = MAX_ENTRIES
    # Read individual root files directly. Never recurse from the root for a
    # file-only selection, and never treat an unavailable selection as full access.
    if selection.files:
        directories[Path('.')] = identity(os.fstat(source_fd))
        entries -= len(selection.files)
        for name in selection.files:
            progress.at('read-' + side, Path(name))
            data, info = read_file(source_fd, name)
            remaining -= len(data)
            if contents:
                files_by_path[Path(name)] = data
            versions[Path(name)] = version(data, info)
    for folder in (selection.folders if selection else ('.',)):
        progress.at('scan-' + side, Path(folder))
        try:
            info = os.stat(folder, dir_fd=source_fd, follow_symlinks=False)
        except FileNotFoundError as error:
            raise ValueError('Missing configuration folder') from error
        if not stat.S_ISDIR(info.st_mode):
            raise ValueError('Expected a directory without links')
        for root, dirs, files, parent in os.fwalk(folder, dir_fd=source_fd, follow_symlinks=False):
            relative = Path(root)
            progress.at('scan-' + side, relative)
            entries -= len(dirs) + len(files) + 1
            if not contents and not selection.full and Path(root) == Path(folder) and 'AGENTS.md' in files:
                entries += 1  # The app adds this file after scanning the source.
            if entries < 0:
                progress.at('entry-limit-' + side, relative)
                raise ValueError()
            if selection.full:
                dirs[:] = [d for d in dirs if permitted(d, selection)]
            else:
                dirs[:] = [d for d in dirs if not d.startswith('.') and d != '__pycache__'
                           and not (selection and EXCLUDED.search(d))]
            directories[relative] = identity(os.fstat(parent))
            for name in files:
                if not permitted(name, selection):
                    continue
                path = relative / name
                progress.at('read-' + side, path)
                try:
                    data, info = read_file(parent, name, full_scan=selection.full and contents,
                                           log_copy=selection.full and not contents and LOG.search(name))
                except (PermissionError, FileNotFoundError, NotRegular):
                    continue
                remaining -= len(data)
                if remaining < 0:
                    progress.at('size-limit-' + side, path)
                    raise ValueError()
                if contents:
                    files_by_path[path] = data
                versions[path] = version(data, info)
            progress.at('scan-' + side, relative)
        if Path(folder) not in directories:
            raise ValueError()
    return directories, versions, files_by_path


def scan_live(source_fd, selection, progress):
    # An atomic save can race stat/open. Retry only this read-only live scan,
    # never a working-copy check or an operation that may already have written.
    try:
        return scan(source_fd, selection, progress=progress)
    except ReplacedFile:
        pass
    # Release the failed scan's traceback and buffered files before retrying.
    return scan(source_fd, selection, progress=progress)


def snapshot(source_fd, target, selection, writable, progress=None):
    progress = progress or RefreshProgress()
    directories, versions, files = scan_live(source_fd, selection, progress)
    progress.at('write-copy')
    for path in directories:
        (target / path).mkdir(parents=True, exist_ok=True)
    for path, data in files.items():
        (target / path).write_bytes(data)
        if selection.full and LOG.search(path.name):
            (target / path).chmod(0o440)
            os.utime(target / path, ns=(versions[path].mtime_ns,) * 2)
    if selection.full:
        # Keep the repository's own AGENTS.md byte-identical.
        return directories, versions
    instructions = INSTRUCTIONS + (WRITE_INSTRUCTIONS if writable else '')
    for folder in ['', *selection.folders]:
        (target / folder / 'AGENTS.md').write_text(instructions)
    return directories, versions


@contextmanager
def open_directory(source, path, expected=None):
    # Pin each component. A symlink or replacement since startup invalidates the grant.
    fd = os.dup(source) if isinstance(source, int) else os.open(source, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        for component in path.parts:
            child = os.open(component, os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = child
        if expected is not None and identity(os.fstat(fd)) != expected:
            raise ValueError()
        yield fd
    finally:
        os.close(fd)


class Conflict(Exception):
    pass


def apply(source, selected, directories, versions, path, data, *, log_mtime=None):
    log = selected.full and LOG.search(path.name)
    if (log and log_mtime is None) or (selected.full and data.startswith(SQLITE_HEADER)):
        raise ValueError()
    if (path.is_absolute() or '..' in path.parts or path.parent not in directories
            or not permitted(path.name, selected) or len(data) > (MAX_LOG if log else MAX_FILE)):
        raise ValueError()
    # The root directory descriptor also covers siblings. Only existing,
    # explicitly selected root files may be replaced through it.
    if selected and path.parent == Path('.') and (path.name not in selected.files or path not in versions):
        raise ValueError()
    name = path.name
    with open_directory(source, path.parent, directories[path.parent]) as parent:
        expected = versions.get(path)
        dos_attribute = None
        if expected is not None:
            current, info = read_file(parent, name, log_copy=log)
            if version(current, info) != expected:
                raise Conflict()
            if current == data and (not log or info.st_mtime_ns == log_mtime):
                return
            # Replacing a file with ACLs or special bits could change its permissions.
            fd = open_file(parent, name)
            try:
                if not os.path.samestat(info, os.fstat(fd)):
                    raise Conflict()
                attributes = os.listxattr(fd)
                if info.st_mode & 0o7000 or set(attributes) - {DOS_ATTRIBUTE}:
                    raise ValueError()
                if DOS_ATTRIBUTE in attributes:
                    dos_attribute = os.getxattr(fd, DOS_ATTRIBUTE)
            finally:
                os.close(fd)
        temp = '.ha-t3-' + secrets.token_hex(16)
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=parent)
        try:
            with os.fdopen(fd, 'wb') as stream:
                stream.write(data)
                stream.flush()
                if log:
                    os.fchmod(fd, 0o440)
                    os.utime(fd, ns=(log_mtime,) * 2)
                elif expected is not None:
                    os.fchown(fd, info.st_uid, info.st_gid)
                    os.fchmod(fd, stat.S_IMODE(info.st_mode))
                    # Copy only Samba metadata from the original, never from the draft.
                    if dos_attribute is not None:
                        os.setxattr(fd, DOS_ATTRIBUTE, dos_attribute)
                        if os.getxattr(fd, DOS_ATTRIBUTE) != dos_attribute:
                            raise ValueError()
                else:
                    os.fchmod(fd, 0o644)
                os.fsync(fd)
            if expected is None:
                # Create without clobbering a new, excluded or previously unreadable file.
                os.link(temp, name, src_dir_fd=parent, dst_dir_fd=parent)
            else:
                if version(*read_file(parent, name, log_copy=log)) != expected:
                    raise Conflict()
                os.replace(temp, name, src_dir_fd=parent, dst_dir_fd=parent)
        finally:
            try:
                os.unlink(temp, dir_fd=parent)
            except FileNotFoundError:
                pass
        os.fsync(parent)
        saved, info = read_file(parent, name, log_copy=log)
        if saved != data:
            raise Conflict()
        versions[path] = version(saved, info)


class PendingEdits(Exception):
    pass


def refresh(source_fd, target, selection, versions, *, progress=None):
    """Preflight the whole copy before overwriting anything. Keep project paths open."""
    progress = progress or RefreshProgress()
    fresh_dirs, fresh, files = scan_live(source_fd, selection, progress)
    progress.at('open-copy')
    with open_directory(target, Path('.')) as root:
        local_dirs, local, _ = scan(root, selection, contents=False, progress=progress)
    progress.at('check-copy')
    if local.keys() != versions.keys() or any(local[p].digest != versions[p].digest for p in local):
        raise PendingEdits()

    # All local operations run as the copy owner. Never follow a project link,
    # even if it appeared after the preflight. Parents precede children in fwalk.
    for path in fresh_dirs:
        if path not in local_dirs:
            progress.at('mkdir-copy', path)
            with open_directory(target, path.parent, local_dirs[path.parent]) as parent:
                os.mkdir(path.name, mode=0o750, dir_fd=parent)
                local_dirs[path] = identity(os.stat(path.name, dir_fd=parent, follow_symlinks=False))
    for path, data in files.items():
        log_mtime = fresh[path].mtime_ns if selection.full and LOG.search(path.name) else None
        if (path not in local or local[path].digest != fresh[path].digest
                or (log_mtime is not None and local[path].mtime_ns != log_mtime)):
            # Only refresh supplies a log timestamp, never a client request.
            progress.at('write-copy', path)
            apply(target, selection, local_dirs, local, path, data, log_mtime=log_mtime)
    for path in versions.keys() - fresh.keys():
        progress.at('remove-copy', path)
        with open_directory(target, path.parent, local_dirs[path.parent]) as parent:
            log = selection.full and LOG.search(path.name)
            if version(*read_file(parent, path.name, log_copy=log)) != local[path]:
                raise PendingEdits()
            os.unlink(path.name, dir_fd=parent)
    return fresh_dirs, fresh


@contextmanager
def as_owner(credentials):
    uid, gid = credentials
    previous_uid, previous_gid = os.geteuid(), os.getegid()
    os.setegid(gid)
    os.seteuid(uid)
    try:
        yield
    finally:
        os.seteuid(previous_uid)
        os.setegid(previous_gid)


def serve(server, source_fd, target, selection, writable, credentials, directories, versions):
    # The unprivileged client sends bytes, never a local path for root to read.
    while True:
        client, _ = server.accept()
        with client:
            client.settimeout(5)
            action = None
            progress = RefreshProgress()
            try:
                with client.makefile('rb') as stream:
                    request = json.loads(stream.readline(8192))
                    action = request['action']
                    data = stream.read(MAX_FILE + 1)
                if action == 'refresh' and not data:
                    progress.at('switch-owner')
                    with as_owner(credentials):
                        directories, versions = refresh(source_fd, target, selection, versions, progress=progress)
                        progress.at('restore-owner')
                    reply = b'Refreshed'
                elif action == 'verify' and selection.full and writable:
                    path = Path(request['path']).relative_to(target)
                    if (len(data) != request['size'] or path not in versions
                            or len(data) > MAX_FILE or LOG.search(path.name)):
                        raise ValueError()
                    with as_owner(credentials), open_directory(source_fd, path.parent, directories[path.parent]) as parent:
                        current, info = read_file(parent, path.name)
                        if version(current, info) != versions[path] or current != data:
                            raise Conflict()
                    reply = b'Verified'
                elif action == 'apply' and writable:
                    if len(data) != request['size']:
                        raise ValueError()
                    path = Path(request['path']).relative_to(target)
                    apply(LIVE, selection, directories, versions, path, data)
                    reply = b'Applied and verified'
                else:
                    reply = b'Command denied. Check the configured access mode.'
            except PendingEdits:
                reply = b'Refresh stopped. Preserve unapplied changes before refreshing.'
            except (Conflict, FileExistsError, FileNotFoundError):
                reply = b'Conflict: a file changed or already exists. Review before retrying.'
            except (OSError, ValueError, TypeError, KeyError, RecursionError) as error:
                if action == 'refresh':
                    message = progress.failure(error)
                    print(message, file=sys.stderr, flush=True)
                    reply = message.encode()
                else:
                    reply = b'Apply failed. Check path, file type, permissions and size.'
            try:
                client.sendall(reply)
            except OSError:
                pass


def start(progress):
    progress.at('read-options')
    state, selection = access(json.loads(Path('/data/options.json').read_text()))
    if state == 'off':
        return state
    writable = state in ('write-selected', 'write-all', 'write-full')
    progress.at('check-mount')
    mounts = subprocess.check_output(['findmnt', '-rn', '--mountpoint', LIVE, '--submounts',
                                      '--output', 'VFS-OPTIONS'], text=True).splitlines()
    if len(mounts) != 1 or (writable and 'rw' not in mounts[0].split(',')):
        raise ValueError()
    progress.at('prepare-copy')
    target = SELECTED if selection else FULL
    coder = pwd.getpwnam('coder')
    owner = coder if writable else pwd.getpwnam('nobody')
    target.mkdir()
    os.chown(target, owner.pw_uid, coder.pw_gid)
    os.chmod(target, 0o750)
    # Open only the live directory here. All scans use the unprivileged owner
    # through this descriptor. The parent stays root-only, including during refresh.
    source_fd = os.open(LIVE, os.O_DIRECTORY | os.O_NOFOLLOW)
    if selection.full:
        guide = FULL.parent / 'AGENTS.md'
        guide.write_text(INSTRUCTIONS + WRITE_INSTRUCTIONS + (
            '\nLog files are read-only snapshots. Refresh before reading them. Large logs show only '
            'the last 16 MiB. Use Home Assistant History for state changes and system logs for '
            'current Core messages when available. Never publish logs or credentials.\n'
            'If Git is attached, check status and fetch before editing. Stop on divergence or '
            'unexpected changes. Apply and verify each file before staging it. Use '
            '`git add -- FILE` for tracked files. New files are ignored by default. Use '
            '`git add -f -- FILE` only for an individually reviewed new file. Review the staged '
            'diff. Never bypass the commit check or pull changes over live edits.\n'))
        guide.chmod(0o644)
    os.chmod(FULL.parent, 0o750)
    os.setgroups([])
    credentials = owner.pw_uid, coder.pw_gid
    os.umask(0o027)
    with as_owner(credentials):
        directories, versions = snapshot(source_fd, target, selection, writable, progress)
    progress.at('start-service')
    if selection:
        os.chmod(FULL.parent, 0o700)
        # Atomic editor saves and refreshes of root files need a writable parent.
        if not selection.files:
            os.chown(target, 0, coder.pw_gid)
    with socket.socket(socket.AF_UNIX) as server:
        server.bind(SOCKET)
        os.chown(SOCKET, 0, coder.pw_gid)
        os.chmod(SOCKET, 0o660)
        server.listen(4)
        if os.fork() == 0:
            os.dup2(2, 1)
            if not writable:
                os.setgid(coder.pw_gid)
                os.setuid(owner.pw_uid)
            serve(server, source_fd, target, selection, writable, credentials, directories, versions)
    os.close(source_fd)
    return state


if __name__ == '__main__':
    progress = RefreshProgress()
    try:
        print(start(progress))
    except (ValueError, OSError, RecursionError, subprocess.CalledProcessError) as error:
        print(progress.failure(error, 'Startup'), file=sys.stderr)
        sys.exit('HA file access blocked. Check mode, selected files and folders, mount, permissions and size.')
