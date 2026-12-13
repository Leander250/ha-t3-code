const el = id => document.getElementById(id);
const messages = {
  starting: 'Checking the environment…',
  offline: 'Link this workspace to your T3 account to use it from your desktop.',
  revoked: 'Access was revoked. Link your account again to reconnect.',
  provisioning: 'Registering this environment with T3 Connect…',
  connecting: 'Account linked. Waiting for the T3 Connect tunnel…',
  connected: 'Your environment is reachable through T3 Connect.',
  unknown: 'Cannot read T3 status. Check the app logs and your network.'
};

const labels = { 'signed-in': 'Signed in', 'signed-out': 'Signed out', checking: 'Checking…' };
let sending = false, deadline, timer, activeFlow, generation = 0;
let lastActivity = Date.now();

function countdown() {
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  el('countdown').textContent = deadline
    ? 'Sign-in time remaining ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '';
  if (deadline && !seconds) {
    el('approval').hidden = true;
    el('signin').removeAttribute('href');
    el('code').textContent = '';
  }
}
setInterval(countdown, 1000);

function bytes(n) {
  if (!Number.isFinite(n)) return '—';
  const unit = Math.min(4, Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)));
  return Number((n / 1024 ** unit).toFixed(1)) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit];
}

function dashboard({ resources, accounts, ssh, checkedAt, history }) {
  el('cpu').textContent = Number.isFinite(resources.cpu) ? resources.cpu + '%' : '—';
  for (const id of ['memory', 'available', 'workspace', 'runtimes', 'providers', 'caches']) el(id).textContent = bytes(resources[id]);
  const { uptime, lastSuccess, lastDisconnect, disconnects, restarts } = history;
  el('uptime').textContent = Math.floor(uptime / 3600) + ' h ' + Math.floor(uptime / 60) % 60 + ' min';
  el('success').textContent = lastSuccess ? new Date(lastSuccess).toLocaleString() : '—';
  el('disconnect').textContent = lastDisconnect ? new Date(lastDisconnect).toLocaleString() : '—';
  el('disconnects').textContent = disconnects;
  el('restarts').textContent = restarts;
  el('github').textContent = labels[accounts.github] ?? 'Unverified';
  el('github').dataset.ok = accounts.github === 'signed-in';
  el('checked').textContent = checkedAt ? 'Last checked ' + new Date(checkedAt).toLocaleTimeString() : '';
  const active = ssh.state === 'running';
  el('ssh-state').textContent = { running: 'Running', disabled: 'Off', stopped: 'Stopped', failed: 'Failed' }[ssh.state];
  el('ssh-state').dataset.ok = active;
  el('ssh-info').textContent = active
    ? 'User coder · Port 2222 in the app · ' + ssh.keys + ' authorized ' + (ssh.keys === 1 ? 'key' : 'keys')
    : ssh.state === 'disabled' ? 'Add an SSH public key in the app configuration and restart to enable SSH.'
      : 'Check SSH public keys and the app log, then restart the app.';
  el('ssh-details').hidden = !active;
  el('fingerprint').textContent = ssh.fingerprint ?? '';
}

function configuration() {
  const host = el('host').value.trim(), port = el('port').valueAsNumber;
  const valid = /^[a-z0-9:][a-z0-9.:-]*$/i.test(host) && Number.isInteger(port) && port > 0 && port <= 65535;
  el('config').textContent = valid
    ? ['Host ha-t3', '    HostName ' + host, '    User coder', '    Port ' + port, '    ForwardAgent no'].join('\n')
    : 'Enter a host name or IP and a port from 1 to 65535.';
  document.querySelector('[data-copy=config]').disabled = !valid;
}
el('host').oninput = el('port').oninput = configuration;
configuration();

let toast;
for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    const source = el(button.dataset.copy);
    let copied = false;
    try {
      await navigator.clipboard.writeText(source.textContent);
      copied = true;
    } catch {
      // LAN HTTP and some embedded browsers lack async clipboard access.
      const selection = window.getSelection();
      selection.selectAllChildren(source);
      try { copied = document.execCommand('copy'); } catch { /* Leave selected for manual copy. */ }
      if (copied) selection.removeAllRanges();
    }
    el('feedback').textContent = copied ? 'Copied' : 'Text selected. Use your device’s Copy action.';
    clearTimeout(toast);
    toast = setTimeout(() => { el('feedback').textContent = ''; }, 3000);
  };
}

