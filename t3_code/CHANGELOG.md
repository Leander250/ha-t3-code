# Changelog

## 1.2.0

- Add an opt-in **LAN access** setting to [connect directly over your local network or Tailscale](DOCS.md#direct-access-over-lan-or-tailscale), without T3 Connect. It is off by default, and port 3773 stays unpublished until you set a host port. The connection is plain HTTP, so only turn it on for a trusted network.
- Wait for Samba to release a file that another computer has open. This fixes Git setup failing with `BlockingIOError`, and the same error blocking Home Assistant file access.
- Release buffered files before retrying a Home Assistant scan after a file is replaced during startup or refresh.
- Bundle T3 Code 0.1.18 on amd64 and arm64.

## 1.2.0b2

- Wait for Samba to release a file that another computer has open. This fixes Git setup failing with `BlockingIOError`, and the same error blocking Home Assistant file access.

## 1.2.0b1

- Add an opt-in **LAN access** setting to [connect directly over your local network or Tailscale](DOCS.md#direct-access-over-lan-or-tailscale), without T3 Connect. It is off by default, and port 3773 stays unpublished until you set a host port.
- Bundle T3 Code 0.1.18 on amd64 and arm64.

## 1.1.2b1

- Release buffered files before retrying a Home Assistant scan after a file is replaced during startup or refresh.
- Bundle T3 Code 0.1.18 on amd64 and arm64.

## 1.1.1

- Make backups much smaller after using a JetBrains IDE. They now omit IDEs installed by JetBrains Toolbox, downloaded IDE agents and the Toolbox command-line tools. **After restoring, [reinstall the IDE](DOCS.md#back-up-and-restore).** IDE settings, plugins you installed and Local History stay in the backup.
- Allow a Home Assistant file copy of up to 512 MiB and 50,000 files and folders instead of 64 MiB and 10,000, so larger configurations no longer block file access. The app holds the files in memory while preparing and refreshing the copy.
- Retry the startup scan once if a file is replaced while it is read. Log the error type and failing step when file access or Git setup fails at startup.
- Bundle T3 Code 0.1.18 on amd64 and arm64.

## 1.1.1b3

- Allow up to 50,000 files and folders in the Home Assistant copy instead of 10,000.
- Retry the startup scan once if a file is replaced while it is read, as refresh already does.
- Log the error type and failing step when Home Assistant file access or Git setup fails at startup.

## 1.1.1b2

- Allow a Home Assistant file copy of up to 512 MiB instead of 64 MiB, so larger custom integrations no longer block file access. The app holds the files in memory while preparing and refreshing the copy. The limits of 4 MiB per file, 16 MiB per log and 10,000 entries are unchanged.

## 1.1.1b1

- Make backups much smaller after using a JetBrains IDE. They now omit IDEs installed by JetBrains Toolbox, downloaded IDE agents and the Toolbox command-line tools. **After restoring, [reinstall the IDE](DOCS.md#back-up-and-restore).** Settings, plugins you installed and Local History stay in the backup.
- Bundle T3 Code 0.1.18 on amd64 and arm64.

## 1.1.0

- **Upgrade from 1.0.0 or earlier.** Supervisor now mounts the live Home Assistant configuration writable behind a root-only directory. Existing access stays off or read-only. Full reads use a filtered copy. Restarting discards unapplied edits. Keep Protection mode enabled and [review access before upgrading](DOCS.md#home-assistant-file-access).
- Select individual top-level YAML files and folders. Agents can [refresh the copy and apply edits](DOCS.md#how-agents-refresh-and-apply-files) without restarting. The app checks for conflicts and verifies saved files.
- Opt in to `write-full` for scripts, dotfiles and [native Git in remote IDEs](DOCS.md#native-git-in-the-home-assistant-project). **All agents and SSH users in this mode can read credentials and change executable code.** Logs stay read-only and show the last 16 MiB per file. Databases remain excluded.
- Bundle T3 Code 0.1.17 on amd64 and arm64.

## 1.1.0b9

- Read the last 16 MiB of each log and rotated log in `write-full`. Logs stay read-only. The limits for other files (4 MiB each) and the whole copy (64 MiB) are unchanged.

## 1.1.0b8

- Retry the live scan once if a file is replaced between inspection and opening. When refresh fails, the CLI and app log now report the exception type, operation, sanitized relative path and OS error number when available.
- Stage tracked files in subdirectories with `git add -- FILE`. Existing projects using the original wildcard rule upgrade automatically. New files remain ignored by default.

## 1.1.0b7

- Bundle T3 Code 0.1.17 on amd64 and arm64.
- Enable [native Git](DOCS.md#native-git-in-the-home-assistant-project) with `write-full` to open `/ha/config` in T3 or a remote IDE. The app detects the live branch and HTTPS origin, strips embedded credentials and uses a separate persistent Git directory.
- Keep IntelliJ metadata local to the app. A pre-commit hook checks staged file contents against the verified Home Assistant snapshot.

## 1.1.0b6

- Choose [`write-full`](DOCS.md#home-assistant-file-access) to edit scripts, dotfiles and other project files. All agents and SSH users can access credentials and change executable code. Existing access modes keep their previous permissions.
- Read file logs and rotated logs with `ha-config refresh`. The app shows the last 4 MiB per log, blocks log writes and skips databases and their sidecars.
- Keep the original `AGENTS.md` in the expanded copy. The app supplies its instructions in `/ha/AGENTS.md`.

## 1.1.0b5

- Preserve Samba's `user.DOSATTRIB` when applying edits to files saved through a Windows share. Other extended attributes and special permission bits still prevent replacement.

## 1.1.0b4

- Select top-level YAML files individually or combine them with folders for read-only access or agent edits.
- Group the pickers under **Files and folders**. The new choices stay saved when switching to `write-all` and do not restrict that mode.
- Earlier folder lists remain active. [Move previous selections](DOCS.md#home-assistant-file-access) before switching to `write-all`.

## 1.1.0b3

- Let agents refresh approved files with `ha-config refresh` before editing, without restarting the app. Refresh checks for pending changes and works in read-only mode too.
- Add [project instructions](DOCS.md#how-agents-refresh-and-apply-files) for agents in the working copy and each selected folder. In write mode the agent also applies and verifies each intended edit.

## 1.1.0b2

- Select common Home Assistant folders from a menu. Existing custom selections remain active alongside the new choices. [Review folder access](DOCS.md#home-assistant-file-access) before enabling writes.

## 1.1.0b1

- Let agents apply reviewed edits to selected Home Assistant folders or across eligible configuration files. The app checks for conflicting edits and verifies saved contents.
- Show a write warning in the dashboard and block empty or invalid write selections.
- **Permission and behavior change.** Supervisor now mounts the configuration writable in a root-only location. Existing access stays off or read-only. Full reads now use a filtered startup copy. Restarting discards unapplied edits. Review the [upgrade and access instructions](DOCS.md#home-assistant-file-access) before updating.

## 1.0.0

- Check for unfinished threads before a dashboard restart. The confirmation warns when a count is unavailable.
- Show anonymous memory alongside total app memory and display the percentage of the configured stop threshold.
- Keep the 20 most recent recovery and connection events in memory until the app restarts.
- Skip project and cache size scans during background monitoring. The optional [Home Assistant package](../examples/t3_code.yaml) adds active thread and anonymous memory sensors.
- Reduce Home Assistant backup size by skipping npm and pip package caches, JetBrains IDE downloads, and IntelliJ IDEA indexes. These files are downloaded or rebuilt as needed after a restore. See [Back up and restore](DOCS.md#back-up-and-restore).
- Repair workspace ownership when a Home Assistant restore leaves private files owned by root. The first start after a restore can take longer on large workspaces.

Includes T3 Code 0.1.16 and cloudflared 2026.12.0. No new permissions or required configuration changes. Save work and [back up the app](DOCS.md#back-up-and-restore) before upgrading. Existing monitoring packages keep working. To add the two sensors, [update the optional package](DOCS.md#optional-home-assistant-monitoring).

## 0.8.0

- Restrict T3 to a chosen number of CPU cores and optionally stop it after sustained high memory use. A memory stop interrupts jobs and requires a manual T3 restart.
- Give agents a filtered, read-only snapshot of selected Home Assistant folders instead of full access. A selection overrides the full-access switch.
- Offer an opt-in metrics endpoint and a [Home Assistant package](../examples/t3_code.yaml) for sensors and persistent health notifications.
- Document and test restoring app data to a fresh volume, including projects, the history database and provider installations.
- Check stable T3, cloudflared and Node LTS versions weekly.

Includes T3 Code 0.1.16 and cloudflared 2026.12.0. All new options default to off. Back up the app and wait for active jobs to finish before upgrading. See the [setup guide](DOCS.md#resource-controls) before enabling the new options.

## 0.7.0

- Show app uptime, the last successful T3 Connect check, disconnects and launcher restarts since app startup.
- Estimate storage used by projects, T3 runtimes, providers and caches.
- Refresh connection status on demand, see the remaining sign-in time and cancel a pending sign-in.
- Pause dashboard requests in hidden tabs and slow them down when idle.
- Add a German dashboard, configuration descriptions and [German setup guide](DOCS.de.md).
- Test dashboard transitions, failed requests and cancellation without a real T3 account.

Includes T3 Code 0.1.16 and cloudflared 2026.12.0. No new permissions or configuration options. Back up the app and wait for active jobs to finish before upgrading.

## 0.6.0

- Let IntelliJ and other remote editors browse `/data` to open projects under `/data/home/projects`. The workspace user gets directory listing access only, and app options and SSH host keys remain private.
- Recover missing T3 executables, incomplete installs and corrupt runtime state on startup. Save damaged files and keep projects and credentials in place.
- Check local server health independently of T3 Connect. Restart T3 from the dashboard without restarting SSH. This can interrupt active jobs.
- Warn below 2 GiB of shared free space. Show app, bundled and active T3 versions and copy sanitized diagnostics.
- Test upgrades from the previous published image on both architectures and guard published image tags against reuse.

Includes T3 Code 0.1.16 and cloudflared 2026.12.0. No new permissions or configuration options. Back up the app and wait for active jobs to finish before upgrading. See [dashboard recovery controls](DOCS.md#dashboard).

## 0.5.0

- Add 64-bit ARM (aarch64) support alongside amd64. Home Assistant selects the matching image automatically.
- **Breaking change** — The image no longer includes Codex. The app stops creating and updating `~/.local/bin/codex`. Existing installations and credentials stay in place, but the old terminal shortcut can break after a provider update. See the [upgrade instructions](DOCS.md#upgrading-from-040-or-earlier).
- Install and sign in to Codex, Claude Code, Google Antigravity or another supported agent in T3 Code under **Settings → Providers**. Select the Home Assistant environment first.
- The dashboard links to provider setup guides. Check provider versions and sign-ins in T3 Code. GitHub status and optional sign-in commands remain on the dashboard.

Includes T3 Code 0.1.16 and cloudflared 2026.12.0. No new permissions or configuration options. Back up the app and wait for active jobs to finish before upgrading.

## 0.4.0

- Show SSH and SFTP status, authorized key count and the ED25519 fingerprint. Copy an SSH alias after entering the LAN host and port.
- Track app CPU, memory, available disk space and the size of the projects folder.
- Check Codex and GitHub.com sign-in without showing account names or tokens.
- Retry unexpected T3 launcher exits after 5, 15 and 60 seconds. Stop after repeated failures.
- Add an app store icon and logo.
- Explain common T3 Connect problems including DNS failures, tunnel startup and local server outages.
- Copy terminal commands individually. First-project instructions collapse when T3 Connect and Codex are ready.

Includes T3 Code 0.1.16, Codex 0.177.4 and cloudflared 2026.12.0. No new permissions or configuration options since 0.3.0. Wait for active jobs to finish before updating. If upgrading from 0.2.0, review the read-only configuration mount introduced in 0.3.0. Access remains off by default.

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
