import { readFile, statfs } from 'node:fs/promises';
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
const available = cached(async () => {
  const { bavail, bsize } = await statfs('/data/home');
  return bavail * bsize;
}, 10000);
const workspace = cached(async () => {
  const { stdout } = await promisify(execFile)('/usr/bin/du',
    ['-sx', '--block-size=1', '/data/home/projects'], { timeout: 30000, maxBuffer: 4096 });
  return Number(stdout.split(/\s/)[0]);
}, 300000);

export function resources() {
  return { cpu: cpu(), memory: memory(), available: available(), workspace: workspace() };
}
