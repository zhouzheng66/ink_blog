import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { createGzip } from 'node:zlib';
import { filename, target, validateRelease } from '../client-update/feed.mjs';
import { executable, slots, validatePath } from '../client-update/package.mjs';

// 仅从平台打包脚本的干净暂存区导出。忽略 npm 的命令行链接、缓存与签名材料。
async function* files(root, path, output = path) {
  const file = join(root, path);
  const stat = await lstat(file);
  if (stat.isDirectory()) {
    for (const name of (await readdir(file)).sort()) {
      if (['.bin', '.vite', '.astro', '.DS_Store'].includes(name)) continue;
      yield* files(root, path + '/' + name, output + '/' + name);
    }
    return;
  }
  if (!stat.isFile()) throw Error('更新包不允许特殊文件或符号链接 ' + path);
  validatePath(output);
  const bytes = await readFile(file);
  yield Buffer.from(JSON.stringify([output, bytes.length, !!(stat.mode & 0o111)]) + '\n');
  yield bytes;
}

async function* program(root, platform, native) {
  for (const path of slots) {
    if (path !== 'engine') yield* files(root, path);
  }
  const node = executable(platform);
  yield* files(root, platform === 'win32-x64' ? 'runtime/node.exe' : 'runtime/bin/node', 'engine/' + node);
  yield* files(root, 'runtime/node-LICENSE.txt', 'engine/node-LICENSE.txt');
  if (native) {
    const name = platform === 'win32-x64' ? 'InkBlog.exe' : 'Ink.app';
    yield* files(resolve(native, '..'), name, 'engine/native/' + name);
  }
}

export async function buildUpdate(root, out, platform = target, native) {
  const { name, version } = JSON.parse(await readFile(join(root, 'package.json')));
  if (name !== 'zhou-journal' || (await readdir(root)).some(path => ['.git', '.ink', '.astro'].includes(path)))
    throw Error('只允许从干净的发行暂存区打包');
  const file = join(out, filename(platform, version));
  await mkdir(out, { recursive: true });
  const hash = createHash('sha256');
  const gzip = createGzip();
  gzip.on('data', chunk => hash.update(chunk));
  await pipeline(program(root, platform, native), gzip, createWriteStream(file, { flags: 'wx' }));
  const release = validateRelease({
    protocol: 1, product: 'ink-blog', platform, version, sha256: hash.digest('hex'),
    size: (await lstat(file)).size, notes: '', expires: Date.now() + 180 * 86400000,
  }, platform);
  await writeFile(file + '.json', JSON.stringify(release, null, 2), { flag: 'wx' });
  return { file, release };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, out, native] = process.argv.slice(2);
  const result = await buildUpdate(resolve(root), resolve(out), target, resolve(native));
  console.log('已生成待签名更新包', result.file);
}
