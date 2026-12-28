import { cp, lstat, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';

async function copyPost(work, post) {
  const dir = join('src/content/posts', post.slug);
  const out = join(work, dir);
  await mkdir(out, { recursive: true });
  const index = join(dir, 'index.md');
  await writeFile(join(out, 'index.md'), await readFile(index));
  const nodes = [];
  function walk(n) {
    nodes.push(n);
    n.children?.forEach(walk);
  }
  walk(fromMarkdown(post.body));
  const definitions = new Map(
    nodes.filter((n) => n.type === 'definition').map((n) => [n.identifier, n.url]),
  );
  for (const node of nodes) {
    if (!['image', 'imageReference'].includes(node.type)) continue;
    const url = node.url || definitions.get(node.identifier);
    if (!url || /^https:\/\//.test(url)) continue;
    const location = index + ' 正文第 ' + node.position.start.line + ' 行';
    const name = decodeURIComponent(url.split(/[?#]/)[0]);
    const path = relative(dir, resolve(dir, name));
    if (!path || isAbsolute(path) || path.startsWith('..') || !/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(path))
      throw Error(location + ' · 请使用文章目录内的图片 ' + name);
    let cursor = dir;
    for (const part of path.split(sep)) {
      if (!(await readdir(cursor)).includes(part))
        throw Error(location + ' · 找不到图片 ' + name + '，请检查文件名和大小写');
      cursor = join(cursor, part);
      if ((await lstat(cursor)).isSymbolicLink()) throw Error(location + ' · 附件不得使用符号链接');
    }
    await mkdir(dirname(join(out, path)), { recursive: true });
    await cp(cursor, join(out, path));
  }
}

// 先隔离所有原稿，再按公开清单逐篇复制。Windows 的 cp 回调会传入反斜线路径。
export async function stageSite(work, entries) {
  const posts = resolve('src/content/posts');
  for (const f of ['src', 'public', 'astro.config.mjs', 'tsconfig.json', 'package.json']) {
    await cp(f, join(work, f), {
      recursive: true,
      filter: path => resolve(path) !== posts && !/^(?:\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(basename(path)),
    });
  }
  await mkdir(join(work, 'src/content/posts'), { recursive: true });
  // Windows 在未开启开发人员模式时也能为本机绝对路径创建目录联接。
  await symlink(resolve('node_modules'), join(work, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  for (const post of entries) if (post.visible) await copyPost(work, post);
}
