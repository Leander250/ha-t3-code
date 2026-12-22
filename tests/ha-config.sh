#!/bin/bash
set -euo pipefail
image=${1:-ha-t3-dev}
data=$(docker volume create)
config=$(docker volume create)
network= supervisor= id=
cleanup() {
  if [ -n "$id" ]; then docker rm -fv "$id" >/dev/null; fi
  if [ -n "$supervisor" ]; then docker rm -f "$supervisor" >/dev/null; fi
  if [ -n "$network" ]; then docker network rm "$network" >/dev/null; fi
  docker volume rm "$data" "$config" >/dev/null
}
trap cleanup EXIT

# Simulate ingress from the Supervisor address without publishing a port.
network=$(docker network create --internal --subnet=172.30.32.0/29 "ha-t3-test-$$")
supervisor=$(docker run -d --network "$network" --ip 172.30.32.2 \
  -v "$data:/data" -v "$config:/fixture" --entrypoint sleep "$image" infinity)
docker exec "$supervisor" sh -ec '
  mkdir /fixture/nested
  echo example > /fixture/configuration.yaml
  git init -q /fixture
  git -C /fixture add configuration.yaml
  git -C /fixture -c user.name=test -c user.email=test@example.invalid commit -qm fixture
  echo private > /fixture/private
  chmod 600 /fixture/private
  # Writes must fail even where ordinary file permissions allow them.
  chmod 777 /fixture
  chmod 666 /fixture/configuration.yaml
  ssh-keygen -q -t ed25519 -N "" -f /client
'
options() {
  docker exec "$supervisor" sh -ec '
    jq -n --arg key "$(cat /client.pub)" --argjson opts "$1" \
      "\$opts + {ssh_authorized_keys:[\$key]}" >/data/options.json
  ' sh "$1"
}
status() {
  docker exec "$supervisor" bash -ec '
    set -o pipefail
    curl -fs --retry 30 --retry-connrefused --retry-delay 1 http://172.30.32.3:8099/status |
      jq -e --arg state "$1" ".haConfig == \$state and .running" >/dev/null
  ' bash "$1" || { docker logs "$id"; exit 1; }
  echo "Setup reports $1"
}
boot() {
  if [ -n "$id" ]; then docker rm -fv "$id" >/dev/null; fi
  id=$(docker run -d --network "$network" --ip 172.30.32.3 -v "$data:/data" "$@" "$image")
}
coder() { docker exec -u coder "$id" sh -ec "$1"; }
remote() {
  docker exec "$supervisor" ssh -n -o BatchMode=yes -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile=/known -i /client -p 2222 coder@172.30.32.3 "$1"
}
blocked() {
  coder 'test ! -x /ha-live && test ! -x /ha && test ! -r /ha/config/configuration.yaml && test ! -w /data/options.json'
}

# Existing app options have no switch. Start locked and verify SSH too.
options '{}'
boot -v "$config:/ha-live/config:rw"
status off
blocked
# Exercise real cli checks, cgroup samples and the public subset of SSH state.
docker exec -i "$supervisor" bash -se <<'EOF'
set -euo pipefail
base=http://172.30.32.3:8099
for asset in /style.css /language.js /setup.js /mark.svg; do curl -fsS "$base$asset" >/dev/null; done
curl -fsS "$base/" >/tmp/dashboard
for provider in codex claude antigravity; do
  grep -Fq "https://t3.codes/docs/providers-$provider\"" /tmp/dashboard
done
if grep -Fq 'codex login' /tmp/dashboard; then exit 1; fi
fingerprint=$(ssh-keygen -lf /data/ssh/ssh_host_ed25519_key.pub | awk '{print $2}')
for i in {1..20}; do
  curl -fsS "$base/status" >/tmp/status
  if jq -e --arg fp "$fingerprint" '
    .ssh == {state:"running",keys:1,fingerprint:$fp} and
    .accounts == {github:"signed-out"} and
    (.versions.app | test("^[0-9]")) and .versions.bundled == .versions.t3 and .health == "healthy" and (.versions.t3 | test("^[0-9]")) and
    .history.restarts == 0 and .history.disconnects == 0 and .history.uptime >= 0 and
    .resources.runtimes > 0 and .resources.providers == 0 and .resources.caches >= 0 and
    .resources.anonymous > 0 and .resources.memory > 0 and .resources.available > 0 and
    (.resources.cpu | type == "number") and (.resources.workspace | type == "number") and
    .status == "offline" and .checkedAt > 0 and .attempts == 0
  ' /tmp/status >/dev/null; then exit 0; fi
  sleep 1
