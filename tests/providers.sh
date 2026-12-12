#!/bin/bash
# Optional network test. Each provider gets a disposable, unlinked server.
set -euo pipefail
image=${1:-ha-t3-dev}
cd "$(dirname "$0")"
id= volume=
cleanup() {
  if [ -n "$id" ]; then docker rm -f "$id" >/dev/null; id=; fi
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
    docker stop "$id" >/dev/null
    docker rm "$id" >/dev/null
    id=
  done
  cleanup
done
