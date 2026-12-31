"""Attach independent Git metadata to an existing write-full snapshot."""
import hashlib
import os
from pathlib import Path
import pwd
import re
import stat
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit

# Isolated mode leaves the script's directory off the import path.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from snapshot import open_file

# Ignore new files by default, but let Git descend to tracked paths. Ignoring
# the parent directory makes even an explicit add of a tracked child fail.
EXCLUDE = '*\n!*/\n'
# Name the failing step in the app log. Never log paths, URLs or Git output.
step = 'read-live'


def at(name):
    global step
    step = name


def git(*args, cwd=None, data=None):
    return subprocess.run(['git', *args], cwd=cwd, input=data, capture_output=True,
                          timeout=45, check=True).stdout


def metadata(directory, name):
    fd = open_file(directory, name)
    with os.fdopen(fd, 'rb') as stream:
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > 65536:
            raise ValueError()
        return stream.read(65536)


def discover(directory):
    # Parse two files only. Never invoke Git in the live repository or copy its config.
    ref = metadata(directory, 'HEAD').decode().strip()
    if not ref.startswith('ref: refs/heads/'):
        raise ValueError()
    branch = ref.removeprefix('ref: refs/heads/')
    git('check-ref-format', '--branch', branch)
    raw = git('config', '--file', '-', '--no-includes', '--get-all', 'remote.origin.url',
              data=metadata(directory, 'config')).decode().rstrip('\n')
    if any(c.isspace() or ord(c) < 32 or c == '\\' for c in raw):
        raise ValueError()
    url = urlsplit(raw)
    if (url.scheme != 'https' or not url.hostname or url.query or url.fragment
            or not re.fullmatch(r'[a-zA-Z0-9.-]+', url.hostname) or not url.path.strip('/')):
        raise ValueError()
    host = url.hostname + (f':{url.port}' if url.port else '')
    return 'https://' + host + url.path, branch


def attach(target, cache, url, branch):
    # A Git file survives ordinary refreshes. The actual index, refs and unpushed
    # commits live in the app data volume and survive snapshot recreation.
    key = hashlib.sha256(f'{url}\0{branch}'.encode()).hexdigest()
    directory = cache / key
    cache.mkdir(mode=0o700, parents=True, exist_ok=True)
    state = 'ready'
    if not directory.exists():
        at('clone')
        with tempfile.TemporaryDirectory(dir=cache) as work:
            git('clone', '--no-checkout', '--single-branch', '--branch', branch, '--', url, work)
            git('read-tree', 'HEAD', cwd=work)
            git('config', 'core.filemode', 'false', cwd=work)
            git('config', 'pull.ff', 'only', cwd=work)
            repo = Path(work) / '.git'
            (repo / 'info/exclude').write_text(EXCLUDE)
            hook = repo / 'hooks/pre-commit'
            hook.write_text('#!/bin/sh\nexec /usr/bin/python3 -I /opt/app/project_git.py check\n')
            hook.chmod(0o700)
            repo.rename(directory)
    else:
        at('check-repository')
        if git('config', '--file', str(directory / 'config'), '--get', 'remote.origin.url').decode().strip() != url:
            raise ValueError()
        # Upgrade only the original app-generated rule. Preserve custom rules.
        exclude = directory / 'info/exclude'
        if exclude.is_file() and not exclude.is_symlink() and exclude.stat().st_size == 2:
            if exclude.read_bytes() == b'*\n':
                with exclude.open('a') as rules:
                    rules.write('!*/\n')
        at('fetch')
        try:
            git('--git-dir', str(directory), 'fetch', '--no-tags', 'origin')
        except (subprocess.SubprocessError, OSError):
            state = 'offline'

    # Keep IntelliJ's remote settings across snapshot rebuilds. They must never
    # overwrite the separate mappings on a developer's Samba workstation.
    at('prepare-ide')
    idea = cache / (key + '-idea')
    idea.mkdir(mode=0o700, exist_ok=True)
    if idea.is_symlink() or not idea.is_dir():
        raise ValueError()
    # A missing tracked path would look like a deletion in the IDE.
    at('check-tracked')
    args = ['--git-dir', str(directory), '--work-tree', str(target)]
    tracked = git(*args, 'ls-files', '-z').split(b'\0')[:-1]
    if any(not (target / os.fsdecode(name)).is_file() for name in tracked):
        raise ValueError()
    at('attach')
    (target / '.idea').symlink_to(idea, target_is_directory=True)
    with (target / '.git').open('x') as marker:
        marker.write(f'gitdir: {directory}\n')
    return state


def check():
    # git commit --only may use a temporary index. Inherit GIT_INDEX_FILE.
    paths = git('diff', '--cached', '--no-renames', '--name-only', '-z', '--').split(b'\0')[:-1]
    for raw in paths:
        path = os.fsdecode(raw)
        blob = git('show', ':0:' + path)
        subprocess.run(['/usr/local/bin/ha-config', 'verify', str(Path.cwd() / path)], input=blob,
                       check=True, stdout=subprocess.DEVNULL, timeout=30)


def start():
    user = pwd.getpwnam('coder')
    directory = os.open('/ha-live/config/.git', os.O_DIRECTORY | os.O_NOFOLLOW)
    os.setgroups([])
    os.setgid(user.pw_gid)
    os.setuid(user.pw_uid)
    os.chdir('/data/home')
    try:
        url, branch = discover(directory)
    finally:
        os.close(directory)
    return attach(Path('/ha/config'), Path('/data/home/.ha-git'), url, branch)


if __name__ == '__main__':
    try:
        if sys.argv[1:] == ['check']:
            check()
        else:
            print(start())
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        if sys.argv[1:] == ['check']:
            sys.exit('Commit blocked. Run ha-config apply first and stage only verified files.')
        print(f'Git setup error. {type(error).__name__} step={step} '
              f'errno={getattr(error, "errno", None)} exit={getattr(error, "returncode", None)}', file=sys.stderr)
        sys.exit('Git setup failed. Check the branch, HTTPS origin, sign-in and tracked files.')
