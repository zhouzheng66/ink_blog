import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { albumFiles, readAlbum } from '../../../src/lib/album.mjs';
import { backupKind } from './paths.mjs';

async function describe(root, path) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of createReadStream(join(root, path))) {
    hash.update(chunk);
    size += chunk.length;
  }
  return { path, size, sha256: hash.digest('hex') };
}

// 此处只生成文件清单，不写出备份。先逐层核对父目录，再读取实际存在的普通文件。
export async function scanFiles(root, { assets = [], history = false, trash = false } = {}) {
  if (!root || !(await lstat(root)).isDirectory()) throw Error('项目目录无效');
  const files = [];
  async function inspect(path) {
    let part = root;
    let info;
    for (const name of path.split('/')) {
      part = join(part, name);
      info = await lstat(part).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (!info) return;
      if (info.isSymbolicLink()) throw Error('备份目录不得包含符号链接');
    }
    return info;
  }

  async function add(path) {
    if (!(await inspect(path))?.isFile()) throw Error('找不到需要备份的普通文件 ' + path);
    files.push(await describe(root, path));
  }

  async function walk(path, optional = false) {
    const info = await inspect(path);
    if (!info && optional) return;
    if (!info?.isDirectory()) throw Error('备份目录无效 ' + path);
    for (const item of await readdir(join(root, path), { withFileTypes: true })) {
      if (item.name.startsWith('.')) continue;
      if (item.isSymbolicLink()) throw Error('备份目录不得包含符号链接');
      const relative = path + '/' + item.name;
      // 不能因为不合法的短名或跨平台保留名，生成一份看似成功但丢失文章的清单。
      if (path === 'src/content/posts' && item.isDirectory()) {
        const index = relative + '/index.md';
        if (!backupKind(index) || !(await inspect(index))?.isFile()) throw Error('无法备份文章 ' + relative);
      }
      if (item.isDirectory()) await walk(relative);
      else if (backupKind(relative)) await add(relative);
    }
  }

  await add('src/config/profile.json');
  await add('src/content/pages/about.md');
  await walk('src/content/posts');
  // 相册按索引备份，避免收录删除后残留的照片。旧项目可以没有相册。
  const album = 'src/content/album/';
  if (await inspect(album + 'index.json')) {
    const names = albumFiles(await readAlbum(root));
    await add(album + 'index.json');
    for (const name of names) await add(album + name);
  }
  if (history === true) await walk('.ink/history', true);
  if (trash === true) await walk('.ink/trash', true);
  for (const path of assets) {
    if (backupKind(path) !== 'asset') throw Error('请选择 public 下的自定义静态资源');
    await add(path);
  }
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
