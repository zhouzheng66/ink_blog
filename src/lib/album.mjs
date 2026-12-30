import { isUtf8 } from 'node:buffer';
import { lstat, readFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
const album = z.object({
  version: z.literal(1),
  cover: id.nullable(),
  photos: z.array(z.object({ id, caption: z.string().trim().max(80) }).strict()),
}).strict();

export function parseAlbum(value) {
  const result = album.safeParse(value);
  if (!result.success) throw Error('相册资料无效，请检查照片编号和说明（最多 80 字）');
  const { cover, photos } = result.data;
  const ids = new Set(photos.map(photo => photo.id));
  if (ids.size !== photos.length) throw Error('相册包含重复的照片');
  if (ids.size ? !cover || !ids.has(cover) : cover !== null) throw Error('请检查相册封面');
  return result.data;
}

export const albumDirectory = (root = process.cwd()) => resolve(root, 'src/content/album');

export function albumFile(photoId, thumb = false) {
  return id.parse(photoId) + (thumb ? '-thumb.webp' : '.webp');
}

export function albumFiles({ photos }) {
  return photos.flatMap(({ id }) => [albumFile(id), albumFile(id, true)]);
}

export function isAlbumFile(name) {
  const match = typeof name === 'string' && /^(.{36})(?:-thumb)?\.webp$/.exec(name);
  return !!match && id.safeParse(match[1]).success;
}

// 旧项目没有相册。逐层检查，防止通过链接读写项目以外的文件。
export async function readAlbumIndex(root = process.cwd()) {
  let dir = resolve(root);
  let source;
  try {
    for (const part of ['src', 'content', 'album']) {
      dir = join(dir, part);
      if (!(await lstat(dir)).isDirectory()) throw Error('相册目录无效或指向符号链接');
    }
    const index = join(dir, 'index.json');
    if (!(await lstat(index)).isFile()) throw Error('相册清单必须是普通文件');
    source = await readFile(index);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return parseAlbum({ version: 1, cover: null, photos: [] });
  }
  try {
    if (!isUtf8(source)) throw Error('请使用 UTF-8 编码');
    return parseAlbum(JSON.parse(source.toString('utf8')));
  } catch (error) {
    throw Error('无法读取相册，请检查 src/content/album/index.json', { cause: error });
  }
}

export async function readAlbum(root = process.cwd()) {
  const data = await readAlbumIndex(root);
  if (!data.photos.length) return data;
  const entries = await readdir(albumDirectory(root), { withFileTypes: true });
  const files = new Set(entries.filter(entry => entry.isFile()).map(entry => entry.name));
  for (const name of albumFiles(data)) {
    if (!files.has(name)) throw Error('相册图片缺失或不是普通文件 ' + name);
  }
  return data;
}
