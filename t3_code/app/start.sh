#!/bin/sh
set -eu
umask 077
# Remote IDEs list /data to discover the workspace. Supervisor writes options.json as 0600.
mkdir -p /data/home
chgrp coder /data
chmod 0750 /data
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
if [ -f /data/options.json ] && \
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
    /usr/local/bin/node /opt/app/server.mjs
