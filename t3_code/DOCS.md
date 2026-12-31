# T3 Code

[Deutsche Anleitung](DOCS.de.md)

This app is a separate Linux environment for 64-bit x86 (amd64) and 64-bit ARM (aarch64) Home Assistant OS hosts. Home Assistant selects the matching image automatically. Your desktop projects and credentials stay on your desktop until you choose to transfer or clone a project.

## Connect your desktop

Start the app with **Protection mode** enabled. Enable **Start on boot** for overnight use. Open **Web UI** as a Home Assistant administrator.

1. Select **Link T3 account**. Open the approval page, check the code, and approve with the account you use in T3 Code. Only approve requests you initiated. The account gains control of this coding environment.
2. In T3 Code on your desktop, sign in to that account and select the new machine under **Settings → Environments**. Rename it to something recognizable. Consider enabling device approval under **Sharing & access**.
3. Open **Settings → Providers** in T3 Code. Select the **Home Assistant environment** so T3 installs the agent on that machine. Choose a provider, enable it if needed and follow the install and sign-in prompts. You need one ready provider to start a thread.
4. Add a project at `/data/home/projects` on that machine and open its terminal. [Clone a repository](#run-a-project) or open an existing project.

## Direct access over LAN or Tailscale

By default T3 is only reachable inside the app, and remote clients use T3 Connect. **LAN access** lets clients connect to your Home Assistant host instead. It starts off.

1. In the app’s **Configuration**, turn on **LAN access**. Under **Network**, set a host port for `3773/tcp`, for example `3773`. Save and restart the app when it is idle.
2. Run `t3 pair --base-dir /data/home/.t3` in a terminal of this environment, using your existing connection or SSH. The pairing link works once and expires after five minutes.
3. The printed link contains the app’s internal address. Replace its host and port with your Home Assistant address and the host port, for example `http://homeassistant.local:3773/pair#token=…`. Open it in a browser, or paste it when adding an environment in the T3 Code desktop or mobile app. `app.t3.codes` cannot use this plain HTTP address.
4. Check that the direct connection works before you unlink T3 Connect.

For access away from home, run Tailscale on the Home Assistant host and your computer, keep it connected, and use the host’s Tailscale name or address in the link. No router port forwarding is needed. Do not forward this port to the internet.

The connection is plain HTTP. Tailscale encrypts it in transit, but your home network does not. Turn this on only for a trusted network and keep pairing links private. While it is on, other apps on the Home Assistant host can also reach the T3 sign-in page. A paired client has full control of this environment. Revoke clients under **Settings → Sharing & access** in T3 Code. Turning the setting off and restarting stops direct connections but keeps paired sessions.

## Choose a provider

The app starts without any agents. Each first installation needs internet access and free space on the Home Assistant host. T3 handles provider sign-in and shows the available models.

- [Codex](https://t3.codes/docs/providers-codex) can show a device code for remote sign-in. You may need to enable device codes in your ChatGPT security settings.
- [Claude Code](https://t3.codes/docs/providers-claude) opens Anthropic's sign-in page. If the browser gives you a code, paste it back into T3.
- [Google Antigravity](https://t3.codes/docs/providers-antigravity) uses a separate T3 sign-in from your terminal or IDE. If T3 needs its managed runtime, allow at least 1.25 GiB of free space.

T3 also supports [other providers](https://t3.codes/docs/install#providers) and [ACP agents](https://t3.codes/docs/providers-acp). Some require manual installation in the remote terminal. The app includes `/data/home/.local/bin` on the executable search path. Keep codes private. No tokens belong in Home Assistant options.

### Optional GitHub sign-in

For private GitHub repositories, run these commands in the remote terminal.

```sh
gh auth login --web --git-protocol https
gh auth setup-git
```

For public repositories you can use `git clone` with an HTTPS URL without signing in.

## Dashboard

Choose **Open Web UI** in Home Assistant. The dashboard uses the same admin-only ingress as setup. It follows your browser language. Use **Deutsch** or **English** at the bottom to switch. Hidden tabs stop polling. After a minute without interaction, the page polls every 15 seconds. Active connection attempts get faster updates. The app keeps checking the server even when the dashboard is closed.

- **Connection history since app start** shows the last successful T3 Connect check, the last observed disconnect and counts of disconnects and launcher restarts. Signing out counts as a disconnect. An unavailable status check alone does not. App restarts clear this in-memory history.

- **Local T3 server** checks the loopback HTTP server every 10 seconds, with a three-second timeout. Three consecutive failures show **Unresponsive**, even if the launcher is running. Slow checks alone never restart a job. **Restart T3** stops the launcher and server, resets retries and checks the runtime again. It can interrupt active jobs and disconnect clients. SSH and ingress stay up.
- Before a dashboard restart, the app checks T3's local database in read-only mode. It counts distinct threads with queued, preparing, starting, running or waiting work. The count is a snapshot. Jobs can start after the check. If the server is unhealthy or the database format changes, the dashboard warns you that it could not check. Supervisor restarts and memory stops do not ask for confirmation.
- **Recent events since app start** lists up to 20 timestamped events, newest first. It covers launcher failures, runtime repairs, memory stops, an unresponsive server and connection interruptions. Restarting T3 keeps this history. Restarting the app clears it.
- Open **Diagnostics** and choose **Copy diagnostics** to share versions, architecture, launcher retries, local and Connect status, and resource totals. The report excludes sign-in details, host names, fingerprints, paths and logs.
- **Resources** shows usage for the entire app. Each busy logical CPU counts as 100%. App memory includes file cache. Anonymous memory shows what counts toward a memory stop, including the percentage used when a threshold is set. Free disk reflects the filesystem shared with HA. A warning appears below 2 GiB free. Storage estimates cover projects (`~/projects`), T3 runtimes (`~/.t3/runtime`), known provider installations and common caches. Custom install paths, worktrees, conversations and other files can use additional space. The scan runs at most once every five minutes while the page is open. A dash means a sample is pending or unavailable.
- **AI providers** links to setup guides. Check versions and sign-ins under **Settings → Providers** in T3 Code.
- **T3 Connect** shows the last check and a troubleshooting hint when T3 reports a known failure. Use **Refresh status** to request a new check immediately. The countdown shows the remaining time in the app’s 15-minute sign-in window. **Cancel sign-in** stops the pending local request. If you already approved it, check the refreshed status and use **Unlink and sign out** if needed. SSH works independently.
- **SSH & SFTP** shows the public host fingerprint and number of accepted keys. Enter your LAN address and mapped host port under **Desktop SSH configuration** to copy a client entry. These fields only edit the example.
- **First project** includes a collapsible **GitHub.com** section with copyable commands. The dashboard checks `gh auth status --hostname github.com` every minute while open. GitHub CLI may contact GitHub.com. **Unverified** means the CLI could not confirm the state.

## Resource controls

In **Configuration**, leave both values at zero for the default behavior. Restart the app after changing options.

- **CPU cores for T3** sets Linux CPU affinity for the launcher and its children. For example, 2 uses the first two assigned logical CPUs. SSH, ingress and the host can use other cores. This is inherited affinity, not a hard container quota. Programs can change their affinity.
- **Stop T3 at memory threshold (MiB)** accepts 512 MiB or more. Values below 512 disable the stop. The app samples cgroup v2 anonymous memory every five seconds, excluding the file cache. After three consecutive readings at or above the threshold, the launcher stops. This can interrupt jobs. Free memory and choose **Restart T3**. The dashboard's total includes file cache, so it can be higher. A sudden spike can exceed the threshold before the check runs. SSH sessions contribute to usage and stay open.

## Optional Home Assistant monitoring

1. Generate a dedicated random key, for example with `openssl rand -hex 32`. Set **Optional metrics key** to that value and restart the app. A blank or invalid key disables the endpoint. Use 32–128 ASCII letters, digits, underscores or hyphens. Never reuse an account credential.
2. Add the same value as `t3_metrics_key` in Home Assistant's `secrets.yaml`. Copy [the package](../examples/t3_code.yaml) into your [packages directory](https://www.home-assistant.io/docs/configuration/packages/). Check its hostname against the app slug with underscores replaced by hyphens. For T3 Code Test use `local-t3-code-test`. Use one copy and adjust the entity IDs if there are name conflicts.
3. Check Home Assistant's configuration, then restart Home Assistant to load the package. Verify the T3 Code sensors under **Developer Tools → States**. The package checks every 30 seconds. After five minutes of a problem or unavailable metrics it creates one persistent notification. Recovery clears it. An intentionally unlinked workspace is normal.
4. To disable, remove the package and restart Home Assistant, then clear the app key and restart the app.

To upgrade an existing package, merge the two new sensor entries into the existing sensor list, preserve your hostname and secret reference, and repeat step 3. Active threads includes queued and waiting work. A failed count is unknown. The anonymous memory sensor uses MiB.

Internal HTTP serves aggregate connection, server, launcher, active thread count, CPU, memory and free disk values. Monitoring skips directory size scans. Thread IDs, titles and messages stay private. Keep port 8099 private. The key authenticates this endpoint only. No HA administrator token is needed.

## Run a project

After signing in to GitHub, clone the project in that terminal. Substitute the repository name you want.

```sh
cd /data/home/projects
gh repo clone OWNER/REPOSITORY
```

Add the cloned folder as its own project on the new machine. Start a small thread there, close the desktop, then reconnect and check its result. Existing Windows threads keep running on Windows unless you move them. Check for pending approvals before leaving the machine unattended.

## Open a remote project from Windows

SSH and SFTP use the same `coder` account and project files as T3. The default host port is **2222**. The server starts only when a valid list of public keys is configured. Keep the port on a trusted network. A key grants shell access to all projects and credentials in this app.

1. In the app’s **Configuration**, add your OpenSSH **public** key to **SSH public keys**. Use one line per key from a `.pub` file. Leave the private key on your computer. Save and restart the app when it is idle.
2. Find the ED25519 host fingerprint in the app log or under **SSH & SFTP**. In `%USERPROFILE%\\.ssh\\config`, add an alias with your HA address and key path. This matters because T3 passes the alias to IntelliJ without a separate port.

```sshconfig
Host ha-t3
    HostName homeassistant.local
    User coder
    Port 2222
    IdentityFile ~/.ssh/id_ed25519
    IdentitiesOnly yes
```

3. Run `ssh ha-t3` from Windows. Check the fingerprint against the HA app log before accepting it. Run `ls ~/projects` to check your files, then `exit`. You can also use `sftp ha-t3`.
4. In T3 Desktop, open **Settings → Environments → List**. Expand **Routes** for the existing HA environment and select **Add route → SSH**. Enter `ha-t3` as the host. Leave username and port blank to use your SSH config. Keep T3 Connect for access away from home.
5. Choose **Open in IntelliJ IDEA** on a remote project. T3 hands the alias and remote project path to JetBrains Gateway. This can install an IDE backend in the app and use additional RAM and disk. SFTP works independently.

The host key persists under `/data/ssh`. To revoke a key, remove it in HA and restart the app. Clear the list to stop SSH entirely. A separate Home Assistant SSH app connects to a different container.

## Home Assistant file access

**Upgrade from 1.0.0 or earlier.** The default `automatic` mode preserves the previous off or read-only setting. The old `homeassistant_config_access` switch only affects this mode. Full read access shows a filtered copy refreshed at startup and on request. Git metadata and unsupported files stay excluded. Supervisor mounts the live directory writable behind a root-only directory even when access is off. The local file service accepts refresh requests in read-only mode and allows changes to HA only in write modes. Keep Protection mode enabled.

1. Back up your HA configuration before enabling writes. In **Settings → Apps → T3 Code → Configuration**, choose **Home Assistant file access**.
2. For limited access, expand **Files and folders**. Under **Configuration files**, select any of `configuration.yaml`, `automations.yaml`, `scripts.yaml`, `scenes.yaml`, `groups.yaml` and `customize.yaml`. For example, choose `write-selected` and select just the first three to edit your configuration, automations and scripts. You can leave both folder lists empty.
3. Optionally select **Common configuration folders** such as `blueprints`, `custom_templates`, `packages`, `themes`, `dashboards`, `custom_components`, `esphome` or `www`. Enter other top-level names under **Custom configuration folders**. Use letters, digits, underscores, dots or hyphens and start with a letter, digit or underscore. Select existing items only. A missing file or folder blocks the selection.
4. Save and restart the **app** when no jobs are running. Check **Open Web UI → Home Assistant files**. Open the corresponding path as a project in T3.

| Mode | Files and folders | Working copy |
| --- | --- | --- |
| `automatic` | Optional | Off on a new install. Existing selections stay read-only, as does previous full read access. |
| `disabled` | Ignored | None |
| `read-only` | Optional | `/run/ha-selected` with a selection, otherwise `/ha/config` |
| `write-selected` | At least one file or folder | `/run/ha-selected`, for example `/run/ha-selected/automations.yaml` |
| `write-all` | Saved for reuse, ignored in this mode | `/ha/config`, including all supported readable files |
| `write-full` | Saved for reuse, ignored in this mode | `/ha/config`, with scripts, dotfiles and read-only log snapshots |

**Use write-full only with trusted agents and SSH users.** Everyone with access can read plaintext credentials and change executable code. This mode copies readable regular files without an extension allowlist. It skips non-log files over 4 MiB, database names and sidecars, SQLite databases identified by their header, links, special files, `.git`, `.storage`, `.cloud`, `.ssh`, Python bytecode cache directories and HA version and lock files. Enable the separate Git option below for repository detection. The original `AGENTS.md` stays in the copy. Read the additional instructions in `/ha/AGENTS.md` if your agent does not load parent instructions.

Run `ha-config refresh` for current file logs. The copy includes the last 16 MiB of each `.log` file, rotations such as `.log.1` and `.log.old`, and `OZW_Log.txt`. The service rejects log writes. Check timestamps. On Home Assistant OS use **Settings → System → Logs** for current Core messages and **History** for light and motion changes. Avoid sharing logs containing secrets.

**Upgrading with saved folder lists.** Earlier selections can still appear as **Previous common folders** or **Previous custom folders**. They count alongside the new choices. Move those entries into **Files and folders** and clear the previous lists before using `write-all` or `write-full`. This keeps configurations that were previously blocked from gaining access during an upgrade.

**Every agent and SSH user shares these permissions.** SFTP edits affect the working copy. A write grant can change HA behavior, including what automations execute. The all-folder modes can expose secrets. Selective access excludes `secrets.yaml`, hidden paths such as `.storage` and common secret filenames. Inline credentials and personal information may still be present. Only allow trusted projects and users.

### Native Git in the Home Assistant project

Choose `write-full`, enable **Git for the Home Assistant project** and restart the app. This option starts off. Sign in as the T3 user first. For GitHub, run `gh auth login` and `gh auth setup-git` if needed. Set your commit name and email with Git. Check the dashboard and reopen `/ha/config`. Leave automatic pulls off.

The live configuration must have a regular `.git` directory, a named branch, an HTTPS `origin` and all tracked files available in the snapshot. The app removes credentials from the URL, clones the remote branch without checking out files, then attaches its own index to the snapshot. It never imports live hooks, credentials, local commits or the live index. Later starts fetch without merging. If the remote is unavailable, an existing local repository can still be used. Git data and IntelliJ settings persist under `/data/home/.ha-git` even after access is disabled. Everyone with workspace access can read that history.

Check `git status` and `git fetch` before editing. Stop on divergence or unexpected differences. Run `ha-config refresh`, edit, run `ha-config apply FILE` for each change and review the staged diff. Use ordinary Git to commit and push. A local pre-commit hook rejects staged contents that differ from the live version. A user can bypass this hook. Stage tracked files with `git add -- FILE`, including files in subdirectories. New files are ignored by default. Only use `git add -f -- FILE` for individually reviewed new files. Never commit credentials or logs.

Pushing leaves the original checkout's branch and index unchanged. Coordinate other pushers such as nightly backups before pushing. Avoid checkout, pull and reset operations that would overwrite the snapshot. IntelliJ's `.idea` directory is excluded from live file access.

### How agents refresh and apply files

Open `/ha/config`, `/run/ha-selected` or one of its selected folders as the project. Except in `write-full`, the app creates an `AGENTS.md` instruction file in the project root and each selected top-level folder. Codex reads project instructions when starting a session. Start a new thread in one of those directories after upgrading. A thread in an unrelated repository or a provider that ignores `AGENTS.md` may need an explicit request. No skill installation is required.

1. Before planning a change, the agent runs `ha-config refresh` and checks for **Refreshed**. This updates the shared working copy from the files and folders approved at startup. Folder refreshes include new and removed files. Individually selected top-level files must still exist. It also updates the versions used for conflict checks. The command works in read-only mode and never writes to Home Assistant.
2. The agent reads the refreshed files. In write mode, it reviews each intended edit, runs `ha-config apply FILE` and checks for **Applied and verified**. The writer checks for external edits before replacing a file, preserves its owner, group and permissions, and verifies the saved bytes. It does not validate HA syntax, reload configuration or restart HA.

Refresh stops if it finds pending changes to eligible files, including additions or deletions. Avoid concurrent edits. On a conflict, have the agent preserve the draft outside the working copy before reconciling changes. **Restarting the app discards unapplied edits.** A change to folder permissions or access mode requires an app restart. Choose `disabled` and restart to revoke access. Copies in projects or conversations may remain.

Outside `write-full`, the working copy includes readable YAML, JSON, Jinja and Markdown files. Hidden paths, links, special files and the reserved `AGENTS.md` are excluded. For individually selected top-level files, the writer can replace only those exact files. Within approved folders it supports creating and replacing files in existing directories. When replacing a file, the writer preserves Samba's `user.DOSATTRIB` from the live file and verifies it before replacement. It refuses to delete files, create directories or replace files with special permission bits or any other extended attributes. Invalid selections, nested mounts or copies exceeding 4 MiB per file (16 MiB for read-only logs), 512 MiB total or 50,000 entries can block access. Check the app log and narrow the selection if needed. The app holds the copied files in memory while preparing and refreshing the copy, so leave that much memory free.

## Before leaving a job unattended

Try a small edit and test run with your chosen permissions first. On Home Assistant OS, the nested Codex shell sandbox can fail before the command starts with `bwrap: Failed to make / slave: Permission denied`.

In a live test with T3 Code 0.1.16 and Codex 0.177.3, the same command worked in Auto mode after Codex requested approval to run outside its inner sandbox. The command still ran as the app’s non-root user with HA Protection mode enabled. It could access that user’s other files, including credentials. Review the requested command and approve only work you trust.

Full access skips the Codex filesystem sandbox for ordinary commands. It leaves HA Protection mode in place, but the agent can run commands without approval as the app user. Only use it with trusted code.

A retry can need your input or be declined. Even in Auto mode, a job can wait overnight for a decision. Keep Protection mode on. If a project requires nested sandbox isolation, use a host that supports it.

## Updates and storage

Use T3's [update controls](https://t3.codes/docs/updating) for the remote server and supported provider installations. Follow the vendor's instructions for custom installations. The dashboard shows the app, active T3 and bundled T3 versions and may take 30 seconds to refresh.

Home Assistant updates the container and its remaining tools. On startup, the bundled T3 server initializes empty storage and replaces older stable server versions. Healthy newer installations and pending updates are kept. If the selected executable or install marker is missing, or the state is unreadable JSON, the app falls back to the bundle. Replaced files are saved with a `.damaged-…` suffix under `~/.t3/runtime` or its `versions` directory. If this recovers an older version, check compatibility with your data before resuming work. The launcher and managed directory layout are internal T3 interfaces that could change in a future release.

The private home at `/data/home` includes projects, provider logins, T3 history and downloaded runtimes. Protect backups like credentials and allow space for repositories and build artifacts. Push important commits separately. Removing the app can remove all local data.

### Back up and restore

Home Assistant backups omit these downloads and caches:

- The default npm and pip package caches and T3's npm package cache.
- IDEs installed by JetBrains Toolbox under `~/.local/share/JetBrains/Toolbox/apps`, including any files you added there.
- The default JetBrains Gateway backend downloads and Toolbox download archives.
- The Toolbox command-line tools, the `jetbrainsd` program, downloaded IDE agents and IntelliJ IDEA indexes.

After a restore, reinstall your IDE from JetBrains Toolbox or Gateway. This needs internet access, and the first connection can take longer while files download and indexes rebuild. Projects, thread history, provider installations and sign-ins, IDE settings, plugins you installed and IntelliJ IDEA Local History are included.

1. Save work, stop the app and create a Home Assistant backup including T3 Code under **Settings → System → Backups**. Store a copy and the backup emergency kit securely outside the host. Start the app again if needed.
2. Before restoring, back up any current data separately. Restore only the intended app from the backup. A restore replaces its current data. Use the same app slug and architecture.
3. Start the restored app. Check the environment identity, open a project, confirm thread history and verify provider discovery and sign-in. Compare the SSH fingerprint before connecting. Recheck access settings and refresh any selected files before allowing unattended jobs.

The first start after a restore can take longer. If Supervisor copied the workspace as root, the app repairs ownership under `/data/home` before SSH and T3 start. If an older version reports “Cannot prepare T3” after a restore, update the restored app to a version with this fix and start it again.

The automated restore test uses an offline data archive and a fresh Docker volume. It checks the complete T3 user data directory, identity, project file and Codex discovery. A live Supervisor restore and account authentication require separate verification.

Restore the app data on the same CPU architecture. A volume created on amd64 can contain a T3 executable that fails to launch on ARM64. For a move between architectures, start with a fresh app installation, transfer your projects separately and reinstall providers through T3 Code. Keep the original backup for history and credentials.

### Upgrading from 0.4.0 or earlier

Version 0.5.0 leaves installed providers, credentials and projects in place. The app stops maintaining the old `~/.local/bin/codex` shortcut. A later T3 update can leave that shortcut pointing to an older or removed version. Check **Settings → Providers** for the selected environment before reinstalling anything.

If you also use Codex in a terminal, the following commands refresh the shortcut only when it points into `~/.t3/tools/codex/<version>/bin/codex` and the active executable exists.

```sh
root="$HOME/.t3/tools/codex"
link="$HOME/.local/bin/codex"
case "$(readlink "$link")" in
  "$root"/*/bin/codex)
    version=$(jq -er '.version' "$root/active.json") &&
      test -x "$root/$version/bin/codex" &&
      ln -sfnT "$root/$version/bin/codex" "$link" ;;
esac
codex --version
```

This refreshes the terminal shortcut once. Repeat after a managed update if needed. Leave standalone installations alone.

## Connection and recovery

- **Unlinked** means the local server is ready for account setup. If approval expires, start a new sign-in.
- **Connecting** means the link exists while T3 checks the tunnel. Check outbound connectivity, the account’s host limit and [T3 Connect troubleshooting](https://t3.codes/docs/remote-access). No router port forwarding is required.
- To disconnect, choose **Unlink and sign out**. Check your T3 account for any remaining registration. This leaves projects and independent provider credentials intact. To remove those logins too, sign out of providers in T3 and run `gh auth logout` in the remote terminal before unlinking.
- If the launcher exits unexpectedly, the app retries after 5, 15 and 60 seconds. Five minutes of stable operation resets the retry count. A recovery can interrupt running work. If retries run out, check free disk space and the app log, then choose **Restart T3** on the dashboard. An app restart can interrupt work. Before a major change, save project work and back up the app. Avoid forcing an older T3 binary onto a newer database.
- If a provider reports a sandbox limitation, keep Protection mode on. Review the thread’s permission requirements and use a separate machine for work requiring host privileges.

This app shares host resources and can reach network services. It has no Docker socket, host SSH service or HA API permission.
