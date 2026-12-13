# T3 Code for Home Assistant

## Commits

- Always commit the repository changes you make before handing back the task, unless the user explicitly asks you to leave them uncommitted.
- Split work into separate commits when the changes can be reviewed independently. Keep each change with its tests and keep every commit buildable.
- Review the staged diff and include new files. Keep unrelated work out of the commits.

## Releases

- Preserve all previous GitHub Releases, tags and published container images. Never delete or overwrite them, move a published tag or reuse a version.
- Update the version in `t3_code/config.yaml` and add a matching entry at the top of `t3_code/CHANGELOG.md`. Describe breaking changes and link to upgrade steps.
- Follow the development checks in `README.md`. Test upgrades from the previous image and run `bash tests/providers.sh` before publishing. Provider installation and updates belong to T3 Code. Keep provider binaries out of the image.
- Check the remote tags and GitHub Releases before publishing. Push the branch first, then push a new annotated `vX.Y.Z` tag for the same commit separately.
- The tag workflow tests both architectures and publishes the versioned GHCR image. Confirm it passed and verify anonymous pulls for both `linux/amd64` and `linux/arm64`.
- Create a separate GitHub Release for the new tag with `gh release create vX.Y.Z --verify-tag` and the matching changelog notes. Use versioned links for the setup guide and comparison. Verify the new release and confirm earlier releases are still listed.
- Publishing and installing on a live Home Assistant host are separate operations. Only update the live app when requested.
