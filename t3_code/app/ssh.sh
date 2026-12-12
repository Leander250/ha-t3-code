#!/bin/sh
set -eu
umask 077
[ -f /data/options.json ] || exit 0
install -d -m 755 /run/sshd /run/ha-t3
keys=/run/ha-t3/authorized_keys
# Accept plain public keys only. Drop comments and disallow SSH key options.
jq -er '
  (.ssh_authorized_keys // []) |
  if type != "array" then error("Expected a list of SSH public keys") else . end |
  map(if type == "string" and test("^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh.com|sk-ecdsa-sha2-nistp256@openssh.com) [A-Za-z0-9+/]+=*( [^\\r\\n]*)?\\z")
      then split(" ")[0:2] | join(" ")
      else error("Invalid SSH public key") end) | join("\n")
' /data/options.json > "$keys"
grep -q . "$keys" || exit 0
while IFS= read -r key; do
    printf '%s\n' "$key" | ssh-keygen -lf - >/dev/null
done < "$keys"
chmod 644 "$keys"

install -d -m 700 /data/ssh
host=/data/ssh/ssh_host_ed25519_key
if [ ! -f "$host" ]; then
    ssh-keygen -q -t ed25519 -N '' -C ha-t3 -f "$host"
fi
/usr/sbin/sshd -t -f /opt/app/sshd_config
# Allow the dashboard to check the daemon PID without access to private keys.
umask 022
/usr/sbin/sshd -f /opt/app/sshd_config
fingerprint=$(ssh-keygen -lf "$host" | awk '{print $2}')
printf 'SSH enabled for coder. ED25519 host fingerprint: %s\n' "$fingerprint" >&2
printf '%s %s\n' "$(wc -l < "$keys")" "$fingerprint"
