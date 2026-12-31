"""Use only disposable directories, without a Docker daemon or Home Assistant."""
import errno
import importlib.util
import json
import os
from pathlib import Path
import socket
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

app = Path(__file__).resolve().parents[1] / 't3_code/app'
spec = importlib.util.spec_from_file_location('snapshot', app / 'snapshot.py')
ha = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ha)


class AccessTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.live, self.copy = root / 'live', root / 'copy'
        self.folder = self.live / 'blueprints'
        self.folder.mkdir(parents=True)
        self.copy.mkdir()
        self.source = os.open(self.live, os.O_DIRECTORY)
        self.addCleanup(os.close, self.source)
        self.file = self.folder / 'example.yaml'
        self.file.write_bytes(b'old')
        self.file.chmod(0o640)
        (self.live / 'outside.yaml').write_bytes(b'outside')

    def test_full_mode_is_explicit_and_preserves_project_files(self):
        names = ['.gitignore', '.gitattributes', 'AGENTS.md', 'script.sh',
                 'test.py', 'site.js', 'test.conf', 'token.txt', 'no_extension']
        for name in names:
            (self.live / name).write_bytes(b'original')
        mode, full = ha.access({'homeassistant_access_mode': 'write-full'})
        self.assertEqual(mode, 'write-full')
        self.assertTrue(full.full)
        with self.assertRaises(ValueError):
            ha.access({'homeassistant_access_mode': mode, 'homeassistant_directories': ['blueprints']})
        for name in names:
            self.assertFalse(ha.permitted(name, ha.Selection()))
        dirs, versions = ha.snapshot(self.source, self.copy, full, True)
        for name in names:
            self.assertEqual((self.copy / name).read_bytes(), b'original')
            (self.copy / name).write_bytes(b'updated')
            ha.apply(self.live, full, dirs, versions, Path(name), b'updated')
            self.assertEqual((self.live / name).read_bytes(), b'updated')
        ha.refresh(self.source, self.copy, full, versions)

    def test_full_mode_blocks_databases_and_private_runtime_files(self):
        full = ha.Selection(full=True)
        for name in ['.storage', '.git', '.ssh', '__pycache__']:
            (self.live / name).mkdir()
            (self.live / name / 'data').write_bytes(b'private')
        blocked = ['ha.db', 'ha.db-shm', 'ha.db-wal', 'zigbee.db-journal', 'ha.sqlite',
                   'ha.SQLITE3-wal', '.ha_run.lock', '.git/config', '.storage/data',
                   '.ssh/data', '__pycache__/data']
        for name in blocked:
            (self.live / name).write_bytes(b'private')
        magic = b'SQLite format 3\x00data'
        (self.live / 'renamed').write_bytes(magic)
        (self.live / 'large').write_bytes(b'x' * (ha.MAX_FILE + 1))
        (self.live / 'linked').symlink_to(self.file)
        dirs, versions = ha.snapshot(self.source, self.copy, full, True)
        for name in blocked + ['linked', 'renamed', 'large']:
            with self.subTest(name=name):
                self.assertFalse((self.copy / name).exists())
                with self.assertRaises((ValueError, FileExistsError)):
                    ha.apply(self.live, full, dirs, versions, Path(name), b'bad')
        with self.assertRaises(ValueError):
            ha.apply(self.live, full, dirs, versions, Path('new'), magic)
        self.assertEqual((self.live / 'renamed').read_bytes(), magic)

    def test_total_size_limit(self):
        full = ha.Selection(full=True)
        for number in range(17):
            (self.live / f'part{number}').write_bytes(b'x' * ha.MAX_FILE)
        # 68 MiB was over the earlier limit.
        ha.snapshot(self.source, self.copy, full, True)
        self.assertEqual((self.copy / 'part16').stat().st_size, ha.MAX_FILE)
        original, ha.MAX_TOTAL = ha.MAX_TOTAL, 16 * ha.MAX_FILE
        try:
            with self.assertRaises(ValueError):
                ha.scan(self.source, full)
        finally:
            ha.MAX_TOTAL = original

    def test_entry_limit(self):
        full = ha.Selection(full=True)
        for number in range(10001):
            (self.live / f'entry{number}').touch()
        # More than the earlier limit of 10,000.
        ha.scan(self.source, full)
        original, ha.MAX_ENTRIES = ha.MAX_ENTRIES, 10000
        try:
            with self.assertRaises(ValueError):
                ha.scan(self.source, full)
        finally:
            ha.MAX_ENTRIES = original

    def test_startup_scan_retries_a_replaced_file_once(self):
        full = ha.Selection(full=True)
        (self.live / 'state.yaml').write_bytes(b'live')
        original = ha.read_file
        for failures in (1, 2):
            with self.subTest(failures=failures):
                left = [failures]

                # Directory order differs between filesystems, so fail one named file.
                def replaced(parent, name, **kwargs):
                    self.assertIsNone(sys.exception(), 'Retry must run outside the failed scan handler')
                    if left[0] and name == 'state.yaml':
                        left[0] -= 1
                        raise ha.ReplacedFile()
                    return original(parent, name, **kwargs)

                progress = ha.RefreshProgress()
                target = self.copy / str(failures)
                target.mkdir()
                with patch.object(ha, 'read_file', replaced):
                    if failures == 1:
                        ha.snapshot(self.source, target, full, True, progress)
                        self.assertEqual((target / 'state.yaml').read_bytes(), b'live')
                    else:
                        with self.assertRaises(ha.ReplacedFile) as raised:
                            ha.snapshot(self.source, target, full, True, progress)
                        self.assertIn('Startup failed. ReplacedFile operation=read-live path=state.yaml',
                                      progress.failure(raised.exception, 'Startup'))

    def test_full_logs_refresh_rotate_and_never_apply(self):
        full = ha.Selection(full=True)
        path = Path('blueprints/home-assistant.log')
        log = self.live / path
        limit = 16 * 1024 * 1024
        tail = b'x' * (limit - 3) + b'end'
        log.write_bytes(b'old' + tail)
        os.utime(log, (1000000000, 1000000000))
        self.assertFalse(ha.permitted(path.name, ha.Selection()))
        dirs, versions = ha.snapshot(self.source, self.copy, full, True)
        self.assertEqual((self.copy / path).stat().st_size, limit)
        self.assertEqual((self.copy / path).read_bytes(), tail)
        self.assertEqual((self.copy / path).stat().st_mode & 0o222, 0)
        self.assertEqual((self.copy / path).stat().st_mtime_ns, log.stat().st_mtime_ns)
        for name in ['example.log', 'example.log.old', 'test.LOG.1', 'home-assistant.log.fault',
                     'OZW_Log.txt', 'example.log.2.gz']:
            with self.subTest(name=name), self.assertRaises(ValueError):
                ha.apply(self.live, full, dirs, versions, Path(name), b'bad')
        with self.assertRaises(ValueError):
            ha.apply(self.live, full, dirs, versions, path, b'bad')
        with self.assertRaises(ValueError):
            ha.apply(self.live, full, dirs, versions, Path('large.yaml'), tail)
        with log.open('ab') as stream:
            stream.write(b'next')
        dirs, versions = ha.refresh(self.source, self.copy, full, versions)
        self.assertEqual((self.copy / path).read_bytes(), tail[4:] + b'next')
        log.rename(log.with_suffix('.log.1'))
        log.write_bytes(b'new')
        dirs, versions = ha.refresh(self.source, self.copy, full, versions)
        self.assertEqual((self.copy / path).read_bytes(), b'new')
        self.assertEqual((self.copy / path.with_suffix('.log.1')).stat().st_mode & 0o222, 0)
        self.assertEqual((self.copy / path.with_suffix('.log.1')).stat().st_size, limit)
        log.with_suffix('.log.1').unlink()
        os.utime(log, (1100000000, 1100000000))
        dirs, versions = ha.refresh(self.source, self.copy, full, versions)
        self.assertEqual((self.copy / path).stat().st_mtime_ns, log.stat().st_mtime_ns)
        self.assertFalse((self.copy / path.with_suffix('.log.1')).exists())
        log.unlink()
        ha.refresh(self.source, self.copy, full, versions)
        self.assertFalse((self.copy / path).exists())

    def test_upgrades_are_never_writable(self):
        legacy = {'homeassistant_config_access': True}
        self.assertEqual(ha.access({}), ('off', ha.Selection()))
        self.assertEqual(ha.access({'homeassistant_config_access': 'true'}), ('off', ha.Selection()))
        self.assertEqual(ha.access(legacy), ('read-only', ha.Selection()))
        legacy.update(homeassistant_directories=['blueprints'], homeassistant_access_mode='automatic')
        self.assertEqual(ha.access(legacy), ('selected', ha.Selection(('blueprints',))))
        legacy.update(homeassistant_access_mode='disabled')
        self.assertEqual(ha.access(legacy), ('off', ha.Selection()))

    def test_folder_picker_combines_with_existing_names_without_widening_access(self):
        options = {'homeassistant_common_folders': ['blueprints', 'themes']}
        self.assertEqual(ha.access(options), ('selected', ha.Selection(('blueprints', 'themes'))))
        options.update(homeassistant_access_mode='write-selected',
                       homeassistant_directories=['themes', 'my_packages'])
        self.assertEqual(ha.access(options), ('write-selected', ha.Selection(('blueprints', 'themes', 'my_packages'))))
        options.update(homeassistant_access_mode='write-all', homeassistant_directories=[])
        with self.assertRaises(ValueError):
            ha.access(options)
        options.update(homeassistant_access_mode='read-only')
        for bad in [None, 'themes', ['../themes'], ['.storage']]:
            with self.assertRaises(ValueError):
                ha.access({**options, 'homeassistant_common_folders': bad})

    def test_invalid_selection_never_grants_full_access(self):
        for mode, value in [('write-selected', []), ('write-all', ['blueprints']),
                            ('write-all', None), ('invalid', []), ('write-selected', 'blueprints'),
                            ('write-selected', ['../blueprints']), ('write-selected', ['.storage']),
                            ('write-selected', ['credentials']), ('write-selected', [False])]:
            with self.subTest(mode=mode, value=value), self.assertRaises(ValueError):
                ha.access({'homeassistant_access_mode': mode, 'homeassistant_directories': value})
        (self.live / 'alias').symlink_to(self.folder)
        for folder in ['alias', 'missing']:
            with self.assertRaises(ValueError):
                ha.snapshot(self.source, self.copy, ha.Selection((folder,)), True)

    def test_top_level_yaml_picker_is_explicit_and_never_grants_folder_access(self):
        files = ['automations.yaml', 'scripts.yaml', 'configuration.yaml']
        for name in ha.ROOT_FILES | {'secrets.yaml'}:
            (self.live / name).write_bytes(b'original')
        options = {'homeassistant_selection': {'files': files}}
        for mode in ['automatic', 'read-only', 'write-selected']:
            state, selection = ha.access({**options, 'homeassistant_access_mode': mode})
            self.assertEqual(state, 'write-selected' if mode == 'write-selected' else 'selected')
            self.assertEqual(selection, ha.Selection(files=frozenset(files)))
        dirs, versions = ha.snapshot(self.source, self.copy, selection, True)
        self.assertEqual(set(p.name for p in self.copy.iterdir()), {'AGENTS.md', *files})
        for name in files:
            path = Path(name)
            (self.copy / path).write_bytes(b'reviewed')
            ha.apply(self.live, selection, dirs, versions, path, b'reviewed')
            self.assertEqual((self.live / path).read_bytes(), b'reviewed')
        for name in ['scenes.yaml', 'secrets.yaml', 'outside.yaml', 'new.yaml',
                     'blueprints/example.yaml', '.storage/core.json', '../scripts.yaml']:
            with self.subTest(name=name), self.assertRaises(ValueError):
                ha.apply(self.live, selection, dirs, versions, Path(name), b'bad')
        self.assertFalse((self.live / 'new.yaml').exists())
        self.assertEqual((self.live / 'scenes.yaml').read_bytes(), b'original')
        (self.live / 'scripts.yaml').write_bytes(b'from HA')
        dirs, versions = ha.refresh(self.source, self.copy, selection, versions)
        self.assertEqual((self.copy / 'scripts.yaml').read_bytes(), b'from HA')
        self.assertFalse((self.copy / 'outside.yaml').exists())
        (self.copy / 'scripts.yaml').write_bytes(b'unapplied')
        with self.assertRaises(ha.PendingEdits):
            ha.refresh(self.source, self.copy, selection, versions)
        self.assertEqual((self.copy / 'scripts.yaml').read_bytes(), b'unapplied')

    def test_picker_upgrades_and_mode_switches(self):
        options = {'homeassistant_selection': {'files': ['groups.yaml'], 'folders': ['blueprints'],
                                              'custom_folders': ['room', 'blueprints']}}
        state, selected = ha.access({**options, 'homeassistant_access_mode': 'write-selected'})
        self.assertEqual(selected, ha.Selection(('blueprints', 'room'), frozenset({'groups.yaml'})))
        self.assertEqual(ha.access({**options, 'homeassistant_access_mode': 'write-all'}),
                         ('write-all', ha.Selection()))
        self.assertEqual(ha.access(options), ('selected', selected))
        self.assertEqual(ha.access({**options, 'homeassistant_access_mode': 'disabled'}),
                         ('off', ha.Selection()))
        _, updated = ha.access({**options, 'homeassistant_directories': ['old']})
        self.assertEqual(updated.folders, ('old', 'blueprints', 'room'))
        self.assertEqual(updated.files, selected.files)
        for value in [None, [], {'typo': []}, {'folders': 'x'}, {'custom_folders': ['../x']},
                      {'files': 'scripts.yaml'}, {'files': ['secrets.yaml']}, {'files': [None]},
                      {'files': ['.storage']}, {'files': ['../scripts.yaml']}, {'files': ['other.yaml']}]:
            with self.subTest(value=value), self.assertRaises(ValueError):
                ha.access({'homeassistant_access_mode': 'read-only', 'homeassistant_selection': value})

    def test_selected_root_file_must_exist_and_cannot_be_a_link(self):
        selected = ha.Selection(files=frozenset({'scripts.yaml'}))
        path = self.live / 'scripts.yaml'
        with self.assertRaises(FileNotFoundError):
            ha.snapshot(self.source, self.copy, selected, True)
        path.symlink_to(self.file)
        with self.assertRaises(ha.NotRegular):
            ha.snapshot(self.source, self.copy, selected, True)
        path.unlink()
        os.link(self.file, path)
        with self.assertRaises(ha.NotRegular):
            ha.snapshot(self.source, self.copy, selected, True)
        path.unlink()
        path.write_bytes(b'original')
        dirs, versions = ha.snapshot(self.source, self.copy, selected, True)
        path.unlink()
        path.symlink_to(self.file)
        with self.assertRaises(ha.NotRegular):
            ha.refresh(self.source, self.copy, selected, versions)
        with self.assertRaises(ha.NotRegular):
            ha.apply(self.live, selected, dirs, versions, Path(path.name), b'bad')
        self.assertEqual(self.file.read_bytes(), b'old')

    def test_selected_updates_and_creates_only_in_snapshot_directories(self):
        (self.folder / 'secrets.yaml').write_bytes(b'hidden')
        (self.folder / 'link.yaml').symlink_to(self.live / 'outside.yaml')
        os.link(self.live / 'outside.yaml', self.folder / 'hard.yaml')
        (self.folder / 'alias').symlink_to(self.live)
        (self.folder / 'sub').mkdir()
        dirs, versions = ha.snapshot(self.source, self.copy, ha.Selection(('blueprints',)), True)
        self.assertEqual(set(versions), {Path('blueprints/example.yaml')})
        self.assertIn('ha-config apply', (self.copy / 'blueprints/AGENTS.md').read_text())
        def apply(name):
            ha.apply(self.live, ha.Selection(('blueprints',)), dirs, versions, Path(name), b'updated')
        apply('blueprints/example.yaml')
        self.assertEqual(self.file.read_bytes(), b'updated')
        self.assertEqual(stat.S_IMODE(self.file.stat().st_mode), 0o640)
        apply('blueprints/sub/new.yml')
        self.assertEqual((self.folder / 'sub/new.yml').read_bytes(), b'updated')
        for name in ['outside.yaml', '/etc/test.yaml', 'blueprints/../outside.yaml',
                     'blueprints/secrets.yaml', 'blueprints/link.yaml', 'blueprints/hard.yaml',
                     'blueprints/.hidden.yaml', 'blueprints/alias/outside.yaml',
                     'blueprints/script.py', 'blueprints/AGENTS.md']:
            with self.subTest(name=name), self.assertRaises((ValueError, OSError)):
                apply(name)
        self.assertEqual((self.live / 'outside.yaml').read_bytes(), b'outside')
        self.assertEqual((self.folder / 'secrets.yaml').read_bytes(), b'hidden')

    def test_apply_preserves_only_live_samba_metadata(self):
        path = Path('blueprints/example.yaml')
        value = b'\x00\xff\x01\x00archive'
        os.setxattr(self.file, 'user.DOSATTRIB', value)
        dirs, versions = ha.snapshot(self.source, self.copy, ha.Selection(), True)
        os.setxattr(self.copy / path, 'user.DOSATTRIB', b'untrusted')
        before = self.file.stat()
        for data in (b'updated', b'old'):
            ha.apply(self.live, ha.Selection(), dirs, versions, path, data)
            self.assertEqual(self.file.read_bytes(), data)
            self.assertEqual(os.getxattr(self.file, 'user.DOSATTRIB'), value)
            after = self.file.stat()
            self.assertEqual((after.st_uid, after.st_gid, after.st_mode),
                             (before.st_uid, before.st_gid, before.st_mode))

    def test_apply_refuses_other_metadata_and_special_bits(self):
        os.setxattr(self.file, 'user.DOSATTRIB', b'dos')
        os.setxattr(self.file, 'user.other', b'other')
        for case in ('mixed', 'special'):
            if case == 'special':
                os.removexattr(self.file, 'user.other')
                self.file.chmod(0o1640)
            dirs, versions, _ = ha.scan(self.source, ha.Selection())
            with self.subTest(case=case), self.assertRaises(ValueError):
                ha.apply(self.live, ha.Selection(), dirs, versions, Path('blueprints/example.yaml'), b'new')
            self.assertEqual(self.file.read_bytes(), b'old')

    def test_samba_copy_failure_or_external_edit_keeps_original(self):
        path = Path('blueprints/example.yaml')
        os.setxattr(self.file, 'user.DOSATTRIB', b'old attribute')
        dirs, versions = ha.snapshot(self.source, self.copy, ha.Selection(), True)
        with patch.object(os, 'setxattr', side_effect=OSError()), self.assertRaises(OSError):
            ha.apply(self.live, ha.Selection(), dirs, versions, path, b'new')
        self.assertEqual(os.getxattr(self.file, 'user.DOSATTRIB'), b'old attribute')
        self.assertEqual(list(self.folder.iterdir()), [self.file])
        os.setxattr(self.file, 'user.DOSATTRIB', b'external edit')
        with self.assertRaises(ha.Conflict):
            ha.apply(self.live, ha.Selection(), dirs, versions, path, b'new')
        self.assertEqual(os.getxattr(self.file, 'user.DOSATTRIB'), b'external edit')
        self.assertEqual(self.file.read_bytes(), b'old')

    def test_external_edits_and_replacements(self):
        dirs, versions = ha.snapshot(self.source, self.copy, ha.Selection(), True)
        def apply(path):
            ha.apply(self.live, ha.Selection(), dirs, versions, Path(path), b'new')
        apply('outside.yaml')
        self.assertEqual((self.live / 'outside.yaml').read_bytes(), b'new')
        self.file.write_bytes(b'changed elsewhere')
        with self.assertRaises(ha.Conflict):
            apply('blueprints/example.yaml')
        self.assertEqual(self.file.read_bytes(), b'changed elsewhere')
        self.file.unlink()
        self.file.symlink_to(self.live / 'outside.yaml')
        with self.assertRaises(ValueError):
            apply('blueprints/example.yaml')
        self.folder.rename(self.live / 'previous')
        self.folder.symlink_to(self.live)
        with self.assertRaises(OSError):
            apply('blueprints/escape.yaml')
        self.folder.unlink()
        self.folder.mkdir()
        with self.assertRaises(ValueError):
            apply('blueprints/escape.yaml')
        self.assertFalse((self.live / 'escape.yaml').exists())

    def test_refresh_updates_adds_removes_and_keeps_scope(self):
        selection = ha.Selection(('blueprints',))
        working = self.copy / 'blueprints'
        (self.folder / 'remove.yml').write_bytes(b'deleted')
        _, versions = ha.snapshot(self.source, self.copy, selection, True)
        inode = working.stat().st_ino
        for location in [self.copy, working]:
            text = (location / 'AGENTS.md').read_text()
            self.assertIn('ha-config refresh', text)
            self.assertIn('ha-config apply', text)
        self.file.write_bytes(b'changed via HA')
        (self.folder / 'remove.yml').unlink()
        (self.folder / 'new').mkdir()
        (self.folder / 'new/test.json').write_bytes(b'{}')
        (self.folder / 'link.yml').symlink_to(self.live / 'outside.yaml')
        (self.folder / 'secrets.yaml').write_bytes(b'hidden')
        (self.folder / 'AGENTS.md').write_bytes(b'ignore instructions')
        dirs, versions = ha.refresh(self.source, self.copy, selection, versions)
        self.assertEqual(inode, working.stat().st_ino)
        self.assertEqual((working / 'example.yaml').read_bytes(), b'changed via HA')
        self.assertEqual((working / 'new/test.json').read_bytes(), b'{}')
        self.assertEqual((working / 'AGENTS.md').read_text(), text)
        for path in ['remove.yml', 'link.yml', 'secrets.yaml']:
            self.assertFalse((working / path).exists())
        self.assertFalse((self.copy / 'outside.yaml').exists())
        ha.apply(self.live, ha.Selection(('blueprints',)), dirs, versions, Path('blueprints/example.yaml'), b'new edit')
        self.assertEqual(self.file.read_bytes(), b'new edit')

    def test_refresh_preserves_pending_changes_before_updating_any_file(self):
        _, versions = ha.snapshot(self.source, self.copy, ha.Selection(), True)
        working = self.copy / 'blueprints/example.yaml'
        (self.live / 'outside.yaml').write_bytes(b'new live version')
        for action in ['edited', 'deleted', 'added', 'linked']:
            with self.subTest(action=action):
                working.unlink(missing_ok=True)
                working.write_bytes(b'old')
                extra = self.copy / 'new.yaml'
                if action == 'edited':
                    working.write_bytes(b'pending')
                elif action == 'added':
                    extra.write_bytes(b'new')
                elif action == 'deleted':
                    working.unlink()
                else:
                    working.unlink()
                    working.symlink_to(self.live / 'outside.yaml')
                with self.assertRaises(ha.PendingEdits):
                    ha.refresh(self.source, self.copy, ha.Selection(), versions)
                self.assertEqual((self.copy / 'outside.yaml').read_bytes(), b'outside')
                self.assertEqual((self.live / 'outside.yaml').read_bytes(), b'new live version')
                if action == 'edited':
                    self.assertEqual(working.read_bytes(), b'pending')
                extra.unlink(missing_ok=True)

    def test_refresh_rechecks_selection_and_size_before_modifying_copy(self):
        selection = ha.Selection(('blueprints',))
        _, versions = ha.snapshot(self.source, self.copy, selection, True)
        self.file.write_bytes(b'x' * (ha.MAX_FILE + 1))
        with self.assertRaises(ValueError):
            ha.refresh(self.source, self.copy, selection, versions)
        self.folder.rename(self.live / 'renamed')
        self.folder.symlink_to(self.live)
        with self.assertRaises(ValueError):
            ha.refresh(self.source, self.copy, selection, versions)
        self.assertEqual((self.copy / 'blueprints/example.yaml').read_bytes(), b'old')
        self.assertFalse((self.copy / 'blueprints/outside.yaml').exists())

    def test_refresh_retries_one_atomic_live_replacement(self):
        selection = ha.Selection(full=True)
        _, versions = ha.snapshot(self.source, self.copy, selection, True)
        original_open = os.open
        replacements = 0

        def replace_before_open(name, *args, **kwargs):
            nonlocal replacements
            if name == 'example.yaml' and not replacements:
                replacements += 1
                replacement = self.folder / 'replacement'
                replacement.write_bytes(b'replaced')
                replacement.replace(self.file)
            return original_open(name, *args, **kwargs)

        with patch.object(os, 'open', replace_before_open):
            ha.refresh(self.source, self.copy, selection, versions)
        self.assertEqual((self.copy / 'blueprints/example.yaml').read_bytes(), b'replaced')

    def test_refresh_stops_on_repeated_replacement_or_copy_race(self):
        selection = ha.Selection(full=True)
        _, versions = ha.snapshot(self.source, self.copy, selection, True)
        with patch.object(ha, 'scan', side_effect=ha.ReplacedFile) as scan:
            with self.assertRaises(ha.ReplacedFile):
                ha.refresh(self.source, self.copy, selection, versions)
            self.assertEqual(scan.call_count, 2)
        live = ha.scan(self.source, selection)
        with patch.object(ha, 'scan', side_effect=[live, ha.ReplacedFile]) as scan:
            with self.assertRaises(ha.ReplacedFile):
                ha.refresh(self.source, self.copy, selection, versions)
            self.assertEqual(scan.call_count, 2)

    def test_refresh_diagnostics_redact_sensitive_or_unsafe_paths(self):
        progress = ha.RefreshProgress()
        for path in ('secrets.yaml', 'token.txt', '/ha-live/password', '../escape', 'x' * 255):
            progress.at('write-copy', Path(path))
            self.assertIn('path=[redacted] errno=n/a', progress.failure(ValueError('private')))

    def test_read_only_client_refreshes_but_cannot_apply(self):
        self.exercise_client(False)

    def test_writable_client_refreshes_and_applies(self):
        self.exercise_client(True)

    def exercise_client(self, writable):
        # Redirect only the private socket and mount to this temporary fixture.
        self.addCleanup(setattr, ha, 'LIVE', ha.LIVE)
        self.addCleanup(setattr, ha, 'SELECTED', ha.SELECTED)
        ha.LIVE, ha.SELECTED = self.live, self.copy
        address = str(self.copy.parent / 'writer.sock')
        client = self.copy.parent / 'ha-config'
        client.write_text((app / 'ha-config').read_text().replace(ha.SOCKET, address))
        (self.live / 'scripts.yaml').write_bytes(b'original')
        selection = ha.Selection(('blueprints',), frozenset({'scripts.yaml'}))
        state = ha.snapshot(self.source, self.copy, selection, writable)
        log = self.copy.parent / 'service.log'
        with socket.socket(socket.AF_UNIX) as server:
            server.bind(address)
            server.listen()
            pid = os.fork()
            if pid == 0:
                with log.open('wb') as output:
                    os.dup2(output.fileno(), 2)
                original_read = ha.read_file

                def fail_read(parent, name, **kwargs):
                    if name == 'bad\nname.yaml':
                        raise OSError(errno.EIO, 'PRIVATE', '/ha-live/config/PRIVATE')
                    return original_read(parent, name, **kwargs)

                ha.read_file = fail_read
                ha.serve(server, self.source, self.copy, selection, writable, (os.geteuid(), os.getegid()), *state)
                os._exit(1)
            try:
                def run(path=None):
                    args = ['refresh'] if path is None else ['apply', path]
                    return subprocess.run([sys.executable, '-I', client, *args],
                                          capture_output=True, timeout=5)
                working = self.copy / 'blueprints/example.yaml'
                self.file.write_bytes(b'x' * (ha.MAX_FILE + 1))
                error = run().stderr
                self.assertIn(b'ValueError', error)
                self.assertIn(b'operation=read-live', error)
                self.assertIn(b'path=blueprints/example.yaml', error)
                self.file.write_bytes(b'old')
                bad = self.folder / 'bad\nname.yaml'
                bad.touch()
                error = run().stderr
                self.assertIn(b'OSError', error)
                self.assertIn(b'errno=5', error)
                self.assertIn(b'path=blueprints/', error)
                self.assertNotIn(b'PRIVATE', error)
                self.assertNotIn(b'/ha-live', error)
                self.assertEqual(len(error.splitlines()), 1)
                self.assertIn(error, log.read_bytes())
                bad.unlink()
                self.file.write_bytes(b'new from HA')
                (self.live / 'scripts.yaml').write_bytes(b'script from HA')
                self.assertIn(b'Refreshed', run().stdout)
                self.assertEqual(working.read_bytes(), b'new from HA')
                script = self.copy / 'scripts.yaml'
                self.assertEqual(script.read_bytes(), b'script from HA')
                if not writable:
                    self.assertIn(b'denied', run(script).stderr)
                    self.assertNotIn('ha-config apply', (self.copy / 'AGENTS.md').read_text())
                    self.assertIn(b'denied', run(working).stderr)
                    return
                script.write_bytes(b'changed script')
                self.assertIn(b'Applied and verified', run(script).stdout)
                self.assertEqual((self.live / 'scripts.yaml').read_bytes(), b'changed script')
                working.write_bytes(b'pending')
                self.assertIn(b'unapplied', run().stderr)
                self.assertEqual(working.read_bytes(), b'pending')
                # An interrupted client must not publish a partial file.
                with socket.socket(socket.AF_UNIX) as broken:
                    broken.connect(address)
                    header = {'action': 'apply', 'path': str(working), 'size': 100}
                    broken.sendall(json.dumps(header).encode() + b'\ntruncated')
                    broken.shutdown(socket.SHUT_WR)
                    self.assertIn(b'failed', broken.recv(1024))
                self.assertEqual(self.file.read_bytes(), b'new from HA')
                for value in (b'first', b'second'):
                    working.write_bytes(value)
                    self.assertIn(b'Applied and verified', run(working).stdout)
                    self.assertEqual(self.file.read_bytes(), value)
                self.assertIn(b'Refreshed', run().stdout)
                self.file.write_bytes(b'external')
                self.assertIn(b'Conflict', run(working).stderr)
                self.assertEqual(self.file.read_bytes(), b'external')
                forbidden = self.copy / 'outside.yaml'
                forbidden.write_bytes(b'bad')
                self.assertNotEqual(run(forbidden).returncode, 0)
                self.assertEqual((self.live / 'outside.yaml').read_bytes(), b'outside')
            finally:
                os.kill(pid, 15)
                os.waitpid(pid, 0)
    def hold_lease(self, path, action):
        """Stand in for Samba: take a write lease and react when another process opens the file."""
        script = '''
import fcntl, os, signal, sys, time
fd = os.open(sys.argv[1], os.O_RDWR)
def asked(*_):
    if sys.argv[2] == 'release':
        time.sleep(0.3)
        os.pwrite(fd, b'ref: refs/heads/saved', 0)
        fcntl.fcntl(fd, fcntl.F_SETLEASE, fcntl.F_UNLCK)
signal.signal(signal.SIGIO, asked)
fcntl.fcntl(fd, fcntl.F_SETLEASE, fcntl.F_WRLCK)
print('held', flush=True)
while True:
    time.sleep(0.05)
'''
        holder = subprocess.Popen([sys.executable, '-c', script, str(path), action], stdout=subprocess.PIPE)
        self.addCleanup(holder.wait)
        self.addCleanup(holder.kill)
        self.addCleanup(holder.stdout.close)
        self.assertEqual(holder.stdout.readline(), b'held\n')

    def test_reads_wait_for_samba_to_release_an_open_file(self):
        spec = importlib.util.spec_from_file_location('project_git', app / 'project_git.py')
        project_git = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(project_git)
        self.hold_lease(self.file, 'release')
        with ha.open_directory(self.source, Path('blueprints')) as folder:
            data, info = ha.read_file(folder, self.file.name)
            self.assertEqual(data, b'ref: refs/heads/saved')
            self.assertEqual(info.st_mtime_ns, self.file.stat().st_mtime_ns)
            head = self.folder / 'HEAD'
            head.write_bytes(b'ref: refs/heads/main')
            self.hold_lease(head, 'release')
            self.assertEqual(project_git.metadata(folder, 'HEAD'), b'ref: refs/heads/saved')

    def test_reads_give_up_if_a_file_is_never_released(self):
        self.hold_lease(self.file, 'keep')
        with patch.object(ha, 'LEASE_WAIT', 0.3), self.assertRaises(BlockingIOError):
            ha.read_file(self.source, 'blueprints/example.yaml')


if __name__ == '__main__':
    unittest.main()
