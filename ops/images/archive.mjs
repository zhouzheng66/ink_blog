import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { archiveName } from './catalog.mjs';
import { fetchLayers } from './registry.mjs';
import { systemTool } from '../windows.mjs';

const execute = promisify(execFile);
const resources = process.platform === 'darwin' && process.env.INK_BUNDLED_IMAGES
  ? process.env.INK_BUNDLED_IMAGES
  : fileURLToPath(new URL(process.platform === 'win32'
      ? '../../runtime/images/' : '../../博客创作台.app/Contents/Resources/images/', import.meta.url));

async function checksum(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

// 同时写入 OCI 索引和 Docker manifest.json，兼容两种 Docker 镜像存储。
export async function createArchive(output, image, arch, log, request) {
  const path = join(output, archiveName(image, arch));
  const work = await mkdtemp(join(output, '.layers-'));
  try {
    const { descriptor, id, entry } = await fetchLayers(work, image, arch, log, request);
    const annotations = {
      'io.containerd.image.name': 'docker.io/library/' + image,
      'org.opencontainers.image.ref.name': image.split(':')[1],
    };
    const index = { schemaVersion: 2, mediaType: 'application/vnd.oci.image.index.v1+json',
      manifests: [{ ...descriptor, annotations }] };
    await writeFile(join(work, 'index.json'), JSON.stringify(index));
    await writeFile(join(work, 'oci-layout'), JSON.stringify({ imageLayoutVersion: '1.0.0' }));
    await writeFile(join(work, 'manifest.json'), JSON.stringify([entry]));
    await execute(systemTool('tar'), ['-cf', '../' + archiveName(image, arch), 'oci-layout', 'index.json', 'manifest.json', 'blobs'],
      { cwd: work, env: { ...process.env, COPYFILE_DISABLE: '1' }, timeout: 120000, windowsHide: true });
    const info = { image, arch, id, manifest: descriptor.digest, sha256: await checksum(path) };
    await writeFile(path + '.json', JSON.stringify(info) + '\n');
    return { path, ...info };
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

export async function localArchive(output, image, arch, log, { bundle = resources, request } = {}) {
  const path = join(bundle, archiveName(image, arch));
  try {
    const info = JSON.parse(await readFile(path + '.json', 'utf8'));
    const validId = value => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
    if (info.image !== image || info.arch !== arch || !validId(info.id) || !validId(info.manifest) ||
        info.sha256 !== await checksum(path)) throw Error('校验失败');
    log('使用已校验的内置镜像 ' + image + ' · linux/' + arch);
    return { path, image, arch, id: info.id, manifest: info.manifest, sha256: info.sha256 };
  } catch (error) {
    if (error.code !== 'ENOENT') log('内置镜像校验失败，改从 Docker Hub 下载');
  }
  log('从本机下载官方镜像 ' + image + ' · linux/' + arch);
  try {
    return await createArchive(output, image, arch, log, request);
  } catch (error) {
    if (error.name === 'TimeoutError' || error.message === 'fetch failed' || error.message === 'terminated')
      throw Error('本机下载镜像超时或网络不可用，请检查本机到 Docker Hub 的连接。');
    throw error;
  }
}
