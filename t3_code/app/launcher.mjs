export function killGroup(child, signal) {
  if (!child.pid) return;
  try { process.kill(-child.pid, signal); }
  catch (error) {
    if (error.code !== 'ESRCH') console.warn('Could not stop the old T3 process group.');
  }
}

// Only supervise the launcher. T3 owns its child server and update handoffs.
export function supervise(launch, { delays = [5000, 15000, 60000], stableMs = 300000, record = () => {} } = {}) {
  let child, retry, stable, attempts = 0, retryAt = null;
  function start() {
    if (child || retry) return;
    let current;
    try { current = launch(); }
    catch {
      record('Launcher preparation failed');
      console.error('Cannot prepare T3. Check storage and restart T3 from the dashboard.');
      return;
    }
    child = current;
    stable = setTimeout(() => { attempts = 0; }, stableMs);
    current.on('error', () => console.error('Cannot execute T3 launcher.'));
    current.once('close', () => {
      if (current !== child) return;
      record('Launcher exited unexpectedly');
      clearTimeout(stable);
      child = null;
      if (attempts >= delays.length) {
        console.error('T3 launcher retry limit reached. Check storage and restart T3 from the dashboard.');
        return;
      }
      const delay = delays[attempts++];
      retryAt = Date.now() + delay;
      console.warn('T3 launcher exited. Retrying in %d seconds.', delay / 1000);
      retry = setTimeout(() => {
        retry = retryAt = null;
        start();
      }, delay);
    });
  }

  async function stop() {
    clearTimeout(stable);
    clearTimeout(retry);
    retry = retryAt = null;
    attempts = 0;
    const current = child;
    child = null;
    if (!current) return;
    // A failed spawn still emits close after error.
    const closed = new Promise(resolve => current.once('close', resolve));
    // The launcher may be waiting for a frozen server in its detached group.
    const force = setTimeout(() => killGroup(current, 'SIGKILL'), 8000);
    current.kill('SIGTERM');
    await closed;
    clearTimeout(force);
    killGroup(current, 'SIGKILL');
  }

  return { start, stop, status: () => ({ running: Boolean(child), attempts, retryAt }) };
}
