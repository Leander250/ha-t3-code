#!/bin/sh
set -eu
fetch() {
    curl -fsSL --retry 4 -o /tmp/download "$1"
    echo "$2  /tmp/download" | sha256sum -c -
}
t3=0.1.16
codex=0.177.4
target=x86_64-unknown-linux-musl
digest=5723c51c71532ed4b14f842a1378b1662ec893164613f639aa61a6bdb13248e9
mkdir -p /opt/seed/t3 /opt/seed/codex
fetch "https://github.com/pingdotgg/t3code/releases/download/v$t3/t3-$t3-linux-x64.tar.gz" \
    f1ba7ef3a640126cfdffd328e2ddbc3d634aa251189889f10b2242a481d413ca
tar xzf /tmp/download -C /opt/seed/t3 --strip-components=1
echo "$t3" > /opt/seed/t3/.install-complete
/opt/seed/t3/t3 --version | grep -F "$t3"
fetch "https://github.com/openai/codex/releases/download/rust-v$codex/codex-package-$target.tar.gz" "$digest"
tar xzf /tmp/download -C /opt/seed/codex
printf '{"version":"%s","target":"%s","sha256":"%s"}\n' "$codex" "$target" "$digest" > /opt/seed/codex/.install-complete.json
/opt/seed/codex/bin/codex --version | grep -F "$codex"
fetch "https://github.com/cloudflare/cloudflared/releases/download/2026.12.0/cloudflared-linux-amd64" \
    55a73f40dfac9bee4a3bde83d8e8ff9364ba35816c4921adca949dc4fb9ba3ef
install -m755 /tmp/download /usr/local/bin/cloudflared
cloudflared --version
