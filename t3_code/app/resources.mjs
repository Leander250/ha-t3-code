import { lstat, readFile, statfs } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

// Start work on demand, serve the last sample, never stall an ingress request.
export function cached(probe, ttl, initial = null) {
  let next = 0, pending = false, value = initial;
  return () => {
    if (!pending && performance.now() >= next) {
      pending = true;
      Promise.resolve().then(probe).then(result => { value = result; })
        .catch(() => { value = null; })
        .finally(() => { next = performance.now() + ttl; pending = false; });
    }
    return value;
  };
}

export function usage(previous, sample) {
  if (!previous || sample.time <= previous.time || sample.cpu < previous.cpu) return null;
  // cgroup v2 reports microseconds. One fully busy logical CPU is 100%.
  return Math.round((sample.cpu - previous.cpu) / (sample.time - previous.time) / 10);
}

const cgroup = name => readFile('/sys/fs/cgroup/' + name, 'utf8');
let previous;
const cpu = cached(async () => {
  const stat = await cgroup('cpu.stat');
  const sample = { time: performance.now(), cpu: Number(stat.match(/^usage_usec (\d+)/m)[1]) };
  const percent = previous && sample.time - previous.time < 30000 ? usage(previous, sample) : null;
  previous = sample;
  return percent;
}, 2000);
const memory = cached(async () => Number(await cgroup('memory.current')), 2000);
export async function anonymousMemory() {
  const match = (await cgroup('memory.stat')).match(/^anon (\d+)$/m);
  return match ? Number(match[1]) : null;
}
const anonymous = cached(anonymousMemory, 2000);
const available = cached(async () => {
  const { bavail, bsize } = await statfs('/data/home');
  return bavail * bsize;
}, 10000);
// One pass lets du deduplicate hard links across the selected paths. Missing
// provider directories are normal. Never follow shortcuts into other projects.
const groups = {
  workspace: ['projects'],
  runtimes: ['.t3/runtime'],
  providers: ['.t3/tools', '.codex/packages', '.local/share/claude', '.local/bin/agy'],
  caches: ['.cache', '.t3/caches', '.npm/_cacache']
};

export async function storage(home) {
  const paths = Object.values(groups).flat();
  const present = [];
  for (const dir of paths) {
    try {
      if (!(await lstat(home + '/' + dir)).isSymbolicLink()) present.push(dir);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const sizes = new Map();
  if (present.length) {
    const { stdout } = await promisify(execFile)('/usr/bin/du',
      ['-sx', '--block-size=1', '--', ...present], { cwd: home, timeout: 30000, maxBuffer: 4096 });
    for (const line of stdout.trim().split('\n')) {
      const [bytes, dir] = line.split('\t');
      sizes.set(dir, Number(bytes));
    }
  }
  return Object.fromEntries(Object.entries(groups).map(([name, dirs]) =>
    [name, dirs.reduce((total, dir) => total + (sizes.get(dir) ?? 0), 0)]));
}

const disk = cached(() => storage('/data/home'), 300000);
// Monitoring must never start a directory walk.
export function metrics() {
  return { cpu: cpu(), memory: memory(), anonymous: anonymous(), available: available() };
}

export function resources() {
  const sample = disk();
  return { ...metrics(),
    workspace: sample?.workspace ?? null, runtimes: sample?.runtimes ?? null,
    providers: sample?.providers ?? null, caches: sample?.caches ?? null };
}
