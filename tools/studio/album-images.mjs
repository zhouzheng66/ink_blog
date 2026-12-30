import { open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { albumFile } from '../../src/lib/album.mjs';

const maxBytes = 10 * 1024 * 1024;
const formats = '请使用有效的 JPEG、PNG、WebP 或 AVIF 照片';

export async function convertPhoto(bytes) {
  if (!bytes || typeof bytes !== 'string') throw Error(formats);
  if (Buffer.byteLength(bytes, 'base64') > maxBytes) throw Error('每张照片不能超过 10 MB');
  const buffer = Buffer.from(bytes, 'base64');
  if (buffer.toString('base64') !== bytes) throw Error(formats);
  try {
    const image = sharp(buffer, { limitInputPixels: 50_000_000 });
    const { format, compression } = await image.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format) && !(format === 'heif' && compression === 'av1'))
      throw Error(formats);
    // 先按拍摄方向旋转。Sharp 默认去除 EXIF 等元数据，两份图片都从原图生成。
    const render = (size, quality) => image.clone().rotate()
      .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true })
      .webp({ quality }).toBuffer();
    return { full: await render(2400, 90), thumb: await render(480, 82) };
  } catch (error) {
    throw Error(formats + '，像素数不能超过 5000 万', { cause: error });
  }
}

// 先备齐两份图片，清单提交成功后才对外可见。失败时只撤回本次新建的文件。
export async function storePhoto(dir, id, { full, thumb }, commit) {
  const created = [];
  try {
    for (const [name, bytes] of [[albumFile(id), full], [albumFile(id, true), thumb]]) {
      const path = join(dir, name);
      const file = await open(path, 'wx');
      created.push(path);
      try { await file.writeFile(bytes); }
      finally { await file.close(); }
    }
    return await commit();
  } catch (error) {
    await Promise.allSettled(created.map(path => unlink(path)));
    throw error;
  }
}
