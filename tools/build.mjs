import { mkdir, mkdtemp, rm, cp, symlink, readFile, writeFile, readdir, lstat } from 'node:fs/promises';
import { resolve, join, dirname, relative, sep } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { readPosts } from './content.mjs';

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
    if (!path || path.startsWith('..') || !/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(path))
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

async function build(output) {
  const now = Date.now();
  const entries = await readPosts(now);
  await mkdir('.ink', { recursive: true });
  const work = await mkdtemp(resolve('.ink/build-'));
  try {
    for (const f of ['src', 'public', 'astro.config.mjs', 'tsconfig.json', 'package.json']) {
      await cp(f, join(work, f), {
        recursive: true,
        filter: (p) => p !== 'src/content/posts' && !p.endsWith('.DS_Store'),
      });
    }
    await mkdir(join(work, 'src/content/posts'), { recursive: true });
    await symlink(resolve('node_modules'), join(work, 'node_modules'), 'dir');
    for (const post of entries) if (post.visible) await copyPost(work, post);
    const child = spawnSync(process.execPath, [resolve('node_modules/astro/astro.js'), 'build'], {
      cwd: work,
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: 'production',
        INK_BUILD_TIME: String(now),
        ASTRO_TELEMETRY_DISABLED: '1',
      },
    });
    if (child.status !== 0) throw Error('构建失败，请检查上方提示。');
    const html = await readFile(join(work, 'dist/index.html'), 'utf8');
    if (html.includes('127.0.0.1:4322') || html.includes('/@vite/client'))
      throw Error('检测到本地预览入口，已停止发布');
    if (!process.argv[2]) await rm(output, { recursive: true, force: true });
    await cp(join(work, 'dist'), output, { recursive: true, force: false, errorOnExist: true });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}
build(resolve(process.argv[2] || 'dist')).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
