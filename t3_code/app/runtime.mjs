import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const version = value => typeof value === 'string' && /^\d+\.\d+\.\d+[\w.+-]*$/.test(value);

function complete(dir, expected) {
  try {
    const binary = fs.statSync(dir + '/t3');
    fs.accessSync(dir + '/t3', fs.constants.X_OK);
    return binary.isFile() && binary.size > 0 &&
      fs.readFileSync(dir + '/.install-complete', 'utf8').trim() === expected;
  } catch { return false; }
}

function quarantine(file) {
  fs.renameSync(file, file + '.damaged-' + randomUUID());
  console.warn('Saved damaged T3 runtime data. Restoring bundled T3.');
}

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
  const temp = fs.mkdtempSync(path.dirname(dest) + '/.seed-');
  try {
    fs.cpSync(source, temp, { recursive: true });
    if (fs.lstatSync(dest, { throwIfNoEntry: false })) quarantine(dest);
    fs.renameSync(temp, dest);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

// Use T3's own managed installation layout so its remote updater owns later changes.
export function prepare(home, seed = '/opt/seed', record = () => {}) {
  const root = home + '/.t3';
  const runtime = root + '/runtime';
  const versions = runtime + '/versions';
  const bin = home + '/.local/bin';
  for (const dir of [versions, bin, home + '/projects']) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const statePath = runtime + '/service-state.json';
  const t3 = fs.readFileSync(seed + '/t3/.install-complete', 'utf8').trim();
  if (!version(t3) || !complete(seed + '/t3', t3)) throw Error('Invalid image runtime');
  let state;
  const hadState = fs.existsSync(statePath);
  if (hadState) {
    try { state = read(statePath); }
    catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    if (!version(state?.activeVersion) || !Number.isInteger(state.protocol)) {
      quarantine(statePath);
      state = null;
    }
  }
  const active = state?.activeVersion;
  const usable = active && complete(versions + '/' + active, active);
  const upgrade = state?.update?.status !== 'pending' && newer(t3, active);
  if (!usable || upgrade) {
    if (!complete(versions + '/' + t3, t3)) install(seed + '/t3', versions + '/' + t3);
    if (state && active !== t3) {
      if (usable) replace(statePath, { protocol: state.protocol, activeVersion: t3 });
      else quarantine(statePath);
    }
  }
  const link = bin + '/t3';
  function sync() {
    const current = read(statePath).activeVersion ?? t3;
    if (!version(current)) throw Error('Invalid T3 runtime version');
    const target = versions + '/' + current + '/t3';
    if (fs.existsSync(link) && fs.realpathSync(link) === path.resolve(target)) return;
    fs.rmSync(link + '.new', { force: true });
    fs.symlinkSync(target, link + '.new');
    fs.renameSync(link + '.new', link);
  }
  sync();
  if (hadState && !usable) record('Runtime repaired');
  return sync;
}
