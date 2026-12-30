import { lstat, mkdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  albumDirectory, albumFiles, isAlbumFile, parseAlbum, readAlbum, readAlbumIndex,
} from '../../src/lib/album.mjs';
import { digest } from '../release/files.mjs';
import { replaceArticle, serialize } from './documents/write.mjs';
import { convertPhoto, storePhoto } from './album-images.mjs';

const revisionOf = album => digest(JSON.stringify(album));
const response = album => ({ revision: revisionOf(album), cover: album.cover, photos: album.photos });

// 只允许访问当前清单中的两种图片，不开放清单本身或目录里遗留的文件。
export async function albumImage(name, root = process.cwd()) {
  if (!isAlbumFile(name)) return null;
  const { photos } = await readAlbumIndex(root);
  if (!photos.some(photo => photo.id === name.slice(0, 36))) return null;
  const file = join(albumDirectory(root), name);
  const info = await lstat(file).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  return info?.isFile() ? file : null;
}

export function albumHandlers(root = process.cwd()) {
  const dir = albumDirectory(root);
  const file = join(dir, 'index.json');

  async function current(revision) {
    const album = await readAlbum(root);
    if (revisionOf(album) !== revision) throw Error('相册已变化，请重新打开相册后再试');
    return album;
  }

  async function commit(revision, next) {
    await replaceArticle(file, JSON.stringify(next, null, 2) + '\n', () => current(revision));
    return response(next);
  }

  async function upload({ revision, bytes }) {
    const image = await convertPhoto(bytes);
    const { cover, photos } = await current(revision);
    const id = randomUUID();
    const next = { version: 1, cover: cover ?? id, photos: [...photos, { id, caption: '' }] };
    await mkdir(dir, { recursive: true });
    return storePhoto(dir, id, image, () => commit(revision, next));
  }

  async function save({ revision, cover, photos }) {
    const previous = await current(revision);
    const next = parseAlbum({ version: 1, cover, photos });
    if (revisionOf(next) === revision) return response(previous);
    const allowed = new Set(previous.photos.map(photo => photo.id));
    for (const { id } of next.photos) {
      if (!allowed.delete(id)) throw Error('相册中找不到这张照片，请先上传');
    }
    const result = await commit(revision, next);
    // 先从清单移除再清理磁盘。即使文件被占用，也不会发布已移除的照片。
    const removed = previous.photos.filter(photo => allowed.has(photo.id));
    const cleanup = await Promise.allSettled(albumFiles({ photos: removed }).map(name => unlink(join(dir, name))));
    if (cleanup.some(item => item.status === 'rejected'))
      result.warning = '相册已保存，部分旧图片仍留在本机 src/content/album 目录中';
    return result;
  }

  return {
    albumInfo: () => serialize(file, async () => response(await readAlbum(root))),
    albumUpload: data => serialize(file, () => upload(data)),
    albumSave: data => serialize(file, () => save(data)),
  };
}
