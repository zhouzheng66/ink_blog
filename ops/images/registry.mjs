import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { archiveName } from './catalog.mjs';

const accept = [
  'application/vnd.oci.image.index.v1+json', 'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json', 'application/vnd.docker.distribution.manifest.v2+json',
].join(', ');

function blob({ digest, size }) {
  if (typeof digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(digest) || !Number.isSafeInteger(size) || size < 1)
    throw Error('镜像清单中的文件摘要或大小无效。');
  return 'blobs/sha256/' + digest.slice(7);
}

// 只访问内置清单指定的官方仓库。对象存储的临时下载地址不携带仓库凭据。
async function get(request, url, headers = {}) {
  const signal = AbortSignal.timeout(url.includes('/blobs/') ? 1800000 : 60000);
  let response = await request(url, { headers, signal, redirect: 'manual' });
  if ([302, 307].includes(response.status)) {
    await response.body?.cancel();
    const target = URL.parse(response.headers.get('location'));
    if (target?.protocol !== 'https:') throw Error('镜像下载地址无效。');
    response = await request(target, { signal, redirect: 'error' });
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw Object.assign(Error('本机访问 Docker Hub 失败，HTTP ' + response.status), { status: response.status });
  }
  return response;
}

async function saveBlob(response, descriptor, folder, progress) {
  const hash = createHash('sha256');
  let bytes = 0;
  const file = join(folder, blob(descriptor));
  await pipeline(response.body, async function* (chunks) {
    for await (const chunk of chunks) {
      bytes += chunk.length;
      if (bytes > descriptor.size) throw Error('镜像文件超出清单大小。');
      hash.update(chunk);
      progress?.(chunk.length);
      yield chunk;
    }
  }, createWriteStream(file, { mode: 0o600 }));
  if (bytes !== descriptor.size || 'sha256:' + hash.digest('hex') !== descriptor.digest)
    throw Error('镜像文件 SHA-256 校验失败。');
  return file;
}

// 按远端 Docker 的平台挑选单个清单，不使用本机 Docker 服务或本机 CPU 架构。
export async function fetchLayers(folder, image, arch, log, request = fetch) {
  archiveName(image, arch);
  const [name, tag] = image.split(':');
  const repo = 'library/' + name;
  const auth = 'https://auth.docker.io/token?service=registry.docker.io&scope=repository:' + repo + ':pull';
  let token;
  async function read(path, retry = true) {
    if (!token) token = (await (await get(request, auth)).json()).token;
    if (!token) throw Error('本机无法获取 Docker Hub 下载凭据。');
    try {
      return await get(request, 'https://registry-1.docker.io/v2/' + repo + path,
        { authorization: 'Bearer ' + token, accept });
    } catch (error) {
      // 大层下载较慢时凭据可能已过期。仅为当前请求换一次凭据，保留已校验的层。
      if (error.status !== 401 || !retry) throw error;
      token = undefined;
      return read(path, false);
    }
  }
  const index = await (await read('/manifests/' + tag)).json();
  const descriptor = index.manifests?.find(({ platform }) =>
    platform?.os === 'linux' && platform.architecture === arch &&
    (!platform.variant || (arch === 'arm64' && platform.variant === 'v8')));
  if (!descriptor) throw Error(image + ' 缺少 linux/' + arch + ' 镜像。');
  await mkdir(join(folder, 'blobs/sha256'), { recursive: true });
  async function download(item, kind, progress) {
    blob(item);
    return saveBlob(await read('/' + kind + '/' + item.digest), item, folder, progress);
  }
  const manifest = JSON.parse(await readFile(await download(descriptor, 'manifests'), 'utf8'));
  const { config, layers } = manifest;
  const metadata = JSON.parse(await readFile(await download(config, 'blobs'), 'utf8'));
  if (metadata.os !== 'linux' || metadata.architecture !== arch || !layers?.length)
    throw Error('镜像与服务器架构不符或缺少镜像层。');
  const total = layers.reduce((n, layer) => n + layer.size, 0);
  let received = 0, last = 0;
  for (const layer of layers) {
    await download(layer, 'blobs', bytes => {
      received += bytes;
      const percent = Math.floor(received * 10 / total) * 10;
      if (percent > last) {
        log('本机下载 ' + image + ' · linux/' + arch + ' · ' + percent + '%');
        last = percent;
      }
    });
  }
  return {
    descriptor, id: config.digest,
    entry: { Config: blob(config), RepoTags: [image], Layers: layers.map(blob) },
  };
}
