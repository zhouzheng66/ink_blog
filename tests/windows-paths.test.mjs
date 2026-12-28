import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { readPost, readPosts, savePost } from '../tools/content.mjs';
import { snapshotFiles } from '../tools/release/files.mjs';
import { stageSite } from '../tools/release/stage.mjs';
import { safePath, staticSite } from '../tools/studio/static.mjs';

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'Ink 博客 '));
  const cwd = process.cwd();
  t.after(async () => {
    process.chdir(cwd);
    await rm(root, { recursive: true, force: true });
  });
  process.chdir(root);
  await mkdir('src/content/posts', { recursive: true });
  return root;
}

test('构建暂存只复制公开原稿和引用的附件，不依赖管理员权限创建符号链接', async t => {
  const root = await workspace(t);
  await mkdir('node_modules');
  await writeFile('node_modules/marker', 'keep');
  await mkdir('public');
  for (const file of ['astro.config.mjs', 'tsconfig.json', 'package.json', 'public/Thumbs.db', 'public/desktop.ini'])
    await writeFile(file, '');
  await savePost({ slug: 'draft', title: '未公开', body: '草稿' }, true);
  await savePost({ slug: 'future', title: '未到期', status: 'published',
    publishedAt: '2099-01-01T00:00:00Z', body: '未来稿' }, true);
  await savePost({ slug: 'post', title: '已公开', status: 'published',
    body: '![配图](./images/图%201.webp)' }, true);
  const images = 'src/content/posts/post/images';
  await writeFile(join(images, '图 1.webp'), 'photo');
  await writeFile(join(images, 'unused.webp'), 'unused');

  const stage = join(root, '.ink/build-test');
  await stageSite(stage, await readPosts());
  assert.deepEqual(await readdir(join(stage, 'src/content/posts')), ['post']);
  assert.deepEqual(await readdir(join(stage, images)), ['图 1.webp']);
  assert.deepEqual(await readdir(join(stage, 'public')), []);
  assert.equal(await realpath(join(stage, 'node_modules')), await realpath('node_modules'));
  await rm(stage, { recursive: true });
  assert.equal(await readFile('node_modules/marker', 'utf8'), 'keep');
});

test('带 BOM 和 CRLF 的 Windows 原稿可读写，保存保留自定义元数据', async t => {
  await workspace(t);
  await mkdir('src/content/posts/com1-note');
  const file = 'src/content/posts/com1-note/index.md';
  await writeFile(file, '\uFEFF---\r\ntitle: 中文\r\nsource: 旧笔记\r\n---\r\n\r\n原文');
  const post = await readPost('com1-note');
  assert.equal(post.body, '原文');
  const saved = await savePost({ ...post, body: '修订' }, false);
  assert.equal(saved.body, '修订\n');
  assert.match(await readFile(file, 'utf8'), /source: 旧笔记/);
  if (process.platform === 'win32') {
    for (const slug of ['con', 'nul', 'com1', 'lpt9'])
      await assert.rejects(savePost({ ...post, slug }, true), /Windows 保留名称/);
  }
});

test('候选清单统一使用网址分隔符，预览支持多级目录及中文路径', async t => {
  const root = await workspace(t);
  const site = join(root, 'site');
  await mkdir(join(site, 'posts/文章'), { recursive: true });
  await writeFile(join(site, 'posts/文章/index.html'), 'hello');
  await writeFile(join(site, '404.html'), 'missing');
  assert.deepEqual(Object.keys(await snapshotFiles(site)), ['404.html', 'posts/文章/index.html']);
  for (const name of ['/C:/test.html', '/test.txt:other.txt', '/posts\\article.html'])
    assert.throws(() => safePath(site, name), /无效的文件路径/);
  const preview = staticSite(() => site);
  const server = createServer((req, res) => preview(req, res, decodeURIComponent(req.url)));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(base + '/posts/文章/');
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'hello');
  const missing = await fetch(base + '/none');
  assert.equal(missing.status, 404);
  assert.equal(await missing.text(), 'missing');
});
