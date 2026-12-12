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

let sending = false;
async function render() {
  const response = await fetch('status', { cache: 'no-store' });
  if (!response.ok) throw Error();
  const { status, challenge, busy, error, running, versions, haConfig } = await response.json();
  const linked = ['connected', 'connecting', 'provisioning'].includes(status);
  el('badge').textContent = !running ? 'Stopped' : busy ? 'Working…' :
    status === 'offline' ? 'Unlinked' : status[0].toUpperCase() + status.slice(1);
  el('badge').dataset.ok = running && status === 'connected';
  el('message').textContent = busy === 'link' ? 'Approve this environment with your T3 account.' :
    busy === 'unlink' ? 'Disconnecting…' : !running ? 'T3 stopped. Restart the app in Home Assistant.' : messages[status];
  el('link').hidden = sending || busy || !running || !['offline', 'revoked'].includes(status);
  el('unlink').hidden = sending || busy || !linked;
  el('approval').hidden = !challenge;
  el('code').textContent = challenge?.code ?? '';
  if (challenge) el('signin').href = challenge.url;
  else el('signin').removeAttribute('href');
  el('error').textContent = error || '';
  el('ha-config').textContent = haConfig === 'read-only'
    ? 'Read-only access is on. T3, agents and SSH/SFTP users can read /ha/config, including any readable secrets.'
    : haConfig === 'unavailable'
      ? 'Access is blocked. Check that Home Assistant mounted /ha/config read-only and the coder account can read it.'
      : 'Access is off. To allow read-only access, enable “Read Home Assistant configuration files” in the app configuration and restart the app.';
  el('versions').textContent = 'T3 Code ' + versions.t3 + '  ·  Codex ' + versions.codex;
}

function failed() {
  el('approval').hidden = el('link').hidden = el('unlink').hidden = true;
  el('error').textContent = 'Setup unavailable. Reopen this page from Home Assistant.';
}
for (const name of ['link', 'unlink']) {
  el(name).onclick = async () => {
    if (sending || (name === 'unlink' && !confirm('Disconnect all T3 Connect clients and sign out? Project files and provider logins will stay here.'))) return;
    sending = true;
    el(name).hidden = true;
    try {
      const response = await fetch(name, { method: 'POST', headers: { 'X-T3-Setup': '1' } });
      if (!response.ok) throw Error();
      await render();
    } catch { failed(); }
    finally { sending = false; }
  };
}
async function poll() {
  try { await render(); } catch { failed(); }
  setTimeout(poll, 2500);
}
poll();
