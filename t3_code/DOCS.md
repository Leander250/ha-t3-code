# T3 Code

[Deutsche Anleitung](DOCS.de.md)

This app is a separate Linux environment for 64-bit x86 (amd64) and 64-bit ARM (aarch64) Home Assistant OS hosts. Home Assistant selects the matching image automatically. Your desktop projects and credentials stay on your desktop until you choose to transfer or clone a project.

## Connect your desktop

Start the app with **Protection mode** enabled. Enable **Start on boot** for overnight use. Open **Web UI** as a Home Assistant administrator.

1. Select **Link T3 account**. Open the approval page, check the code, and approve with the account you use in T3 Code. Only approve requests you initiated. The account gains control of this coding environment.
2. In T3 Code on your desktop, sign in to that account and select the new machine under **Settings → Environments**. Rename it to something recognizable. Consider enabling device approval under **Sharing & access**.
3. Open **Settings → Providers** in T3 Code. Select the **Home Assistant environment** so T3 installs the agent on that machine. Choose a provider, enable it if needed and follow the install and sign-in prompts. You need one ready provider to start a thread.
4. Add a project at `/data/home/projects` on that machine and open its terminal. [Clone a repository](#run-a-project) or open an existing project.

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

## Read Home Assistant configuration files

For limited access, leave full access off and add **Selected configuration folders**, one top-level folder name per entry, such as `blueprints`. Restart the app to create or refresh a read-only copy at `/run/ha-selected`. A nonempty list takes precedence over full access and blocks the live tree. To revoke access, clear the list, keep full access off and restart. Previously copied files may persist in projects or conversations.

Only plain YAML, JSON, Jinja and Markdown files are included. Hidden paths, symbolic and hard links, files larger than 4 MiB and common secret filenames are blocked. A missing folder, excessive size (64 MiB total), too many entries (10,000) or an invalid name can make the snapshot unavailable. Review selected directories first. **Inline secrets and personal information can still be present.**

For full read-only access, leave the list empty and follow the steps below.

Access is off by default, including after an upgrade. Leave **Protection mode** on. This setting applies to every T3 project, agent and SSH/SFTP session in the app. Anyone with access can copy readable files, which may include `secrets.yaml`, tokens and other private data.

1. In **Settings → Apps → T3 Code → Configuration**, enable **Read Home Assistant configuration files** (`homeassistant_config_access`).
2. Save and restart **T3 Code** when no jobs are running. Choose **Open Web UI** and check **Home Assistant files** for the active setting.
3. In the remote T3 terminal, run `ls -l /ha/config/configuration.yaml`. Open `/ha/config` to inspect the live configuration. Keep edits and build outputs in a writable project under `/data/home/projects`.

To revoke access, turn the switch off, save and restart the app. Copies already made in projects or conversations remain there.

Supervisor mounts the configuration folder read-only on every start. With access off, only container root can traverse its parent directory. With access on, the non-root `coder` account can read files allowed by their existing permissions. The app never changes permissions on HA files. If the mount is missing, writable or inaccessible to `coder`, the app keeps access blocked and reports this in the Web UI and log.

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

Home Assistant backups omit the default npm and pip package caches, T3's npm package cache, JetBrains Toolbox download archives, the default JetBrains Gateway backend downloads, and IntelliJ IDEA indexes. The first install or IDE connection after a restore may download files or rebuild indexes. Projects, thread history, provider installations and sign-ins, and IntelliJ IDEA Local History are included.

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
