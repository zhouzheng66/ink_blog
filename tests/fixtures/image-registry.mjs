import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';

export function registry(arch, { corrupt = false, configArch = arch } = {}) {
  const blobs = new Map();
  function store(data) {
    const bytes = Buffer.from(JSON.stringify(data));
    const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex');
    blobs.set(digest, bytes);
    return { digest, size: bytes.length };
  }
  const config = store({ os: 'linux', architecture: configArch });
  const layer = store({ data: 'test' });
  const descriptor = store({ config, layers: [layer] });
  const index = { manifests: [
    { platform: { os: 'unknown', architecture: 'unknown' } },
    { platform: { os: 'linux', architecture: arch }, ...descriptor },
  ] };
  if (corrupt) blobs.get(layer.digest).fill(0);
  const request = async (url, { headers }) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === 'auth.docker.io') return Response.json({ token: 'example-only' });
    if (hostname === 'cdn.test') {
      assert.equal(headers, undefined);
      return new Response(blobs.get(layer.digest));
    }
    assert.equal(hostname, 'registry-1.docker.io');
    assert.equal(headers.authorization, 'Bearer example-only');
    const key = pathname.split('/').at(-1);
    if (key === layer.digest) return Response.redirect('https://cdn.test/file', 307);
    if (!key.startsWith('sha256:')) return Response.json(index);
    assert.ok(blobs.has(key));
    return new Response(blobs.get(key));
  };
  return { request, id: config.digest, manifest: descriptor.digest };
}
