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

export function allowed(request) {
  // Supervisor enforces panel_admin. Never accept forwarded client IPs as proof.
  return request.socket.remoteAddress === '172.30.32.2' &&
    (request.method === 'GET' ||
      (request.method === 'POST' && request.headers['x-t3-setup'] === '1'));
}
