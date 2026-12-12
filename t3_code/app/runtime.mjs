import fs from 'node:fs';
import path from 'node:path';

function read(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

function replace(file, content) {
  fs.writeFileSync(file + '.new', JSON.stringify(content));
  fs.renameSync(file + '.new', file);
}

export function newer(bundle, installed) {
  if (!installed) return true;
  if (!/^\d+\.\d+\.\d+$/.test(installed)) return false;
  return bundle.localeCompare(installed, 'en', { numeric: true }) > 0;
}

function install(source, dest) {
  if (fs.existsSync(dest)) return;
  const temp = fs.mkdtempSync(path.dirname(dest) + '/.seed-');
  fs.cpSync(source, temp, { recursive: true });
  fs.renameSync(temp, dest);
}

// Use T3's own managed installation layout so its remote updater owns later changes.
export function prepare(home, seed = '/opt/seed') {
  const root = home + '/.t3';
  const runtime = root + '/runtime';
  const versions = runtime + '/versions';
  const bin = home + '/.local/bin';
  for (const dir of [versions, bin, home + '/projects']) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const statePath = runtime + '/service-state.json';
  const state = read(statePath);
  const t3 = fs.readFileSync(seed + '/t3/.install-complete', 'utf8').trim();
  if (state.update?.status !== 'pending' && newer(t3, state.activeVersion)) {
    install(seed + '/t3', versions + '/' + t3);
    if (state.activeVersion) replace(statePath, { protocol: state.protocol, activeVersion: t3 });
  }
  const link = bin + '/t3';
  function sync() {
    const target = versions + '/' + (read(statePath).activeVersion || t3) + '/t3';
    if (fs.existsSync(link) && fs.realpathSync(link) === target) return;
    fs.rmSync(link + '.new', { force: true });
    fs.symlinkSync(target, link + '.new');
    fs.renameSync(link + '.new', link);
  }
  sync();
  return sync;
}
