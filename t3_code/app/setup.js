'use strict';

const el = id => document.getElementById(id);
const messages = {
  starting: translate('Checking the environment…'),
  offline: translate('Link this workspace to your T3 account to use it from your desktop.'),
  revoked: translate('Access was revoked. Link your account again to reconnect.'),
  provisioning: translate('Registering this environment with T3 Connect…'),
  connecting: translate('Account linked. Waiting for the T3 Connect tunnel…'),
  connected: translate('Your environment is reachable through T3 Connect.'),
  unknown: translate('Cannot read T3 status. Check the app logs and your network.')
};

const labels = { 'signed-in': translate('Signed in'), 'signed-out': translate('Signed out'), checking: translate('Checking…') };
let sending = false, deadline, timer, activeFlow, generation = 0;
let lastActivity = Date.now();

function countdown() {
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  el('countdown').textContent = deadline
    ? translate('Sign-in time remaining') + ' ' + Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '';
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
  return Number((n / 1024 ** unit).toFixed(1)).toLocaleString(language) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit];
}

function dashboard({ resources, accounts, ssh, checkedAt, history }) {
  el('cpu').textContent = Number.isFinite(resources.cpu) ? resources.cpu + '%' : '—';
  for (const id of ['memory', 'available', 'workspace', 'runtimes', 'providers', 'caches']) el(id).textContent = bytes(resources[id]);
  const { uptime, lastSuccess, lastDisconnect, disconnects, restarts } = history;
  el('uptime').textContent = Math.floor(uptime / 3600) + ' h ' + Math.floor(uptime / 60) % 60 + ' min';
  el('success').textContent = lastSuccess ? new Date(lastSuccess).toLocaleString(language) : '—';
  el('disconnect').textContent = lastDisconnect ? new Date(lastDisconnect).toLocaleString(language) : '—';
  el('disconnects').textContent = disconnects;
  el('restarts').textContent = restarts;
  el('events').textContent = history.recent?.map(({ event, at }) =>
    new Date(at).toLocaleString(language) + ' · ' + translate(event)).join('\n') || translate('No events recorded.');
  el('github').textContent = labels[accounts.github] ?? translate('Unverified');
  el('github').dataset.ok = accounts.github === 'signed-in';
  el('checked').textContent = checkedAt ? translate('Last checked') + ' ' + new Date(checkedAt).toLocaleTimeString(language) : '';
  const active = ssh.state === 'running';
  el('ssh-state').textContent = { running: translate('Running'), disabled: translate('Off'), stopped: translate('Stopped'), failed: translate('Failed') }[ssh.state];
  el('ssh-state').dataset.ok = active;
  el('ssh-info').textContent = active
    ? translate('User coder · Port 2222 in the app · Authorized keys') + ': ' + ssh.keys
    : ssh.state === 'disabled' ? translate('Add an SSH public key in the app configuration and restart to enable SSH.')
      : translate('Check SSH public keys and the app log, then restart the app.');
  el('ssh-details').hidden = !active;
  el('fingerprint').textContent = ssh.fingerprint ?? '';
}

