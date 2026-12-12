#!/bin/sh
set -eu
umask 077
# /data itself and options.json stay owned by root.
mkdir -p /data/home
chgrp coder /data
chmod g+x /data
chown -h coder:coder /data/home
cd /data/home
exec setpriv --reuid=coder --regid=coder --clear-groups --no-new-privs \
    env -i HOME=/data/home USER=coder LOGNAME=coder SHELL=/bin/bash LANG=C.UTF-8 \
    PATH=/data/home/.local/bin:/usr/local/bin:/usr/bin:/bin \
    T3CODE_HOME=/data/home/.t3 T3CODE_HOST=127.0.0.1 T3CODE_LAN=false T3CODE_PORT=3773 \
    T3CODE_CLOUDFLARED_PATH=/usr/local/bin/cloudflared \
    /usr/local/bin/node /opt/app/server.mjs
