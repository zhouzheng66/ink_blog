import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

export async function info(path) {
  return lstat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
}

export async function directory(path, create = false) {
  if (create) await mkdir(path, { mode: 0o700 }).catch(e => { if (e.code !== 'EEXIST') throw e; });
  if (!(await info(path))?.isDirectory()) throw Error('更新目录无效或指向符号链接');
  return path;
}

export async function journalPath(root) {
  const ink = await directory(join(root, '.ink'), true);
  return directory(join(ink, 'client-updates'), true);
}

export async function readRecord(path) {
  const file = await info(path);
  if (!file) return null;
  if (!file.isFile() || file.size > 65536) throw Error('更新记录异常');
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function move(from, to) {
  for (let i = 0; ; i++) {
    try { await rename(from, to); return; }
    catch (error) {
      if (i >= 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) throw error;
      await delay(150);
    }
  }
}

export async function writeRecord(path, data) {
  const temporary = join(dirname(path), '.' + randomUUID());
  const f = await open(temporary, 'wx', 0o600);
  try {
    try { await f.writeFile(JSON.stringify(data)); await f.sync(); }
    finally { await f.close(); }
    await move(temporary, path);
  } finally { await rm(temporary, { force: true }); }
}

export async function checksum(path) {
  const hash = createHash('sha256');
  for await (const buffer of createReadStream(path)) hash.update(buffer);
  return hash.digest('hex');
}
