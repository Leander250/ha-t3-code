#!/bin/bash
set -euo pipefail
image=${1:-ha-t3-dev}
previous=${2:-$image}
volume=$(docker volume create)
id=
cleanup() {
  if [ -n "$id" ]; then docker rm -f "$id" >/dev/null; fi
  docker volume rm "$volume" >/dev/null
}
trap cleanup EXIT
boot() {
  id=$(docker run -d -v "$volume:/data" -e SUPERVISOR_TOKEN=must-not-be-inherited "$1")
  for i in {1..60}; do
    if docker exec "$id" curl -fsS http://127.0.0.1:3773/ >/dev/null 2>&1; then return; fi
    sleep 1
  done
  docker logs "$id"
  exit 1
}
boot "$previous"
docker exec "$id" sh -ec '
  umask 077
  test ! -f /run/sshd.pid
  chmod 0775 /data
  ssh-keygen -q -t ecdsa -b 384 -N "" -f /data/test-client
  jq -n --arg key "$(cat /data/test-client.pub)" "{ssh_authorized_keys:[\$key]}" >/data/options.json
'
docker exec -u coder "$id" sh -ec '
  cd /data/home/projects
  git init -q example
  echo persistent > example/probe
'
identity=$(docker exec "$id" cat /data/home/.t3/userdata/environment-id)
codex=$(docker exec "$id" sh -ec 'if test -x /data/home/.local/bin/codex; then /data/home/.local/bin/codex --version; fi')
docker stop "$id" >/dev/null
docker rm "$id" >/dev/null
id=
# Simulate a restore started by an older app that repaired only /data/home.
docker run --rm -v "$volume:/data" --entrypoint sh "$image" -ec '
  test "$(stat -c %U /data/home)" = coder
  chown root:root /data/home/.t3 /data/home/projects/example/probe
  chmod 700 /data/home/.t3
  ln -s /data/options.json /data/home/projects/example/link
  ln /data/test-client /data/home/projects/example/hardlink
'
boot "$image"
docker logs "$id"
docker exec -i "$id" bash -se <<'EOF'
set -eu
printf '[127.0.0.1]:2222 %s\n' "$(cat /data/ssh/ssh_host_ed25519_key.pub)" >/tmp/known
opts=(-o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/tmp/known -o IdentitiesOnly=yes -i /data/test-client)
remote() { ssh -n "${opts[@]}" -p 2222 coder@127.0.0.1 "$@"; }
test "$(remote id -u)" = 1000
remote 'test "$HOME" = /data/home && test -z "$SUPERVISOR_TOKEN" && test ! -w /data && test ! -w /run/ha-t3/authorized_keys'
remote 'test ! -r /data/options.json && test ! -w /data/options.json && test ! -r /data/ssh && test ! -r /data/ssh/ssh_host_ed25519_key'
remote 'ls -1 /data && ls -1 /data/home/projects' >/tmp/workspace-list
grep -Fxq home /tmp/workspace-list
grep -Fxq example /tmp/workspace-list
remote 'command -v t3 && t3 --version'
remote 'bash -lc "command -v t3 && t3 --version"'
test "$(remote cat projects/example/probe)" = persistent
remote 'test -w projects/example/probe && test ! -r projects/example/link && test ! -r projects/example/hardlink'
test "$(stat -c %U /data/options.json)" = root
test "$(stat -c %U /data/test-client)" = root
printf '%s\n' 'ls /data' 'ls /data/home/projects/example/probe' | sftp -b - "${opts[@]}" -P 2222 coder@127.0.0.1
if ssh -n "${opts[@]}" -p 2222 root@127.0.0.1 true; then exit 1; fi
ssh-keygen -q -t ed25519 -N '' -f /tmp/wrong
if ssh -n -o BatchMode=yes -o UserKnownHostsFile=/tmp/known -i /tmp/wrong -p 2222 coder@127.0.0.1 true; then exit 1; fi
remote -o ExitOnForwardFailure=yes -L 127.0.0.1:23773:127.0.0.1:3773 -fN
curl -fsS --retry 3 --retry-connrefused http://127.0.0.1:23773/ >/dev/null
touch /tmp/ssh-checks-complete
EOF
docker exec "$id" test -f /tmp/ssh-checks-complete
if [ -n "$codex" ]; then
  test "$codex" = "$(docker exec -u coder "$id" /data/home/.local/bin/codex --version)"
  echo "Upgrade preserved $codex"
fi
test "$identity" = "$(docker exec "$id" cat /data/home/.t3/userdata/environment-id)"
host=$(docker exec "$id" cat /data/ssh/ssh_host_ed25519_key.pub)
docker restart "$id" >/dev/null
test "$host" = "$(docker exec "$id" cat /data/ssh/ssh_host_ed25519_key.pub)"
docker exec "$id" sh -c 'echo "{\"ssh_authorized_keys\":[\"invalid\"]}" >/data/options.json'
docker restart "$id" >/dev/null
sleep 1
docker exec "$id" sh -ec 'if pgrep -x sshd; then exit 1; fi'
echo "SSH and persistent volume checks passed."
