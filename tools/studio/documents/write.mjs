import { randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

// 按绝对路径串行写入。前一个操作失败时释放后继，请求方仍会收到原始错误。
const tails = new Map();
export async function serialize(target, run) {
  const previous = tails.get(target);
  const next = (previous ?? Promise.resolve()).then(run);
  const tail = next.catch(() => {});
  tails.set(target, tail);
  try {
    return await next;
  } finally {
    if (tails.get(target) === tail) tails.delete(target);
  }
}

// 新稿在内容集合忽略的同级临时目录中备齐正文与图片目录。
// 移动前检查已有空目录，避免 POSIX rename 隐式替换它。
export async function createArticle(dir, source) {
  const staging = await mkdtemp(join(dirname(dir), '.new-'));
  try {
    await mkdir(join(staging, 'images'));
    await writeFile(join(staging, 'index.md'), source, { flag: 'wx' });
    try {
      await lstat(dir);
      throw Error('网址短名已使用，请换一个');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await rename(staging, dir);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

// 临时文件写完后再次核对磁盘修订号，发现外部修改即放弃替换。
export async function replaceArticle(file, source, verifyRevision) {
  const temp = join(dirname(file), '.' + randomUUID() + '.tmp');
  try {
    await writeFile(temp, source, { flag: 'wx' });
    await verifyRevision();
    await rename(temp, file);
  } finally {
    await rm(temp, { force: true });
  }
}
