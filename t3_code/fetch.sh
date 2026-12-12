#!/bin/sh
set -eu
fetch() {
    curl -fsSL --retry 4 -o /tmp/download "$1"
    echo "$2  /tmp/download" | sha256sum -c -
}
t3=0.1.16
arch=$(dpkg --print-architecture)
case "$arch" in
    amd64)
        t3_arch=x64
        t3_digest=f1ba7ef3a640126cfdffd328e2ddbc3d634aa251189889f10b2242a481d413ca
        cloudflared_digest=55a73f40dfac9bee4a3bde83d8e8ff9364ba35816c4921adca949dc4fb9ba3ef
        ;;
    arm64)
        t3_arch=arm64
        t3_digest=44663d582c950774ef9fb1507349d96102dd3e71f5b728a88e20acf67b447c04
        cloudflared_digest=113022beb797eb4bb1fa4a32f451aac7ea013dbfad1a55ee22b59c424bf2d373
        ;;
    *) echo "Unsupported architecture: $arch" >&2; exit 1 ;;
esac
mkdir -p /opt/seed/t3
fetch "https://github.com/pingdotgg/t3code/releases/download/v$t3/t3-$t3-linux-$t3_arch.tar.gz" "$t3_digest"
tar xzf /tmp/download -C /opt/seed/t3 --strip-components=1
echo "$t3" > /opt/seed/t3/.install-complete
/opt/seed/t3/t3 --version | grep -F "$t3"
fetch "https://github.com/cloudflare/cloudflared/releases/download/2026.12.0/cloudflared-linux-$arch" "$cloudflared_digest"
install -m755 /tmp/download /usr/local/bin/cloudflared
cloudflared --version
