import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'));
}

export async function writeJson(file, data) {
  const staging = file + '.' + randomUUID();
  await mkdir(dirname(file), { recursive: true });
  try {
    await writeFile(staging, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
    await rename(staging, file);
  } finally {
    await rm(staging, { force: true });
  }
}

// 只信任磁盘上实际出现的普通文件，不根据清单中给出的路径读取任意文件。
export async function snapshotFiles(root) {
  const files = {};
  if (!(await lstat(root)).isDirectory()) throw new Error('发布目录无效或指向符号链接');
  async function walk(dir) {
    const entries = await readdir(join(root, dir), { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      const key = dir ? dir + '/' + entry.name : entry.name;
      if (entry.name.startsWith('.') || /[\\\x00-\x1F]/u.test(entry.name)) {
        throw new Error(`产物中存在隐藏文件或异常路径 ${key}`);
      }
      if (entry.isDirectory()) {
        await walk(key);
      } else {
        if (!entry.isFile()) throw new Error(`发布目录禁止使用符号链接或特殊文件 ${key}`);
        if (!/\.(?:html|css|m?js|xml|txt|webmanifest|ico|png|apng|avif|jpe?g|webp|gif|svg|woff2?|ttf|otf|pdf|mp[34]|webm)$/i.test(key)) {
          throw new Error(`不允许发布此文件 ${key}，请检查 public 目录`);
        }
        const bytes = await readFile(join(root, key));
        files[key] = { size: bytes.length, sha256: digest(bytes) };
      }
    }
  }
  await walk('');
  return files;
}

export async function verifyFiles(root, expected) {
  const actual = await snapshotFiles(root);
  for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
    if (actual[key]?.sha256 !== expected[key]?.sha256 || actual[key]?.size !== expected[key]?.size) {
      throw new Error(`版本文件校验失败 ${key}`);
    }
  }
}
