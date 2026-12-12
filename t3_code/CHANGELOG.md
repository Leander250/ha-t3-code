# Changelog

## 0.3.0

- Add **Read Home Assistant configuration files** in the app configuration. Access for T3, agents and SSH/SFTP starts off. Enable it and restart the app to read `/ha/config` with Protection mode on.
- Supervisor mounts the folder read-only even when access is off. The app restricts its parent directory and displays the active access state in the Web UI.

## 0.2.0

- Add SSH and SFTP on port 2222 for the non-root workspace user. Configure public keys to activate the server.
- Preserve the SSH host key across image upgrades and support local forwarding for T3 and remote editors.
- Bundle Codex 0.177.4.

## 0.1.1

First packaged amd64 release. Includes T3 Code 0.1.16, Codex 0.177.3, the T3 Connect setup page and persistent managed runtimes.

## 0.1.0

Initial container build and local validation.