done
jq '{ssh:.ssh.state,accounts,resources,status}' /tmp/status
exit 1
EOF
docker exec "$supervisor" sh -ec 'printf "[172.30.32.3]:2222 %s\n" "$(cat /data/ssh/ssh_host_ed25519_key.pub)" >/known'
remote 'test ! -r /ha/config/configuration.yaml'

# Count distinct unfinished threads in a separate fixture, never the live database.
docker exec -i -u coder -e HOME=/tmp/activity "$id" python3 -I - <<'PY'
from pathlib import Path
import sqlite3
db = Path.home() / '.t3/userdata/statev2.sqlite'
db.parent.mkdir(parents=True)
with sqlite3.connect(db) as conn:
    conn.executescript('''
        CREATE TABLE orchestration_v2_projection_runs (thread_id TEXT, status TEXT);
        CREATE INDEX orchestration_v2_projection_runs_recovery_idx
          ON orchestration_v2_projection_runs(status, thread_id);
        INSERT INTO orchestration_v2_projection_runs VALUES
          ('a','running'), ('a','queued'), ('b','waiting'), ('c','completed'), ('d','failed');
    ''')
PY
test "$(docker exec -u coder -e HOME=/tmp/activity "$id" python3 -I /opt/app/activity.py)" = 2

# Freeze just the server. Ingress must detect it and recover without cycling SSH.
sshd=$(docker exec "$id" cat /run/sshd.pid)
coder 'kill -STOP "$(jq -r .pid /data/home/.t3/userdata/server-runtime.json)"'
docker exec -i "$supervisor" bash -se <<'EOF'
set -euo pipefail
base=http://172.30.32.3:8099
wait_health() {
  for i in {1..55}; do
    if curl -fsS "$base/status" | jq -e --arg h "$1" '.running and .health == $h' >/dev/null; then return; fi
    sleep 1
  done
  echo "Timed out waiting for $1"
  exit 1
}
wait_health unresponsive
curl -fsS "$base/activity" | jq -e 'has("activeThreads") and .activeThreads == null' >/dev/null
test "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/restart")" = 403
test "$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'X-T3-Setup: 1' "$base/restart")" = 202
wait_health healthy
curl -fsS "$base/activity" | jq -e '. == {activeThreads:0}' >/dev/null
curl -fsS "$base/status" | jq -e '.history.restarts == 1 and
  ([.history.recent[].event] | index("Local server unresponsive") != null and index("Launcher exited unexpectedly") == null)' >/dev/null
EOF
test "$sshd" = "$(docker exec "$id" cat /run/sshd.pid)"
remote 'test ! -r /ha/config/configuration.yaml'

options '{"homeassistant_config_access":true}'
docker restart "$id" >/dev/null
status read-only
coder '
  cd /ha/config
  test "$(cat configuration.yaml)" = example
  test ! -r private
  ln -s /ha/config/configuration.yaml /data/home/shortcut
  if touch new 2>/dev/null || rm configuration.yaml 2>/dev/null; then exit 1; fi
'
remote '
  curl -fs --retry 30 --retry-connrefused --retry-delay 1 http://127.0.0.1:3773/ >/dev/null &&
  t3 project add /ha/config
'
remote 'test "$(cat /data/home/shortcut)" = example && test ! -w /ha/config/configuration.yaml'
coder 'test ! -x /ha-live && test -S /run/ha-config.sock'
docker exec "$supervisor" sh -ec 'echo refreshed >/fixture/configuration.yaml'
remote 'ha-config refresh && test "$(cat /ha/config/configuration.yaml)" = refreshed && test ! -w /ha/config/configuration.yaml'
if remote 'ha-config apply /ha/config/configuration.yaml'; then exit 1; fi

for value in false '"true"'; do
  options "{\"homeassistant_config_access\":$value}"
  docker restart "$id" >/dev/null
  status off
  blocked
  remote 'test ! -r /data/home/shortcut'
done

