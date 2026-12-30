import { constants, copyFile, lstat, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// 协议两端用相同规则判定文件可否复用。文章摘要不能代替最终产物的摘要。
export function unchanged(files, name, next) {
  const old = files && Object.hasOwn(files, name) && files[name];
  return Boolean(old && Number.isSafeInteger(old.size) && old.size >= 0 && old.size === next?.size &&
    typeof old.sha256 === 'string' && /^[a-f0-9]{64}$/.test(old.sha256) && old.sha256 === next.sha256);
}

// 在发布锁内调用。起点是固定的 releases/<id>/site 和 candidates/<id>/site，
// 逐层检查目录，避免通过中间链接越过发布目录。
export async function reuseFiles({ source, next, previous }, baseline) {
  if (!previous || next.base !== previous.id || next.origin !== previous.origin)
    throw Error('复用文件的基线版本或目标站点已变化，请重新检查');
  const checked = new Set();
  async function directory(path, create = false) {
    if (checked.has(path)) return;
    if (create) {
      try { await mkdir(path); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    if (!(await lstat(path)).isDirectory()) throw Error('复用文件的目录无效或包含符号链接');
    checked.add(path);
  }
  for (const site of [baseline, source]) {
    await directory(dirname(dirname(site)));
    await directory(dirname(site));
    await directory(site, site === source);
  }
  for (const [name, meta] of Object.entries(next.files)) {
    if (!unchanged(previous.files, name, meta)) continue;
    const parts = name.split('/');
    if (parts.some(part => !part || part.startsWith('.') || /[\\\x00-\x1F]/u.test(part))) {
      throw Error('复用文件的路径无效');
    }
    const file = parts.pop();
    let from = baseline, to = source;
    for (const part of parts) {
      from = join(from, part);
      to = join(to, part);
      await directory(from);
      await directory(to, true);
    }
    const original = join(from, file);
    if (!(await lstat(original)).isFile()) throw Error('复用文件无效或为符号链接');
    // 支持时使用写时复制。禁止硬链接和覆盖，以免修改候选时影响线上版本。
    await copyFile(original, join(to, file), constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
  }
}
