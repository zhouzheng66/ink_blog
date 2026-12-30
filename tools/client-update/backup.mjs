import { constants } from 'node:fs';
import { copyFile, mkdir, readdir, statfs } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { checksum, info, writeRecord } from './files.mjs';

// 不跟随用户目录内的链接。备份只在本机，更新器不会将备份反向覆盖到工作区。
const protectedPaths = [
  'src/content', 'src/config', 'public', 'INK-NEW-PROJECT.json',
  '.ink/workspace', '.ink/trash', '.ink/history', '.ink/recovery', '.ink/pixel-wall', '.ink/remote.json',
  '.ink/ai-usage.json', '.ink/deployment-knowledge.json',
];

async function scan(root) {
  const records = [];
  async function walk(path) {
    const file = join(root, path);
    const stat = await info(file);
    if (!stat) return;
    if (stat.isDirectory()) {
      records.push({ path, directory: true });
      for (const name of (await readdir(file)).sort()) await walk(path + '/' + name);
    } else if (stat.isFile()) {
      records.push({ path, size: stat.size, modified: stat.mtimeMs });
    } else throw Error('用户数据包含链接或特殊文件，已取消更新。');
  }
  for (const path of protectedPaths) await walk(path);
  return records;
}

export async function snapshot(root, dest) {
  const files = await scan(root);
  for (const path of ['src/content/posts', 'src/config/profile.json', 'public'])
    if (!files.some(row => row.path === path)) throw Error('用户资料不完整，未开始更新。');
  const disk = await statfs(root);
  if (disk.bavail * disk.bsize < files.reduce((n, row) => n + (row.size ?? 0), 0) + 64 * 1024 * 1024)
    throw Error('备份空间不足，未开始更新。');
  await mkdir(dest, { mode: 0o700 });
  const manifest = [];
  for (const { path, directory, size } of files) {
    const from = join(root, path), to = join(dest, path);
    if (directory) {
      await mkdir(to, { recursive: true, mode: 0o700 });
      continue;
    }
    await mkdir(dirname(to), { recursive: true, mode: 0o700 });
    await copyFile(from, to, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    const sha256 = await checksum(to);
    if (await checksum(from) !== sha256) throw Error('备份校验失败，用户文件可能刚被修改。');
    manifest.push({ path, size, sha256 });
  }
  if (JSON.stringify(files) !== JSON.stringify(await scan(root))) throw Error('备份时用户数据发生变化，已取消更新。');
  await writeRecord(join(dest, 'files.json'), manifest);
}
