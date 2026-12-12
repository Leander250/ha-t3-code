# T3 Code

This app is a separate Linux environment for amd64 Home Assistant OS hosts. Your desktop projects and credentials stay on your desktop until you choose to transfer or clone a project.

## Connect your desktop

1. Start the app with **Protection mode** enabled. Enable **Start on boot** for overnight use. Open **Web UI** as a Home Assistant administrator.
2. Select **Link T3 account**. Open the approval page, check the code, and approve with the account you use in T3 Code. Only approve requests you initiated. The account gains control of this coding environment.
3. In T3 Code on your desktop, sign in to that account and select the new machine under **Settings → Environments**. Rename it to something recognizable. Consider enabling device approval under **Sharing & access**.
4. Add a project at `/data/home/projects` on that machine and open its terminal. Run the following commands there.

```sh
codex login --device-auth
gh auth login --web --git-protocol https
gh auth setup-git
```

For [Codex device sign-in](https://developers.openai.com/codex/auth/), you may need to enable device codes in your ChatGPT security settings. GitHub sign-in is optional for public projects. Keep codes private. No tokens belong in Home Assistant options.

## Run a project

Clone the project in that terminal. Substitute the repository name you want.

```sh
cd /data/home/projects
gh repo clone OWNER/REPOSITORY
```

Add the cloned folder as its own project on the new machine. Start a small thread there, close the desktop, then reconnect and check its result. Existing Windows threads keep running on Windows unless you move them. Check for pending approvals before leaving the machine unattended.

## Before leaving a job unattended

Try a small edit and test run with your chosen permissions first. On Home Assistant OS, the nested Codex shell sandbox can fail before the command starts with `bwrap: Failed to make / slave: Permission denied`.

In a live test with T3 Code 0.1.16 and Codex 0.177.3, the same command worked in Auto mode after Codex requested approval to run outside its inner sandbox. The command still ran as the app’s non-root user with HA Protection mode enabled. It could access that user’s other files, including credentials. Review the requested command and approve only work you trust.

A retry can need your input or be declined. Even in Auto mode, a job can wait overnight for a decision. Keep Protection mode on. If a project requires nested sandbox isolation, use a host that supports it.

## Updates and storage

Use the desktop [Update controls](https://t3.codes/docs/updating) for the remote server and Codex provider. The app uses T3’s managed launcher and provider installation directories. It does not install systemd services. The setup page reports installed versions and may take 30 seconds to refresh.

Home Assistant updates the container and its remaining tools. On startup, the bundled releases initialize empty storage and replace older stable selections. Newer installed selections are kept. The launcher and managed directory layout are internal T3 interfaces that could change in a future release.

The private home at `/data/home` includes projects, provider logins, T3 history and downloaded runtimes. Protect backups like credentials and allow space for repositories and build artifacts. Push important commits separately. Removing the app can remove all local data.

## Connection and recovery

- **Unlinked** means the local server is ready for account setup. If approval expires, start a new sign-in.
- **Connecting** means the link exists while T3 checks the tunnel. Check outbound connectivity, the account’s host limit and [T3 Connect troubleshooting](https://t3.codes/docs/remote-access). No router port forwarding is required.
- To disconnect, choose **Unlink and sign out**. Check your T3 account for any remaining registration. This leaves projects and independent provider credentials intact. Run `codex logout` and `gh auth logout` in the remote terminal first if you also want to remove those logins.
- If the server stops, check free disk space and restart this app. An app restart can interrupt work. Before a major change, save project work and back up the app. Avoid forcing an older T3 binary onto a newer database.
- If a provider reports a sandbox limitation, keep Protection mode on. Review the thread’s permission requirements and use a separate machine for work requiring host privileges.

This app shares host resources and can reach network services. It has no Home Assistant configuration mount, Docker socket, host SSH service or HA API permission.
