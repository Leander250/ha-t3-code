# T3 Code for Home Assistant

## Commits

- Always commit the repository changes you make before handing back the task, unless the user explicitly asks you to leave them uncommitted.
- Split work into separate commits when the changes can be reviewed independently. Keep each change with its tests and keep every commit buildable.
- Review the staged diff and include new files. Keep unrelated work out of the commits.

## Pull requests

- Create a pull request against `main` for every new feature. Keep it in draft while the app version is a beta.

## Test deployments

- After every app change, give the build a new, unused prerelease version and deploy it to my Home Assistant instance for evaluation before publishing. Keep the version in the app configuration, dashboard and changelog in sync.
- Commit prerelease app changes on a development branch. Home Assistant reads `t3_code/config.yaml` from `main` for the public app store. Keep `t3_code/` on `main` at the published version until the release is authorized and ready to publish.
- Use the separate local **T3 Code Test** app (`local_t3_code_test`), its own data volume and no conflicting host ports. Preserve the stable app, its settings and its data. Back up an existing test installation before updating it.
- Stage the committed `t3_code/` files under the HA `local_apps/t3_code_test/` share. In the staged manifest only, use `name: T3 Code Test`, `slug: t3_code_test`, `stage: experimental`, `boot: manual` and `2222/tcp: null` under `ports`. Omit `image` so Supervisor builds from source. Use numbered beta versions like `0.8.0b1`. Copy the manifest last.
- Run the relevant checks, refresh the local app store, install or update the test app and verify its installed version, running state and dashboard health. Report the test version and where to open it. If deployment fails, explain the blocker and hold publication.
- Wait for my explicit release request after evaluation. A test deployment does not authorize a public release or an update of the stable installation.

## Releases

- Preserve all previous GitHub Releases, tags and published container images. Never delete or overwrite them, move a published tag or reuse a version.
- For every app release, check the latest stable upstream T3 Code release. Before testing, pin that runtime in `t3_code/fetch.sh` and verify the SHA-256 checksums for both amd64 and arm64. Record the bundled runtime version in the changelog.
- During upgrade testing, verify that T3 Code Test runs the expected server version and that T3 Desktop can connect over SSH.
- Update the version in `t3_code/config.yaml` and add a matching entry at the top of `t3_code/CHANGELOG.md`. Describe breaking changes and link to upgrade steps.
- Follow the development checks in `README.md`. Test upgrades from the previous image and run `bash tests/providers.sh` before publishing. Provider installation and updates belong to T3 Code. Keep provider binaries out of the image.
- Check the remote tags and GitHub Releases before publishing. Push the branch first, then push a new annotated `vX.Y.Z` tag for the same commit separately.
- The tag workflow tests both architectures and publishes the versioned GHCR image. Confirm it passed, including the anonymous pulls for both `linux/amd64` and `linux/arm64`.
- After publishing, the tag workflow verifies anonymous pulls and creates a separate GitHub Release from the matching changelog notes with versioned links. Do not create it by hand. Verify the new release and confirm earlier releases are still listed.
- Publishing and installing on a live Home Assistant host are separate operations. Only update the stable installation when requested. Test deployments follow the rules above.
