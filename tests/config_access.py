"""Use only disposable directories, without a Docker daemon or Home Assistant."""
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
        self.file = self.folder / 'example.yaml'
        self.file.write_bytes(b'old')
        self.file.chmod(0o640)
        (self.live / 'outside.yaml').write_bytes(b'outside')

    def test_upgrades_are_never_writable(self):
        legacy = {'homeassistant_config_access': True}
        self.assertEqual(ha.access({}), ('off', []))
        self.assertEqual(ha.access({'homeassistant_config_access': 'true'}), ('off', []))
        self.assertEqual(ha.access(legacy), ('read-only', []))
        legacy.update(homeassistant_directories=['blueprints'], homeassistant_access_mode='automatic')
        self.assertEqual(ha.access(legacy), ('selected', ['blueprints']))
        legacy.update(homeassistant_access_mode='disabled')
        self.assertEqual(ha.access(legacy), ('off', []))

    def test_folder_picker_combines_with_existing_names_without_widening_access(self):
        options = {'homeassistant_common_folders': ['blueprints', 'themes']}
        self.assertEqual(ha.access(options), ('selected', ['blueprints', 'themes']))
        options.update(homeassistant_access_mode='write-selected',
                       homeassistant_directories=['themes', 'my_packages'])
        self.assertEqual(ha.access(options), ('write-selected', ['blueprints', 'themes', 'my_packages']))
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
                ha.snapshot(self.live, self.copy, [folder], True)

    def test_selected_updates_and_creates_only_in_snapshot_directories(self):
        (self.folder / 'secrets.yaml').write_bytes(b'hidden')
        (self.folder / 'link.yaml').symlink_to(self.live / 'outside.yaml')
        os.link(self.live / 'outside.yaml', self.folder / 'hard.yaml')
        (self.folder / 'alias').symlink_to(self.live)
        (self.folder / 'sub').mkdir()
        dirs, versions = ha.snapshot(self.live, self.copy, ['blueprints'], True)
        self.assertEqual(set(versions), {Path('blueprints/example.yaml')})
        self.assertIn('ha-config apply', (self.copy / 'blueprints/AGENTS.md').read_text())
        def apply(name):
            ha.apply(self.live, True, dirs, versions, Path(name), b'updated')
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

    def test_external_edits_and_replacements(self):
        dirs, versions = ha.snapshot(self.live, self.copy, [], True)
        def apply(path):
            ha.apply(self.live, False, dirs, versions, Path(path), b'new')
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

    def test_real_client_and_socket(self):
        # Redirect only the private socket and mount to this temporary fixture.
        self.addCleanup(setattr, ha, 'LIVE', ha.LIVE)
        self.addCleanup(setattr, ha, 'SELECTED', ha.SELECTED)
        ha.LIVE, ha.SELECTED = self.live, self.copy
        address = str(self.copy.parent / 'writer.sock')
        client = self.copy.parent / 'ha-config'
        client.write_text((app / 'ha-config').read_text().replace(ha.SOCKET, address))
        state = ha.snapshot(self.live, self.copy, ['blueprints'], True)
        with socket.socket(socket.AF_UNIX) as server:
            server.bind(address)
            server.listen()
            pid = os.fork()
            if pid == 0:
                ha.serve(server, self.copy, *state)
                os._exit(1)
            try:
                def run(path):
                    return subprocess.run([sys.executable, '-I', client, 'apply', path],
                                          capture_output=True, timeout=5)
                working = self.copy / 'blueprints/example.yaml'
                # An interrupted client must not publish a partial file.
                with socket.socket(socket.AF_UNIX) as broken:
                    broken.connect(address)
                    header = {'path': str(working), 'size': 100}
                    broken.sendall(json.dumps(header).encode() + b'\ntruncated')
                    broken.shutdown(socket.SHUT_WR)
                    self.assertIn(b'failed', broken.recv(1024))
                self.assertEqual(self.file.read_bytes(), b'old')
                for value in (b'first', b'second'):
                    working.write_bytes(value)
                    self.assertIn(b'Applied and verified', run(working).stdout)
                    self.assertEqual(self.file.read_bytes(), value)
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


if __name__ == '__main__':
    unittest.main()
