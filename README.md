# T3 Code for Home Assistant

Run [T3 Code](https://t3.codes/) on an amd64 Home Assistant OS machine. Start a thread in that environment from your desktop, then shut the desktop down. The server and its projects stay on the Home Assistant machine. A job that needs input or approval will wait for you.

This is an unofficial community app. It includes T3 Code, Codex, Git, GitHub CLI, Node.js, Python, a C/C++ toolchain and the T3 Connect relay client.

## Install

[Add the repository to Home Assistant](https://my.home-assistant.io/redirect/supervisor_addon_repo/?repository_url=https%3A%2F%2Fgithub.com%2FLeander250%2Fha-t3-code), or add `https://github.com/Leander250/ha-t3-code` under **Settings → Apps → Install app → ⋮ → Repositories**.

Install **T3 Code**, keep Protection mode enabled, start the app and choose **Open Web UI**. Follow the [setup guide](t3_code/DOCS.md) to link T3 Connect, sign in to Codex and clone a project.

## How it works

Open the [dashboard](t3_code/DOCS.md#dashboard) through Home Assistant ingress to check resource usage, connections, provider sign-ins and SSH settings. T3 listens on loopback inside the container. T3 Connect makes the environment accessible to signed-in clients through an outbound managed tunnel. [Key-only SSH and SFTP](t3_code/DOCS.md#open-a-remote-project-from-windows) use port 2222 by default. The SSH server stays off until you supply a public key. The app requests no HA API, host network or Docker socket.

[Read-only access to Home Assistant files](t3_code/DOCS.md#read-home-assistant-configuration-files) is off by default. Supervisor always mounts the configuration folder read-only. The app blocks the coding user from opening it until you enable access and restart the app. Protection mode stays on.

Use trusted projects and accounts. Agents can read workspace credentials and access network services. Builds share CPU, memory and storage with Home Assistant. For unattended work, check the [Codex sandbox limitation](t3_code/DOCS.md#before-leaving-a-job-unattended) and test your permission settings first.

## Development

Use Node.js 24, Docker with Linux amd64 containers and Bash.

```sh
node --test tests/*.test.mjs
docker build --platform linux/amd64 -t ha-t3-dev t3_code
bash tests/smoke.sh
bash tests/ssh.sh
bash tests/ha-config.sh
```

The smoke test uses a disposable, unlinked server. It checks managed mode, local binding, CLI availability, ingress rejection, project creation and persistence. The SSH test checks login, SFTP, loopback forwarding, rejected keys and persistence across container replacement. Pass the new image and old image as arguments to test an upgrade. A real T3 account is required for end-to-end remote access.

The configuration test uses sample files and an isolated Docker network (`172.30.32.0/29`) to check ingress status, SSH, read-only enforcement and revocation after restart.

When releasing, refresh stable versions and SHA-256 values in [fetch.sh](t3_code/fetch.sh), verify the managed layout and launcher protocol, update the app version and changelog, and push the matching `vX.Y.Z` tag separately after the branch. GitHub Actions tests the image before publishing it to GHCR. Verify anonymous pulls before announcing a release.

The wrapper uses the [MIT license](LICENSE). T3 Code, Codex, cloudflared and the other packaged tools retain their own licenses.
