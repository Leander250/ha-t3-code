import { stripVTControlCharacters } from 'node:util';

export function prompt(output) {
  const match = stripVTControlCharacters(output).match(
    /Open on any device:\s+(https:\/\/\S+)\s+Code:\s+([A-Za-z0-9-]+)\s/
  );
  if (!match) return null;
  const url = new URL(match[1]);
  if (!/(^|\.)t3\.codes$/.test(url.hostname) || url.username || url.password) return null;
  return { url: url.href, code: match[2] };
}

export function phase(status) {
  if (status.revoked) return 'revoked';
  if (!status.desired) return 'offline';
  if (status.reachability?.status === 'reachable') return 'connected';
  return status.linked ? 'connecting' : 'provisioning';
}

const causes = new Map([
  ['not_linked', 'T3 has no active link. Check the account on your desktop.'],
  ['connector_not_running', 'The tunnel client is stopped. Check the app log and available memory.'],
  ['connector_not_ready', 'The tunnel client is starting. Allow a minute for it to register.'],
  ['edge_unreachable', 'The relay is unreachable. Check outbound network access from Home Assistant.'],
  ['no_connector', 'Cloudflare has no active tunnel yet. After a restart, allow a few minutes. If this persists, check outbound connectivity.'],
  ['origin_unreachable', 'The tunnel cannot reach the local T3 server. Check launcher status and the app log.'],
  ['dns_failed', 'The relay name did not resolve. Check DNS on the Home Assistant host.'],
  ['timeout', 'The relay check timed out. Check internet access and retry after the next refresh.']
]);

// Never pass upstream reasons, account identifiers or relay URLs to ingress.
export function diagnostic(state) {
  if (!['connecting', 'provisioning'].includes(phase(state))) return null;
  if (state.relayClient?.status === 'missing') return 'The tunnel client is missing. Check the app image.';
  return causes.get(state.reachability?.cause) ?? null;
}

export function allowed(request) {
  // Supervisor enforces panel_admin. Never accept forwarded client IPs as proof.
  return request.socket.remoteAddress === '172.30.32.2' &&
    (request.method === 'GET' ||
      (request.method === 'POST' && request.headers['x-t3-setup'] === '1'));
}

// Keep fixed labels only. Never retain upstream messages, paths or account data.
const events = new Set([
  'Launcher exited unexpectedly', 'Launcher preparation failed', 'Memory threshold reached',
  'Runtime repaired', 'Local server unresponsive', 'Connection check failed',
  'T3 Connect disconnected', 'T3 Connect restored'
]);

// Keep only counters, event labels and timestamps for this app session.
export function connectionHistory() {
  let connected = false, starts = 0, lastStatus, lost = false;
  const recent = [];
  function record(event, now = Date.now()) {
    if (!events.has(event)) return;
    recent.unshift({ event, at: now });
    if (recent.length > 20) recent.pop();
  }
  const stats = { lastSuccess: null, lastDisconnect: null, disconnects: 0 };
  return {
    record,
    launched() { starts++; },
    observe(status, now = Date.now()) {
      if (lastStatus !== status && status === 'unknown') record('Connection check failed', now);
      lastStatus = status;
      if (status === 'unknown' || status === 'starting') return;
      if (status === 'connected' && lost) {
        record('T3 Connect restored', now);
        lost = false;
      }
      if (status === 'connected') stats.lastSuccess = now;
      else if (connected) {
        record('T3 Connect disconnected', now);
        lost = true;
        stats.disconnects++;
        stats.lastDisconnect = now;
      }
      connected = status === 'connected';
    },
    snapshot() {
      return { ...stats, recent: recent.slice(), uptime: Math.floor(process.uptime()), restarts: Math.max(0, starts - 1) };
    }
  };
}