function configuration() {
  const host = el('host').value.trim(), port = el('port').valueAsNumber;
  const valid = /^[a-z0-9:][a-z0-9.:-]*$/i.test(host) && Number.isInteger(port) && port > 0 && port <= 65535;
  el('config').textContent = valid
    ? ['Host ha-t3', '    HostName ' + host, '    User coder', '    Port ' + port, '    ForwardAgent no'].join('\n')
    : translate('Enter a host name or IP and a port from 1 to 65535.');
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
    el('feedback').textContent = copied ? translate('Copied') : translate('Text selected. Use your device’s Copy action.');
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
  const local = { healthy: translate('Responding'), checking: translate('Checking…'), unresponsive: translate('Unresponsive'), stopped: translate('Stopped') };
  el('health').textContent = local[health];
  el('health').dataset.ok = health === 'healthy';
  const { cpuCores, memoryMiB, memoryStopped } = data.limits ?? {};
  const anon = data.resources.anonymous;
  const percent = memoryMiB >= 512 && Number.isFinite(anon)
    ? ' · ' + Math.floor(100 * anon / (memoryMiB * 1024 ** 2)) + '% ' + translate('of stop threshold') : '';
  el('anonymous').textContent = bytes(anon) + percent;
  el('limits').textContent = [
    cpuCores ? translate('CPU cores') + ': ' + cpuCores : '',
    memoryMiB >= 512 ? translate('Memory stop') + ': ' + memoryMiB + ' MiB' : '',
    data.metrics ? translate('Metrics enabled') : ''
  ].filter(Boolean).join(' · ');
  el('recovery').textContent = memoryStopped
    ? translate('T3 stopped at the memory threshold. Free memory before restarting.')
    : health === 'unresponsive'
    ? translate('Local checks failed three times. If work has stalled, restart T3.') : '';
  el('restart').hidden = sending || Boolean(busy);
  el('disk-warning').textContent = Number.isFinite(data.resources.available) && data.resources.available < 2 * 1024 ** 3
    ? translate('Less than 2 GiB free on shared storage. Free space before builds or installs.') : '';
  const linked = ['connected', 'connecting', 'provisioning'].includes(status);
  el('badge').textContent = busy === 'restart' ? translate('Restarting') : health === 'unresponsive' ? translate('Unresponsive') :
    !running ? (retryAt ? translate('Retrying') : translate('Stopped')) : busy ? translate('Working…') :
    status === 'offline' ? translate('Unlinked') : translate(status[0].toUpperCase() + status.slice(1));
  el('badge').dataset.ok = health === 'healthy' && status === 'connected';
  el('message').textContent = busy === 'restart' ? translate('Restarting T3…') :
    health === 'unresponsive' ? translate('T3 Connect status may be stale.') : busy === 'link' ? translate('Approve this environment with your T3 account.') :
    busy === 'unlink' ? translate('Disconnecting…') : !running ?
      (retryAt ? translate('Launcher stopped. Retrying in') + ' ' + Math.max(0, Math.ceil((retryAt - Date.now()) / 1000)) + ' s.'
        : translate('Launcher stopped. Check storage and the app log, then restart T3.'))
      : translate(detail) || messages[status];
  el('link').hidden = sending || busy || !running || !['offline', 'revoked'].includes(status);
  el('unlink').hidden = sending || busy || !linked;
  el('approval').hidden = !challenge;
  el('code').textContent = challenge?.code ?? '';
  if (challenge) el('signin').href = challenge.url;
  else el('signin').removeAttribute('href');
  countdown();
  el('error').textContent = translate(error) || '';
  const access = {
    'off': 'Access is off. Choose an access mode in the app configuration and restart the app.',
    'read-only': 'Read-only snapshot in /ha/config. Files may contain secrets. Agents can run ha-config refresh.',
    'selected': 'Selected files are available as a read-only snapshot in /run/ha-selected. Agents can run ha-config refresh.',
    'write-selected': 'Write access to selected files and folders is on. Agents and SSH users can apply edits from /run/ha-selected to live Home Assistant files with ha-config apply. Agents run ha-config refresh before editing. Restarting discards unapplied edits.',
    'write-all': 'Write access to all supported files is on. File and folder selections do not limit access. Agents and SSH users can change live files, including secrets, with ha-config apply from /ha/config. Agents run ha-config refresh before editing. Restarting discards unapplied edits.',
    'write-full': 'Write access with write-full is on. File and folder selections do not limit access. All agents and SSH users can change scripts and credentials from /ha/config with ha-config apply. Run ha-config refresh for read-only logs (last 16 MiB each). Databases are excluded. Restarting discards unapplied edits.',
    'unavailable': 'Access is blocked. Check the mode, selected files and folders, and app log.',
  };
  el('ha-config').textContent = translate(access[haConfig] ?? access.off);
  const gitStatus = {
    ready: 'Git is ready in /ha/config. Use ha-config apply before committing.',
    offline: 'Git is using saved history. Fetch before committing.',
    unavailable: 'Git setup failed. Check the live branch, HTTPS origin, sign-in and tracked files.',
  };
  if (haConfig === 'write-full' && gitStatus[data.haGit]) {
    el('ha-config').textContent += ' ' + translate(gitStatus[data.haGit]);
  }
  el('ha-config').dataset.warning = ['write-selected', 'write-all', 'write-full', 'unavailable'].includes(haConfig);
  el('versions').textContent = 'App ' + versions.app + ' · ' + translate('Active T3') + ' ' + versions.t3 + ' · ' + translate('Bundled') + ' ' + versions.bundled;
  // Allowlist public fields. Never serialize the status payload or sign-in challenge.
  el('diagnostics').textContent = [
    el('versions').textContent, translate('Architecture') + ': ' + data.architecture,
    'Launcher: ' + translate(running ? 'running' : retryAt ? 'retrying' : 'stopped') + ' · ' + translate('retries') + ': ' + data.attempts,
    translate('Local server') + ': ' + translate(health), 'T3 Connect: ' + translate(status),
    'CPU: ' + el('cpu').textContent, translate('Memory') + ': ' + el('memory').textContent,
    translate('Free disk') + ': ' + el('available').textContent, translate('Projects') + ': ' + el('workspace').textContent
  ].join('\n');
}

function failed() {
  el('badge').textContent = translate('Unavailable');
  el('badge').dataset.ok = false;
  el('message').textContent = translate('Cannot refresh the dashboard. Displayed values may be stale.');
  deadline = null;
  countdown();
  el('code').textContent = '';
  el('signin').removeAttribute('href');
  el('cancel').hidden = true;
  el('refresh').hidden = false;
  el('restart').hidden = el('approval').hidden = el('link').hidden = el('unlink').hidden = true;
  el('error').textContent = translate('Setup unavailable. Reopen this page from Home Assistant.');
}
async function confirmRestart() {
  let count;
  try {
    const response = await fetch('activity', { cache: 'no-store', signal: AbortSignal.timeout(3000) });
    if (response.ok) count = (await response.json()).activeThreads;
  } catch { /* A stalled server must remain restartable. */ }
  const warning = Number.isSafeInteger(count) && count >= 0
    ? translate('Unfinished threads (including queued and waiting)') + ': ' + count
    : translate('Could not check for unfinished threads.');
  return confirm(warning + '\n\n' + translate('Restart T3? This can interrupt jobs and disconnect clients. SSH stays running.'));
}

for (const name of ['link', 'unlink', 'restart', 'cancel', 'refresh']) {
  el(name).onclick = async () => {
    if (sending || (name === 'unlink' && !confirm(translate('Disconnect all T3 Connect clients and sign out? Project files and provider logins will stay here.')))) return;
    sending = true;
    generation++;
    clearTimeout(timer);
    el(name).disabled = true;
    let ok = false;
    try {
      if (name === 'restart' && !await confirmRestart()) {
        ok = true;
      } else {
        const response = await fetch(name, {
          method: 'POST', headers: { 'X-T3-Setup': '1' }, signal: AbortSignal.timeout(20000)
        });
        ok = response.ok || response.status === 409;
      }
    } catch { /* Refresh the actual state before reporting a failed request. */ }
    finally {
      sending = false;
      el(name).disabled = false;
    }
    await poll();
    if (!ok) el('error').textContent = translate('Request failed. Check the current status before retrying.');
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
