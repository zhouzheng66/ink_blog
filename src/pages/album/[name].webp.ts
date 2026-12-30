import type { APIRoute, GetStaticPaths } from 'astro';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { albumDirectory, albumFiles, readAlbum } from '../../lib/album.mjs';

// 本机预览与静态站点只提供相册中引用的 WebP，不公开索引或上传原件。
export const getStaticPaths = (async () =>
  albumFiles(await readAlbum()).map((file: string) => ({
    params: { name: file.slice(0, -'.webp'.length) },
    props: { file },
  }))
) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const bytes = await readFile(join(albumDirectory(), props.file));
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'image/webp' } });
};
