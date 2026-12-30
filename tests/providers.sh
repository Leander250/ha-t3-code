#!/bin/bash
# Optional network test. Each provider gets a disposable, unlinked server.
set -euo pipefail
image=${1:-ha-t3-dev}
cd "$(dirname "$0")"
id= volume= restored=
cleanup() {
  if [ -n "$id" ]; then docker rm -f "$id" >/dev/null; id=; fi
  if [ -n "$restored" ]; then docker volume rm "$restored" >/dev/null; restored=; fi
  if [ -n "$volume" ]; then docker volume rm "$volume" >/dev/null; volume=; fi
}
trap cleanup EXIT

for provider in antigravity codex claudeAgent; do
  volume=$(docker volume create)
  for step in install verify; do
    id=$(docker run -d -v "$volume:/data" "$image")
    docker exec "$id" curl -fsS --retry 60 --retry-delay 1 --retry-connrefused \
      http://127.0.0.1:3773/ >/dev/null 2>&1 || { docker logs "$id"; exit 1; }
    docker exec -i -u coder -e HOME=/data/home -e T3CODE_HOME=/data/home/.t3 \
      "$id" node --input-type=module - "$provider" "$step" < provider-check.mjs
    if [ "$provider" = codex ]; then
      if [ "$step" = install ]; then
        docker exec -u coder -e HOME=/data/home "$id" sh -ec '
          cd ~/projects && mkdir restore && echo saved >restore/file
          cd "$HOME"
          for path in .npm/_cacache .t3/caches/npm/10/_cacache .cache/pip \
            .cache/JetBrains/RemoteDev/dist .cache/JetBrains/IntelliJIdea2026.3/index \
            .cache/JetBrains/IntelliJIdea2026.3/LocalHistory .cache/JetBrains/Toolbox/download \
            .cache/JetBrains/IntelliJIdea2026.3/acp-agents .cache/JetBrains/Toolbox-CLI-dist \
            .local/share/JetBrains/Daemon/bundles .local/share/JetBrains/Toolbox/apps/intellij-idea \
            .local/share/JetBrains/Daemon/data .local/share/JetBrains/IntelliJIdea2026.3 \
            .local/share/JetBrains/Toolbox/channels; do
            mkdir -p "$path"
            echo sample >"$path/probe"
          done
          touch .cache/JetBrains/Toolbox/download/backend.tar.gz
          cd ~/projects
          ~/.local/bin/t3 project add "$PWD/restore"
        '
        identity=$(docker exec "$id" cat /data/home/.t3/userdata/environment-id)
      else
        test "$identity" = "$(docker exec "$id" cat /data/home/.t3/userdata/environment-id)"
        docker exec -u coder -e HOME=/data/home "$id" sh -ec '
          test "$(cat ~/projects/restore/file)" = saved
          test -s ~/.t3/userdata/statev2.sqlite
        '
        echo "Restored history database, project files, identity and Codex"
      fi
    fi
    docker stop "$id" >/dev/null
    docker rm "$id" >/dev/null
    id=
    if [ "$provider" = codex ] && [ "$step" = install ]; then
      # Restore a cold data archive into a different volume before discovery.
      restored=$(docker volume create)
      docker run --rm -i -v "$volume:/source:ro" -v "$restored:/restore" --entrypoint bash "$image" \
        -euo pipefail -c '
          mkdir /tmp/archive
          python3 -I - | tar -C /tmp/archive -xpf -
          # Supervisor copies the extracted tree as root, losing original owners.
          python3 -I -c "import shutil; shutil.copytree(\"/tmp/archive/home\", \"/restore/home\", symlinks=True)"
          test "$(stat -c %u /restore/home/.t3/userdata/statev2.sqlite)" = 0
          cd /restore/home
          for path in .npm/_cacache .t3/caches/npm/10/_cacache .cache/pip \
            .cache/JetBrains/RemoteDev/dist .cache/JetBrains/IntelliJIdea2026.3/index \
            .cache/JetBrains/Toolbox/download/backend.tar.gz \
            .cache/JetBrains/IntelliJIdea2026.3/acp-agents .cache/JetBrains/Toolbox-CLI-dist \
            .local/share/JetBrains/Daemon/bundles .local/share/JetBrains/Toolbox/apps/intellij-idea; do
            test ! -e "$path"
          done
          for path in .local/share/JetBrains/Daemon/data .local/share/JetBrains/IntelliJIdea2026.3 \
            .local/share/JetBrains/Toolbox/channels; do
            test -s "$path/probe"
          done
          test -s .cache/JetBrains/IntelliJIdea2026.3/LocalHistory/probe
          test -s .cache/JetBrains/Toolbox/download/probe
          diff -qr --no-dereference /source/home/.t3/userdata /restore/home/.t3/userdata
        ' < backup.py
      docker volume rm "$volume" >/dev/null
      volume=$restored
      restored=
    fi
  done
  cleanup
done
