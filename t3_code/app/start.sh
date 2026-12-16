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

# A read-only bind mount can still have writable mounts underneath it.
config_mounted_read_only() {
    mounts=$(findmnt -rn --mountpoint /ha/config --submounts --output VFS-OPTIONS) || return 1
    printf '%s\n' "$mounts" | awk -F, '$1 != "ro" { exit 1 }'
}

# Supervisor always mounts the config. Only change its image-owned parent,
# never the host directory. Close it again before starting any coder process.
chmod 0700 /ha
ha_config=off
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
# Clear the previous snapshot on every boot, including revocation.
rm -rf /run/ha-selected
if [ -f /data/options.json ] && \
    jq -e '(.homeassistant_directories // []) != []' /data/options.json >/dev/null 2>&1; then
    # A nonempty selection always overrides full access, even if it is invalid.
    ha_config=unavailable
    if config_mounted_read_only; then
        install -d -o nobody -g coder -m 0750 /run/ha-selected
        chmod 0750 /ha
        if jq -c .homeassistant_directories /data/options.json | \
            env -i PATH=/usr/bin:/bin setpriv --reuid=nobody --regid=coder --clear-groups \
            python3 -I /opt/app/snapshot.py; then
            ha_config=selected
        else
            rm -rf /run/ha-selected
        fi
        chmod 0700 /ha
    fi
elif [ -f /data/options.json ] && \
    jq -es 'length == 1 and .[0].homeassistant_config_access == true' /data/options.json >/dev/null 2>&1; then
    ha_config=unavailable
    if config_mounted_read_only; then
        chmod 0750 /ha
        if env -i PATH=/usr/bin:/bin setpriv --reuid=coder --regid=coder --clear-groups \
            sh -c 'test -r /ha/config && test -x /ha/config'; then
            ha_config=read-only
        else
            chmod 0700 /ha
        fi
    fi
fi
echo "Home Assistant configuration access: $ha_config"

# Start OpenSSH with a clean environment before dropping privileges for T3.
if ! ssh_info=$(env -i PATH=/usr/sbin:/usr/bin:/sbin:/bin /bin/sh /opt/app/ssh.sh); then
    ssh_info=failed
    echo "SSH disabled. Check ssh_authorized_keys and the SSH startup logs." >&2
fi
cd /data/home
exec setpriv --reuid=coder --regid=coder --clear-groups --no-new-privs \
    env -i HOME=/data/home USER=coder LOGNAME=coder SHELL=/bin/bash LANG=C.UTF-8 \
    PATH=/data/home/.local/bin:/usr/local/bin:/usr/bin:/bin \
    T3CODE_HOME=/data/home/.t3 T3CODE_HOST=127.0.0.1 T3CODE_LAN=false T3CODE_PORT=3773 \
    T3CODE_CLOUDFLARED_PATH=/usr/local/bin/cloudflared HA_CONFIG_ACCESS="$ha_config" SSH_INFO="$ssh_info" \
    T3_CPU_CORES="$cpu" T3_MEMORY_STOP="$memory" METRICS_DIGEST="$metrics_key" \
    /usr/local/bin/node /opt/app/server.mjs
