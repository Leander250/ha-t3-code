import { readFileSync } from 'node:fs';

// Start from the CPUs the host actually assigned, which need not begin at 0.
export function affinity(list, count) {
  if (!Number.isInteger(count) || count < 1 || count > 256) return null;
  const cpus = [];
  for (const range of list.trim().split(',')) {
    const [first, last = first] = range.split('-').map(Number);
    for (let i = first; i <= last && cpus.length < count; i++) cpus.push(i);
  }
  return cpus.join(',');
}

export function launchCommand(cli, count) {
  const args = [cli, '__service-launcher'];
  if (!count) return args;
  const list = readFileSync('/proc/self/status', 'utf8').match(/^Cpus_allowed_list:\s*(.+)$/m)[1];
  const cpus = affinity(list, count);
  if (!cpus) throw Error('Invalid CPU selection');
  return ['/usr/bin/taskset', '-c', cpus, ...args];
}

// Stop after three consecutive high samples. Avoid counting reclaimable file
// cache or treating an unavailable reading as excessive usage.
export function memoryGuard(mib) {
  let high = 0;
  return bytes => {
    high = mib >= 512 && Number.isFinite(bytes) && bytes >= mib * 1024 ** 2 ? high + 1 : 0;
    return high === 3;
  };
}