# Folder selection must narrow full access, never fall back to it.
docker exec "$supervisor" sh -ec '
  mkdir /fixture/nested/.storage
  echo allowed > /fixture/nested/example.yaml
  chmod 640 /fixture/nested/example.yaml
  chgrp coder /fixture/nested/example.yaml
  echo secret > /fixture/nested/secrets.yaml
  echo hidden > /fixture/nested/.storage/hidden.json
  echo private > /fixture/nested/private.yaml
  chmod 600 /fixture/nested/private.yaml
  ln -s /ha/config/configuration.yaml /fixture/nested/link.yaml
  ln -s /ha/config/nested /fixture/alias
'
options '{"homeassistant_config_access":true,"homeassistant_directories":["nested"],"cpu_cores":1,"metrics_key":"abcdefghijklmnopqrstuvwxyz123456"}'
docker restart "$id" >/dev/null
status selected
blocked
remote '
  cd /run/ha-selected/nested && ha-config refresh &&
  test "$(cat example.yaml)" = allowed && test ! -w example.yaml &&
  test ! -w . && test ! -e secrets.yaml && test ! -e private.yaml &&
  test ! -L link.yaml && test ! -e .storage && test ! -r /data/home/shortcut
'
coder '
  launcher=$(pgrep -f "__service-launcher$" | head -1)
  grep -Eq "^Cpus_allowed_list:[[:space:]]+[0-9]+$" /proc/$launcher/status
  url=http://127.0.0.1:8099/metrics
  test "$(curl -s -o /dev/null -w "%{http_code}" "$url")" = 403
  test "$(curl -s -o /dev/null -w "%{http_code}" -H "X-T3-Metrics: invalid" "$url")" = 403
  curl -fsS -H "X-T3-Metrics: abcdefghijklmnopqrstuvwxyz123456" "$url" |
    jq -e "keys == [\"activeThreads\",\"anonymous\",\"available\",\"connection\",\"cpu\",\"launcher\",\"memory\",\"server\"]"
'
for folder in alias ../nested; do
  options "{\"homeassistant_config_access\":true,\"homeassistant_directories\":[\"$folder\"]}"
  docker restart "$id" >/dev/null
  status unavailable
  blocked
  coder 'test ! -e /run/ha-selected && test "$(curl -s -o /dev/null -w "%{http_code}" -H "X-T3-Metrics: abcdefghijklmnopqrstuvwxyz123456" http://127.0.0.1:8099/metrics)" = 403'
done

# File-only access must never include siblings, even through the command socket.
docker exec "$supervisor" sh -ec '
  echo original >/fixture/scripts.yaml
  echo other >/fixture/automations.yaml
  echo private >/fixture/secrets.yaml
'
options '{"homeassistant_access_mode":"write-selected","homeassistant_selection":{"files":["scripts.yaml"]}}'
docker restart "$id" >/dev/null
status write-selected
blocked
remote '
  set -e
  cd /run/ha-selected
  test ! -e automations.yaml
  test ! -e configuration.yaml
  test ! -e secrets.yaml
  test ! -e nested
  test "$(cat scripts.yaml)" = original
  echo updated > draft
  mv draft scripts.yaml
  ha-config apply scripts.yaml
  echo forbidden >automations.yaml
  if ha-config apply automations.yaml; then exit 1; fi
'
docker exec "$supervisor" sh -ec '
  grep -qx updated /fixture/scripts.yaml
  grep -qx other /fixture/automations.yaml
  echo external >/fixture/scripts.yaml
'
remote 'ha-config refresh && grep -qx external /run/ha-selected/scripts.yaml'

# Only the broker can apply changes, even over SSH. No host files are mounted.
options '{"homeassistant_access_mode":"write-selected","homeassistant_selection":{"files":["scripts.yaml"],"custom_folders":["nested"]}}'
docker restart "$id" >/dev/null
status write-selected
blocked
remote '
  set -e
  cd /run/ha-selected/nested
  grep -qx external ../scripts.yaml
  grep -q "ha-config refresh" AGENTS.md
  ha-config refresh
  grep -q "ha-config apply" AGENTS.md
  test ! -r /ha-live/config/configuration.yaml
  echo edited >example.yaml
  if ha-config refresh; then exit 1; fi
  test "$(cat example.yaml)" = edited
  ha-config apply example.yaml
  echo new >new.yaml
  ha-config apply new.yaml
  echo forbidden >secrets.yaml
  if ha-config apply secrets.yaml; then exit 1; fi
  if ha-config apply private.yaml; then exit 1; fi
