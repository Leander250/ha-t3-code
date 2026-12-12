// Only supervise the launcher. T3 owns its child server and update handoffs.
export function supervise(launch, delays = [5000, 15000, 60000], stableMs = 300000) {
  let child, retry, stable, attempts = 0, retryAt = null;
  function start() {
    if (child || retry) return;
    const current = launch();
    child = current;
    stable = setTimeout(() => { attempts = 0; }, stableMs);
    current.on('error', () => console.error('Cannot execute T3 launcher.'));
    current.once('close', () => {
      if (current !== child) return;
      clearTimeout(stable);
      child = null;
      if (attempts >= delays.length) {
        console.error('T3 launcher retry limit reached. Check storage and restart the app.');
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
    current.kill('SIGTERM');
    await closed;
  }

  return { start, stop, status: () => ({ running: Boolean(child), attempts, retryAt }) };
}
