import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createArchive, localArchive } from '../ops/images/archive.mjs';
import { architecture, backendImage, bundledArchitectures, bundledImages } from '../ops/images/catalog.mjs';
import { registry } from './fixtures/image-registry.mjs';

async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ink-archive-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('软件内置两种架构的 Node 和 Nginx，校验无误时无需联网或本机 Docker', async t => {
  const bundle = await temp(t);
  assert.deepEqual(bundledImages, ['node:24-alpine', 'nginx:alpine']);
  assert.deepEqual(bundledArchitectures, ['amd64', 'arm64']);
  assert.equal(architecture('linux/x86_64'), 'amd64');
  assert.equal(architecture('linux/aarch64'), 'arm64');
  for (const image of bundledImages) {
    for (const arch of bundledArchitectures) {
      const mock = registry(arch);
      const file = await createArchive(bundle, image, arch, () => {}, mock.request);
      const read = name => JSON.parse(execFileSync('tar', ['-xOf', file.path, name]));
      const [entry] = read('manifest.json');
      const [oci] = read('index.json').manifests;
      assert.deepEqual(entry.RepoTags, [image]);
      assert.equal(read(entry.Config).architecture, arch);
      assert.equal(oci.digest, mock.manifest);
      assert.equal(oci.annotations['io.containerd.image.name'], 'docker.io/library/' + image);
      const offline = { bundle, request: () => assert.fail('不得联网') };
      assert.deepEqual(await localArchive(bundle, image, arch, () => {}, offline), file);
    }
  }
});

test('内置文件损坏时重新下载，拒绝错误架构、错误摘要和不受支持的镜像', async t => {
  const bundle = await temp(t), dir = await temp(t);
  const arch = 'amd64', log = () => {};
  const { request } = registry(arch);
  const file = await createArchive(bundle, backendImage, arch, log, request);
  await writeFile(file.path, 'damaged');
  for (const [mock, reason] of [
    [registry(arch, { corrupt: true }), /SHA-256/],
    [registry(arch, { configArch: 'arm64' }), /不符/],
    [registry('arm64'), /缺少 linux\/amd64/],
  ]) {
    await assert.rejects(localArchive(dir, backendImage, arch, log, { bundle, request: mock.request }), reason);
    assert.deepEqual(await readdir(dir), []);
  }
  const fresh = await localArchive(dir, backendImage, arch, log, { bundle, request });
  assert.equal(fresh.id, file.id);
  assert.notEqual(fresh.path, file.path);
  assert.throws(() => architecture('linux/unrecognized'), /无法识别/);
  await assert.rejects(createArchive(dir, '../../other', arch, log, request), /不支持/);
});

test('下载过程中匿名凭据过期只重试当前请求一次，不重复下载已校验的配置', async t => {
  const dir = await temp(t);
  const mock = registry('amd64');
  let auth = 0, configs = 0, expired = false;
  const request = async (url, options) => {
    const { hostname, pathname } = new URL(url);
    if (hostname === 'auth.docker.io') auth++;
    if (pathname.endsWith(mock.id)) configs++;
    else if (pathname.includes('/blobs/') && !expired) {
      expired = true;
      return new Response(null, { status: 401 });
    }
    return mock.request(url, options);
  };
  await createArchive(dir, backendImage, 'amd64', () => {}, request);
  assert.equal(auth, 2);
  assert.equal(configs, 1);
});