'
docker exec "$supervisor" sh -ec '
  cd /fixture/nested
  test "$(cat example.yaml)" = edited
  test "$(stat -c %u:%G:%a example.yaml)" = 0:coder:640
  test "$(cat new.yaml)" = new
  test "$(cat secrets.yaml)" = secret
  test "$(cat private.yaml)" = private
  echo external > example.yaml
'
if remote 'ha-config apply /run/ha-selected/nested/example.yaml'; then exit 1; fi
docker exec "$supervisor" grep -qx external /fixture/nested/example.yaml
remote '
  set -e
  cd /run/ha-selected/nested
  ha-config refresh
  test "$(cat example.yaml)" = external
  echo resolved >example.yaml
  ha-config apply example.yaml
'
docker exec "$supervisor" grep -qx resolved /fixture/nested/example.yaml

options '{"homeassistant_access_mode":"write-selected","homeassistant_directories":[]}'
docker restart "$id" >/dev/null
status unavailable
blocked
coder 'test ! -S /run/ha-config.sock && test ! -e /run/ha-selected'

options '{"homeassistant_access_mode":"write-all"}'
docker restart "$id" >/dev/null
status write-all
remote '
  set -e
  test ! -x /ha-live
  echo applied >/ha/config/configuration.yaml
  ha-config apply /ha/config/configuration.yaml
'
docker exec "$supervisor" grep -qx applied /fixture/configuration.yaml
docker exec "$supervisor" sh -ec '
  echo original >/fixture/AGENTS.md
  echo code >/fixture/test.py
  echo first >/fixture/core.log
  echo database >/fixture/core.db-wal
'
options '{"homeassistant_access_mode":"write-full"}'
docker restart "$id" >/dev/null
status write-full
remote '
  set -e
  cd /ha/config
  grep -q "ha-config refresh" /ha/AGENTS.md
  grep -qx original AGENTS.md
  grep -qx first core.log
  test ! -w core.log
  test ! -e core.db-wal
  test ! -e .git
  test ! -e nested/.storage
  if ha-config apply core.log; then exit 1; fi
  echo edited >test.py
  ha-config apply test.py
'
docker exec "$supervisor" sh -ec '
  grep -qx edited /fixture/test.py
  echo second >/fixture/core.log
'
remote 'ha-config refresh && grep -qx second /ha/config/core.log'
docker exec "$supervisor" sh -ec 'truncate -s 17M /fixture/core.log && echo latest >>/fixture/core.log'
remote '
  set -e
  ha-config refresh
  test "$(stat -c %s /ha/config/core.log)" = 16777216
  test "$(tail -c 7 /ha/config/core.log)" = latest
  test ! -w /ha/config/core.log
  ha-config refresh
'
docker exec "$supervisor" sh -ec 'echo second >/fixture/core.log'
remote 'ha-config refresh && grep -qx second /ha/config/core.log'

# A synthetic HTTPS origin resolves to a disposable, offline bare repository.
docker exec "$supervisor" git -C /fixture remote add origin https://unused:dummy@example.invalid/ha.git
coder '
  export HOME=/data/home
  cd "$HOME"
  git config --global user.name Test
  git config --global user.email test@example.invalid
  git config --global url.file:///data/home/upstream.insteadOf https://example.invalid/ha.git
  git init -q -b master seed
  echo applied >seed/configuration.yaml
  mkdir seed/nested
  echo resolved >seed/nested/example.yaml
  git -C seed add configuration.yaml nested/example.yaml
  git -C seed commit -qm fixture
  git clone -q --bare seed upstream
'
options '{"homeassistant_access_mode":"write-full","homeassistant_git":true}'
docker restart "$id" >/dev/null
status write-full
remote '
  set -e
  cd /ha/config
  test "$(git rev-parse --show-toplevel)" = /ha/config
  test "$(git remote get-url origin)" = file:///data/home/upstream
  test -z "$(git status --porcelain)"
  test -d .idea
  echo project >.idea/vcs.xml
  ha-config refresh
  echo committed >configuration.yaml
  git add configuration.yaml
  if git commit -m premature; then exit 1; fi
  ha-config apply configuration.yaml
  echo tracked >nested/example.yaml
  ha-config apply nested/example.yaml
  git add -- nested/example.yaml
  git add -A
  test "$(git diff --cached --name-only)" = "$(printf "configuration.yaml\nnested/example.yaml")"
  echo reviewed >nested/test.py
  ha-config apply nested/test.py
  if git add -- nested/test.py 2>/dev/null; then exit 1; fi
  git add -f -- nested/test.py
  git commit -m verified
  test "$(git log -1 --format=%s)" = verified
  # Simulate the persistent exclude file from 1.1.0b7.
  printf "*\n" >"$(git rev-parse --git-path info/exclude)"
