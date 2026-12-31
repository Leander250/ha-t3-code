# T3 Code for Home Assistant

Run [T3 Code](https://t3.codes/) on a 64-bit x86 (amd64) or ARM (aarch64) Home Assistant OS machine. Start a thread in that environment from your desktop, then shut the desktop down. The server and its projects stay on the Home Assistant machine. A job that needs input or approval will wait for you.

This unofficial community app includes T3 Code, Git, GitHub CLI, Node.js, Python, a C/C++ toolchain and the T3 Connect relay client. The image ships without coding agents. Install only the providers you use.

[Deutsche Anleitung](t3_code/DOCS.de.md)

## Install

[Add the repository to Home Assistant](https://my.home-assistant.io/redirect/supervisor_addon_repo/?repository_url=https%3A%2F%2Fgithub.com%2FLeander250%2Fha-t3-code), or add `https://github.com/Leander250/ha-t3-code` under **Settings → Apps → Install app → ⋮ → Repositories**.

Install **T3 Code**, keep Protection mode enabled, start the app and choose **Open Web UI**. Link your T3 account, then open **Settings → Providers** in T3 Code and select the Home Assistant environment. Install and sign in to [Codex](https://t3.codes/docs/providers-codex), [Claude Code](https://t3.codes/docs/providers-claude), [Google Antigravity](https://t3.codes/docs/providers-antigravity) or another supported provider. Follow the [setup guide](t3_code/DOCS.md) to open your first project.

**Upgrading from 0.4.0 or earlier?** The app no longer updates the old Codex terminal shortcut. See the [upgrade notes](t3_code/DOCS.md#upgrading-from-040-or-earlier).

## How it works

Open the [dashboard](t3_code/DOCS.md#dashboard) through Home Assistant ingress to check resource usage, connections, GitHub sign-in and SSH settings. By default T3 listens on loopback inside the container. T3 Connect makes the environment accessible to signed-in clients through an outbound managed tunnel. Opt in to [LAN access](t3_code/DOCS.md#direct-access-over-lan-or-tailscale) to pair clients directly over your network or Tailscale. [Key-only SSH and SFTP](t3_code/DOCS.md#open-a-remote-project-from-windows) use port 2222 by default. The SSH server stays off until you supply a public key. The app requests no HA API, host network or Docker socket.

[Home Assistant file access](t3_code/DOCS.md#home-assistant-file-access) starts off. Choose read-only access or allow agents to apply changes to individual top-level YAML files, selected folders or the full supported configuration. Supervisor mounts a private writable directory. T3 and SSH users work on copies and can submit files only in a write mode. Keep Protection mode on.

[Resource controls and optional monitoring](t3_code/DOCS.md#resource-controls) let you restrict T3 CPU affinity, stop T3 on sustained memory pressure and configure Home Assistant sensors and notifications. For limited configuration access, use the [filtered snapshot](t3_code/DOCS.md#home-assistant-file-access).

Use trusted projects and accounts. Agents can read workspace credentials and access network services. Builds share CPU, memory and storage with Home Assistant. For unattended work, check the [Codex sandbox limitation](t3_code/DOCS.md#before-leaving-a-job-unattended) and test your permission settings first.

## Development

Use Node.js 24, Python 3.11 or later, Docker with Linux containers and Bash. On ARM64 use `linux/arm64` in the build command.

```sh
node --test tests/*.test.mjs
python3 -B tests/config_access.py
docker build --platform linux/amd64 -t ha-t3-dev t3_code
bash tests/smoke.sh
bash tests/ssh.sh ha-t3-dev ghcr.io/leander250/ha-t3-code:1.0.0
bash tests/ha-config.sh
```

The smoke test uses a disposable, unlinked server. It checks managed mode, local binding, CLI availability, ingress rejection, project creation, persistence and the LAN access switch. The SSH test checks login, SFTP, loopback forwarding, rejected keys and persistence across container replacement. Pass the new image and old image as arguments to test an upgrade. A real T3 account is required for end-to-end remote access.

The configuration test uses sample files and an isolated Docker network (`172.30.32.0/29`) to check ingress status, SSH, read-only enforcement, scoped writes, conflicts and revocation after restart.

Before release, run `bash tests/providers.sh` with internet access. This downloads Codex, Claude Code and Google Antigravity through T3's provider installer in separate disposable containers and checks discovery after container replacement. It uses short-lived local sessions only in those containers. Sign-in and a real thread still require a provider account.

The Codex test restores a cold archive into a fresh volume using the cache exclusions from the manifest. It verifies project files, identity, T3 history, provider discovery and IntelliJ Local History. Verify Supervisor backup behavior separately on the test app.

The weekly **Check bundled dependencies** workflow compares T3 and cloudflared pins with stable releases and the Docker base with the latest Node LTS major. Run `node .github/check-dependencies.mjs` for the same read-only report. Review compatibility before changing a major version.

When releasing, refresh stable versions and SHA-256 values for both platforms in [fetch.sh](t3_code/fetch.sh), verify the managed layout and launcher protocol, update the app version and changelog, and push the matching `vX.Y.Z` tag separately after the branch. GitHub Actions tests each platform on a native runner. CI takes the first earlier stable version in the changelog and tests upgrades on both architectures. Pull requests run the same tests, including the provider and restore test. They also fail if an app change keeps its old version or the top changelog entry does not match it. Keep a pull request with a beta version in draft, because marking it ready requires a release version. The tag workflow refuses to replace existing GHCR tags, runs provider tests and publishes one multi-architecture image to GHCR. It then verifies anonymous pulls for both platforms and creates the GitHub Release from the changelog entry.

The wrapper uses the [MIT license](LICENSE). T3 Code, cloudflared and the other packaged tools retain their own licenses.
