import { cp, lstat, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { albumDirectory, albumFiles, readAlbum } from '../../src/lib/album.mjs';
import { digest } from './files.mjs';

const postDir = slug => join('src/content/posts', slug);

// 只解析发生过变动的正文。缓存只保存引用，实际图片要在每次检查时重新核实。
export function imageReferences(post) {
  const nodes = [];
  function walk(node) {
    nodes.push(node);
    node.children?.forEach(walk);
  }
  walk(fromMarkdown(post.body));
  const definitions = new Map(
    nodes.filter(node => node.type === 'definition').map(node => [node.identifier, node.url]),
  );
  const images = new Map();
  for (const node of nodes) {
    if (!['image', 'imageReference'].includes(node.type)) continue;
    const url = node.url || definitions.get(node.identifier);
    if (!url || /^https:\/\//.test(url)) continue;
    const name = decodeURIComponent(url.split(/[?#]/)[0]);
    images.set(name, { name, line: node.position.start.line });
  }
  return [...images.values()];
}

export async function inspectImages(slug, references) {
  const dir = postDir(slug);
  return Promise.all(references.map(async ({ name, line }) => {
    const location = join(dir, 'index.md') + ' 正文第 ' + line + ' 行';
    const path = relative(dir, resolve(dir, name));
    if (!path || isAbsolute(path) || path.startsWith('..') || !/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(path))
      throw Error(location + ' · 请使用文章目录内的图片 ' + name);
    let cursor = dir, info;
    for (const part of path.split(sep)) {
      if (!(await readdir(cursor)).includes(part))
        throw Error(location + ' · 找不到图片 ' + name + '，请检查文件名和大小写');
      cursor = join(cursor, part);
      info = await lstat(cursor, { bigint: true });
      if (info.isSymbolicLink()) throw Error(location + ' · 附件不得使用符号链接');
    }
    if (!info.isFile()) throw Error(location + ' · 附件必须是普通文件');
    return { name, line, stamp: [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join('/') };
  }));
}

export async function copyPost(work, post, images) {
  const dir = postDir(post.slug);
  const out = join(work, dir);
  await mkdir(out, { recursive: true });
  const bytes = await readFile(join(dir, 'index.md'));
  if (post.revision && digest(bytes) !== post.revision) throw Error('检查期间文章有变化，请重新检查后再发布');
  await writeFile(join(out, 'index.md'), bytes);
  for (const { name } of images ?? await inspectImages(post.slug, imageReferences(post))) {
    const path = relative(dir, resolve(dir, name));
    await mkdir(dirname(join(out, path)), { recursive: true });
    await cp(join(dir, path), join(out, path));
  }
}

// 只暂存索引引用的图片，忽略中断上传、已移除的照片和其他本地文件。
async function copyAlbum(work) {
  const album = await readAlbum();
  if (!album.photos.length) return;
  const dest = albumDirectory(work);
  await mkdir(dest, { recursive: true });
  await writeFile(join(dest, 'index.json'), JSON.stringify(album));
  for (const file of albumFiles(album)) await cp(join(albumDirectory(), file), join(dest, file));
}

// 先隔离所有原稿，再按公开清单逐篇复制。Windows 的 cp 回调会传入反斜线路径。
export async function stageSite(work, entries, { includeAlbum = true } = {}) {
  const excluded = new Set([resolve('src/content/posts'), albumDirectory()]);
  for (const f of ['src', 'public', 'astro.config.mjs', 'tsconfig.json', 'package.json']) {
    await cp(f, join(work, f), {
      recursive: true,
      filter: path => !excluded.has(resolve(path)) && !/^(?:\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(basename(path)),
    });
  }
  await mkdir(join(work, 'src/content/posts'), { recursive: true });
  if (includeAlbum) await copyAlbum(work);
  // Windows 在未开启开发人员模式时也能为本机绝对路径创建目录联接。
  await symlink(resolve('node_modules'), join(work, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  for (const post of entries) if (post.visible) await copyPost(work, post);
}
