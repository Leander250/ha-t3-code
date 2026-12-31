#!/bin/bash
set -euo pipefail
image=${1:-ha-t3-dev}
id=$(docker run -d -e SUPERVISOR_TOKEN=must-not-be-inherited "$image")
trap 'docker rm -f "$id" >/dev/null' EXIT
inside() {
  docker exec -u coder -e HOME=/data/home -e T3CODE_HOME=/data/home/.t3 \
    -e PATH=/data/home/.local/bin:/usr/local/bin:/usr/bin:/bin "$id" "$@"
}
ready() {
  for i in {1..60}; do
    if inside curl -fsS http://127.0.0.1:3773/ >/dev/null 2>&1; then
      inside jq -e --arg host "${1:-127.0.0.1}" '.serviceManaged == true and .host == $host' \
        /data/home/.t3/userdata/server-runtime.json && return
    fi
    sleep 1
  done
  docker logs "$id"
  exit 1
}
ready
inside t3 --version
inside sh -ec '
  test "$(ls /opt/seed)" = t3
  for cli in codex claude agy; do
    if command -v "$cli"; then exit 1; fi
  done
'
inside t3 connect status --json | docker exec -i "$id" jq -e '.desired == false and .relayClient.status == "available"'
test "$(inside curl -so /dev/null -w '%{http_code}' http://127.0.0.1:8099/)" = 403
inside sh -ec '
  pid=$(jq -r .pid ~/.t3/userdata/server-runtime.json)
  test "$(stat -c %u /proc/$pid)" = "$(id -u)"
  if grep -qa SUPERVISOR_TOKEN /proc/$pid/environ; then exit 1; fi
  test ! -e /config && test ! -e /var/run/docker.sock
  cd ~/projects
  mkdir smoke
  git init -q smoke
  echo persistent > smoke/probe
  t3 project add "$PWD/smoke"
'
identity=$(inside cat /data/home/.t3/userdata/environment-id)
# Match the final arguments even when QEMU prefixes the command under emulation.
launcher_pattern='(^| )/data/home/\.local/bin/t3 __service-launcher$'
# Exercise a real crash, including the orphaned server still holding the port.
inside sh -ec 'kill -KILL "$(pgrep -f "$1")"' sh "$launcher_pattern"
for i in {1..30}; do
  if inside sh -ec '
    pid=$(jq -r .pid ~/.t3/userdata/server-runtime.json)
    launcher=$(pgrep -f "$1")
    test "$(ps -o ppid= -p "$pid" | tr -d " ")" = "$launcher"
  ' sh "$launcher_pattern" 2>/dev/null; then break; fi
  sleep 1
done
inside sh -ec '
  launcher=$(pgrep -f "$1")
  test "$(pgrep -P "$launcher" -x t3)" = "$(jq -r .pid ~/.t3/userdata/server-runtime.json)"
' sh "$launcher_pattern"
ready
# Damage the disposable runtime before restarting, leaving the workspace intact.
inside sh -ec 'rm "$(readlink ~/.local/bin/t3)" && printf "{" >~/.t3/runtime/service-state.json'
docker restart "$id"
ready
test "$identity" = "$(inside cat /data/home/.t3/userdata/environment-id)"
test persistent = "$(inside cat /data/home/projects/smoke/probe)"
# LAN access is opt-in, keeps pairing required and can be turned off again.
lan() {
  docker exec "$id" sh -c 'echo "{\"lan_access\":$1}" >/data/options.json' sh "$1"
  docker restart "$id"
}
direct='curl -fsS --max-time 5 "http://$(hostname -i):3773/api/auth/session"'
if inside sh -c "$direct"; then exit 1; fi
lan true
ready 0.0.0.0
inside sh -c "$direct" | docker exec -i "$id" jq -e '.authenticated == false and .auth.policy == "remote-reachable"'
lan false
ready
if inside sh -c "$direct"; then exit 1; fi
if docker logs "$id" 2>&1 | grep -Eq 'token=|t3code://|Code: '; then exit 1; fi
