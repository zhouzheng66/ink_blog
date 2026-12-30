import { lstat, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { visibleAt } from '../../../src/lib/schema.mjs';

export async function withPostFile(dir, read) {
  const file = join(dir, 'index.md');
  try {
    if (!(await lstat(dir)).isDirectory()) throw Error('无效的文章路径');
    const info = await lstat(file, { bigint: true });
    if (!info.isFile()) throw Error('无效的文章路径');
    return await read(file, info);
  } catch (error) {
    throw Error(file + ' · ' + error.message);
  }
}

// 识别原地编辑和编辑器的原子替换。只改变访问时间时无需重新解析。
const stamp = info => [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':');
const batchSize = 64;

export function createPostScanner({ base, directory, loadRecord }) {
  let cache = new Map();
  return async function readPosts(now = Date.now()) {
    const previous = cache;
    const next = new Map();
    const dirs = (await readdir(base, { withFileTypes: true })).filter(
      d => d.isDirectory() && !d.name.startsWith('.'),
    );
    async function scanEntry({ name: slug }) {
      return withPostFile(directory(slug), async (file, info) => {
        const path = resolve(file);
        const version = stamp(info);
        let entry = previous.get(path);
        if (entry?.version !== version) {
          const { post } = await loadRecord(file, slug, now);
          const after = await lstat(file, { bigint: true });
          if (!after.isFile() || stamp(after) !== version) throw Error('读取期间文章有变化，请重新检查');
          entry = { version, post };
        }
        next.set(path, entry);
        // 发布时间可能刚到，且调用方修改列表和标签时不能影响缓存。
        const { post } = entry;
        return { ...post, tags: [...post.tags], visible: visibleAt(post, now) };
      });
    }
    // 首次扫描大型文章库时限制同时打开的文件数。
    const entries = [];
    for (let i = 0; i < dirs.length; i += batchSize) {
      entries.push(...await Promise.all(dirs.slice(i, i + batchSize).map(scanEntry)));
    }
    // 扫描成功后整批替换，移除已删稿件，失败时不缓存部分结果。
    cache = next;
    return entries.sort((a, b) =>
      Date.parse(b.publishedAt || 0) - Date.parse(a.publishedAt || 0) || a.slug.localeCompare(b.slug));
  };
}
