#!/bin/sh
set -eu
umask 077
# Remote IDEs list /data to discover the workspace. Supervisor writes options.json as 0600.
[ ! -L /data/home ] || exit 1
mkdir -p /data/home
chgrp coder /data
chmod 0750 /data
# Supervisor copies restored data as root. Older builds already fixed the
# home directory itself, so also check the private T3 directory. Do this
# before any user processes start and never follow links out of the home.
if [ "$(stat -c %u /data/home)" = 0 ] || \
    { [ ! -L /data/home/.t3 ] && [ -d /data/home/.t3 ] && [ "$(stat -c %u /data/home/.t3)" = 0 ]; }; then
    echo "Setting workspace ownership after install or restore."
    find -P /data/home -xdev -depth -mindepth 1 -uid 0 \
        \( -type d -o -links 1 \) -exec chown -h coder:coder -- {} +
fi
chown -h coder:coder /data/home

# Never expose the live mount to a coding session. Clear copies on revocation.
chmod 0700 /ha /ha-live
if mountpoint -q /ha/config; then exit 1; fi
rm -rf /run/ha-selected /ha/config /run/ha-config.sock
rm -f /ha/AGENTS.md
cpu=0
memory=0
metrics_key=
if [ -f /data/options.json ]; then
    cpu=$(jq -r '.cpu_cores // 0' /data/options.json)
    memory=$(jq -r '.memory_stop_mib // 0' /data/options.json)
    # Pass a digest only. The key must be unique to this read-only endpoint.
    if jq -e '.metrics_key | strings | test("^[A-Za-z0-9_-]{32,128}\\z")' /data/options.json >/dev/null; then
        metrics_key=$(jq -j .metrics_key /data/options.json | sha256sum | cut -d ' ' -f1)
    fi
fi
ha_config=off
if [ -f /data/options.json ]; then
    if ! ha_config=$(env -i PATH=/usr/bin:/bin python3 -I /opt/app/snapshot.py); then
        chmod 0700 /ha /ha-live
        rm -rf /run/ha-selected /ha/config /run/ha-config.sock
        ha_config=unavailable
    fi
fi
echo "Home Assistant configuration access: $ha_config"
ha_git=off
if [ "$ha_config" = write-full ] && jq -e '.homeassistant_git == true' /data/options.json >/dev/null; then
    if ! ha_git=$(env -i HOME=/data/home PATH=/usr/bin:/bin LANG=C.UTF-8 GIT_TERMINAL_PROMPT=0 \
        timeout 65 python3 -I /opt/app/project_git.py); then
        ha_git=unavailable
    fi
    echo "Home Assistant Git: $ha_git"
fi

# Start OpenSSH with a clean environment before dropping privileges for T3.
if ! ssh_info=$(env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin /bin/sh /opt/app/ssh.sh); then
    ssh_info=failed
    echo "SSH disabled. Check ssh_authorized_keys and the SSH startup logs." >&2
fi
# Opt-in. An explicit loopback host would override T3CODE_LAN, so change both.
host=127.0.0.1
lan=false
if [ -f /data/options.json ] && jq -e '.lan_access == true' /data/options.json >/dev/null; then
    host=0.0.0.0
    lan=true
fi
cd /data/home
exec setpriv --reuid=coder --regid=coder --clear-groups --no-new-privs \
    env -i HOME=/data/home USER=coder LOGNAME=coder SHELL=/bin/bash LANG=C.UTF-8 \
    PATH=/data/home/.local/bin:/usr/local/bin:/usr/bin:/bin \
    T3CODE_HOME=/data/home/.t3 T3CODE_HOST="$host" T3CODE_LAN="$lan" T3CODE_PORT=3773 \
    T3CODE_CLOUDFLARED_PATH=/usr/local/bin/cloudflared HA_CONFIG_ACCESS="$ha_config" HA_GIT="$ha_git" SSH_INFO="$ssh_info" \
    T3_CPU_CORES="$cpu" T3_MEMORY_STOP="$memory" METRICS_DIGEST="$metrics_key" \
    /usr/local/bin/node /opt/app/server.mjs
