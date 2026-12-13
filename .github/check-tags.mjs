// GHCR is public. Require an explicit missing manifest, even on workflow reruns.
if (process.argv.length < 3) throw Error('Expected at least one tag');
const repository = process.env.IMAGE.replace(/^ghcr\.io\//, '');
const auth = new URL('https://ghcr.io/token');
auth.search = new URLSearchParams({ service: 'ghcr.io', scope: 'repository:' + repository + ':pull' });
const response = await fetch(auth, { signal: AbortSignal.timeout(15000) });
if (!response.ok) throw Error('Cannot authenticate registry lookup');
const { token } = await response.json();
for (const tag of process.argv.slice(2)) {
  if (!/^\d+\.\d+\.\d+(-amd64|-arm64)?$/.test(tag)) throw Error('Invalid release tag');
  const result = await fetch('https://ghcr.io/v2/' + repository + '/manifests/' + tag, {
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json'
    },
    signal: AbortSignal.timeout(15000)
  });
  if (result.ok) {
    await result.body.cancel();
    console.error('Refusing to overwrite published image ' + tag);
    process.exitCode = 1;
    break;
  }
  if (result.status !== 404 || (await result.json()).errors?.[0]?.code !== 'MANIFEST_UNKNOWN') {
    throw Error('Cannot verify availability of ' + tag + ' (HTTP ' + result.status + ')');
  }
  console.log('Available:', tag);
}