async function render(request) {
  const response = await fetch('status', { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw Error();
  const data = await response.json();
  if (generation !== request) return;
  const { status, detail, challenge, busy, error, running, retryAt, versions, health, haConfig } = data;
  dashboard(data);
  activeFlow = busy || retryAt || ['starting', 'connecting', 'provisioning'].includes(status);
  deadline = data.remainingMs == null ? null : Date.now() + data.remainingMs;
  el('cancel').hidden = busy !== 'link' || !deadline;
  el('refresh').hidden = Boolean(busy);
  const local = { healthy: 'Responding', checking: 'Checking…', unresponsive: 'Unresponsive', stopped: 'Stopped' };
  el('health').textContent = local[health];
  el('health').dataset.ok = health === 'healthy';
  el('recovery').textContent = health === 'unresponsive'
    ? 'Local checks failed three times. If work has stalled, restart T3.' : '';
  el('restart').hidden = sending || Boolean(busy);
  el('disk-warning').textContent = Number.isFinite(data.resources.available) && data.resources.available < 2 * 1024 ** 3
    ? 'Less than 2 GiB free on shared storage. Free space before builds or installs.' : '';
  const linked = ['connected', 'connecting', 'provisioning'].includes(status);
  el('badge').textContent = busy === 'restart' ? 'Restarting' : health === 'unresponsive' ? 'Unresponsive' :
    !running ? (retryAt ? 'Retrying' : 'Stopped') : busy ? 'Working…' :
    status === 'offline' ? 'Unlinked' : status[0].toUpperCase() + status.slice(1);
  el('badge').dataset.ok = health === 'healthy' && status === 'connected';
  el('message').textContent = busy === 'restart' ? 'Restarting T3…' :
    health === 'unresponsive' ? 'T3 Connect status may be stale.' : busy === 'link' ? 'Approve this environment with your T3 account.' :
    busy === 'unlink' ? 'Disconnecting…' : !running ?
      (retryAt ? 'Launcher stopped. Retrying in ' + Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)) + ' s.'
        : 'Launcher stopped. Check storage and the app log, then restart T3.')
      : detail || messages[status];
  el('link').hidden = sending || busy || !running || !['offline', 'revoked'].includes(status);
  el('unlink').hidden = sending || busy || !linked;
  el('approval').hidden = !challenge;
  el('code').textContent = challenge?.code ?? '';
  if (challenge) el('signin').href = challenge.url;
  else el('signin').removeAttribute('href');
  countdown();
  el('error').textContent = error || '';
  el('ha-config').textContent = haConfig === 'read-only'
    ? 'Read-only access is on. T3, agents and SSH/SFTP users can read /ha/config, including any readable secrets.'
    : haConfig === 'unavailable'
      ? 'Access is blocked. Check that Home Assistant mounted /ha/config read-only and the coder account can read it.'
      : 'Access is off. To allow read-only access, enable “Read Home Assistant configuration files” in the app configuration and restart the app.';
  el('versions').textContent = 'App ' + versions.app + ' · Active T3 ' + versions.t3 + ' · Bundled ' + versions.bundled;
  // Allowlist public fields. Never serialize the status payload or sign-in challenge.
  el('diagnostics').textContent = [
    el('versions').textContent, 'Architecture: ' + data.architecture,
    'Launcher: ' + (running ? 'running' : retryAt ? 'retrying' : 'stopped') + ' · retries: ' + data.attempts,
    'Local server: ' + health, 'T3 Connect: ' + status,
    'CPU: ' + el('cpu').textContent, 'Memory: ' + el('memory').textContent,
    'Free disk: ' + el('available').textContent, 'Projects: ' + el('workspace').textContent
  ].join('\n');
}

function failed() {
  el('badge').textContent = 'Unavailable';
  el('badge').dataset.ok = false;
  el('message').textContent = 'Cannot refresh the dashboard. Displayed values may be stale.';
  deadline = null;
  countdown();
  el('code').textContent = '';
  el('signin').removeAttribute('href');
  el('cancel').hidden = true;
  el('refresh').hidden = false;
  el('restart').hidden = el('approval').hidden = el('link').hidden = el('unlink').hidden = true;
  el('error').textContent = 'Setup unavailable. Reopen this page from Home Assistant.';
}
for (const name of ['link', 'unlink', 'restart', 'cancel', 'refresh']) {
  el(name).onclick = async () => {
    if (sending || (name === 'unlink' && !confirm('Disconnect all T3 Connect clients and sign out? Project files and provider logins will stay here.'))) return;
    if (name === 'restart' && !confirm('Restart T3? This can interrupt jobs and disconnect clients. SSH stays running.')) return;
    sending = true;
    generation++;
    clearTimeout(timer);
    el(name).disabled = true;
    let ok = false;
    try {
      const response = await fetch(name, {
        method: 'POST', headers: { 'X-T3-Setup': '1' }, signal: AbortSignal.timeout(20000)
      });
      ok = response.ok || response.status === 409;
    } catch { /* Refresh the actual state before reporting a failed request. */ }
    finally {
      sending = false;
      el(name).disabled = false;
    }
    await poll();
    if (!ok) el('error').textContent = 'Request failed. Check the current status before retrying.';
  };
}

async function poll() {
  clearTimeout(timer);
  if (sending || document.hidden) return;
  const request = ++generation;
  try { await render(request); } catch { if (request === generation) failed(); }
  if (request !== generation || document.hidden) return;
  const idle = Date.now() - lastActivity >= 60000;
  timer = setTimeout(poll, activeFlow ? 1500 : idle ? 15000 : 2500);
}
function resume() {
  const idle = Date.now() - lastActivity >= 60000;
  lastActivity = Date.now();
  if (idle) void poll();
}
for (const event of ['pointerdown', 'keydown', 'scroll']) document.addEventListener(event, resume);
document.addEventListener('visibilitychange', () => {
  lastActivity = Date.now();
  void poll();
});
void poll();