'
docker restart "$id" >/dev/null
status write-full
remote 'cd /ha/config && grep -qx project .idea/vcs.xml && test "$(git log -1 --format=%s)" = verified && test -z "$(git status --porcelain)"'
remote '
  set -e
  cd /ha/config
  git add -- nested/example.yaml
  git check-ignore -q nested/secrets.yaml
  git check-ignore -q core.log
  git add -A
  git diff --cached --quiet
'
docker exec "$supervisor" sh -ec 'test "$(git -C /fixture log -1 --format=%s)" = fixture && echo applied >/fixture/configuration.yaml'

options '{"homeassistant_access_mode":"disabled","homeassistant_config_access":true,"homeassistant_directories":["nested"]}'
docker restart "$id" >/dev/null
status off
blocked
remote 'test ! -S /run/ha-config.sock && test ! -e /run/ha-selected && test ! -r /data/home/shortcut'

# No fallback for missing, read-only or nested mounts in write mode.
options '{"homeassistant_access_mode":"write-all"}'
boot
status unavailable
blocked
boot -v "$config:/ha-live/config:ro"
status unavailable
blocked
boot -v "$config:/ha-live/config:rw" --tmpfs /ha-live/config/nested
status unavailable
blocked
docker exec "$supervisor" sh -ec 'test "$(cat /fixture/configuration.yaml)" = applied && test ! -e /fixture/new'
echo "Home Assistant configuration access checks passed."

# Stub only the disposable CLI after boot. No account or outbound link required.
docker exec -i "$id" bash -se <<'EOF'
set -eu
binary=$(readlink /data/home/.local/bin/t3)
cat >"$binary.test" <<'CLI'
#!/bin/sh
case "$1 $2" in
  'connect status')
    if test -f /tmp/linked; then
      echo '{"desired":true,"linked":true,"reachability":{"status":"reachable"}}'
    else
      echo '{"desired":false}'
    fi ;;
  'connect link')
    printf 'Open on any device: https://accounts.t3.codes/approve\nCode: ABC-D\n'
    exec sleep 60 ;;
  'connect logout') rm /tmp/linked ;;
  *) exit 1 ;;
esac
CLI
chmod 755 "$binary.test"
mv "$binary.test" "$binary"
EOF
docker exec -i "$supervisor" bash -se <<'EOF'
set -euo pipefail
base=http://172.30.32.3:8099
post() {
  test "$(curl -sS -X POST -H 'X-T3-Setup: 1' -o /dev/null -w '%{http_code}' "$base/$1")" = "$2"
}
wait_status() {
  for i in {1..30}; do
    if curl -fsS "$base/status" | jq -e "$1" >/dev/null; then return; fi
    sleep 0.5
  done
  echo "Timed out waiting for $1"
  exit 1
}
post cancel 409
post link 202
wait_status '.busy == "link" and .challenge.code == "ABC-D" and .remainingMs > 0 and .remainingMs <= 900000'
post restart 409
post cancel 202
wait_status '.busy == null and .remainingMs == null and .challenge == null and .error == null'
EOF
docker exec -u coder "$id" touch /tmp/linked
docker exec -i "$supervisor" bash -se <<'EOF'
set -euo pipefail
base=http://172.30.32.3:8099
curl -fsS -X POST -H 'X-T3-Setup: 1' "$base/refresh"
curl -fsS "$base/status" | jq -e '.status == "connected" and .history.lastSuccess > 0'
curl -fsS -X POST -H 'X-T3-Setup: 1' "$base/unlink"
for i in {1..30}; do
  if curl -fsS "$base/status" | jq -e '.status == "offline" and .busy == null and .history.disconnects == 1'; then exit 0; fi
  sleep 0.5
done
exit 1
EOF
