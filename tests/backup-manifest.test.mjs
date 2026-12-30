import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, symlink, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { backupKind, createManifest, parseManifest } from '../tools/studio/backup/manifest.mjs';
import { digest } from '../tools/release/files.mjs';
import { projectFixture } from './fixtures/project.mjs';

const info = { size: 0, sha256: digest('') };
const record = path => ({ path, ...info });
const manifest = (...paths) => ({ format: 'ink-blog', version: 1, files: paths.map(record) });

test('备份覆盖公开稿、私稿、未来稿、未引用图片和资料，排除配置、私有记录与未选资源', async t => {
  const { root, write, privateImage } = await projectFixture(t, 'custom');
  for (const path of [
    'src/content/posts/draft/images/ssh.key', 'src/content/posts/draft/images/.private.png',
    '.ink/ai.json', '.ink/pixel-wall/wall.sqlite', '.ink/remote/candidates/site/index.html',
    'public/mark.svg', 'public/download.js', '.ink/history/doc-1/v-1/index.md',
    '.ink/trash/item/images/old.webp', '.ink/trash/item/remote.json',
  ]) await write(path, '仅用于隔离测试');
  const result = await createManifest(root);
  assert.deepEqual(result.files.map(item => item.path), [
    'src/config/profile.json', 'src/content/pages/about.md',
    'src/content/posts/draft/images/' + privateImage, 'src/content/posts/draft/index.md',
    'src/content/posts/future/index.md', 'src/content/posts/hello/images/unreferenced.png',
    'src/content/posts/hello/index.md',
  ]);
  for (const { path, size, sha256 } of result.files) {
    const bytes = await readFile(join(root, path));
    assert.equal(size, bytes.length);
    assert.equal(sha256, digest(bytes));
  }
  assert.deepEqual(parseManifest(JSON.parse(JSON.stringify(result))), result);
  const complete = await createManifest(root, { assets: ['public/my-banner.png'], history: true, trash: true });
  const extras = complete.files.filter(item => !result.files.some(file => file.path === item.path));
  assert.deepEqual(extras.map(item => backupKind(item.path)), ['history', 'trash', 'asset']);
  assert.ok(!complete.files.some(item => item.path.endsWith('remote.json')));
  await assert.rejects(createManifest(root, { assets: ['public/download.js'] }), /静态资源/);
});

test('备份随相册索引收录大图和缩略图，拒绝缺图并排除已移除的照片', async t => {
  const { root, write } = await projectFixture(t);
  const dir = 'src/content/album/';
  const id = randomUUID();
  const index = { version: 1, cover: id, photos: [{ id, caption: '回家路上' }] };
  await write(dir + 'index.json', JSON.stringify(index));
  await write(dir + id + '.webp', '大图');
  await write(dir + randomUUID() + '.webp', '已移除');
  await assert.rejects(createManifest(root), /相册图片缺失/);
  await write(dir + id + '-thumb.webp', '缩略图');
  const result = await createManifest(root);
  const photos = result.files.filter(item => item.path.startsWith(dir));
  const names = ['index.json', id + '.webp', id + '-thumb.webp'].sort();
  assert.deepEqual(photos.map(item => item.path), names.map(name => dir + name));
  assert.deepEqual(parseManifest(result), result);
  for (const name of ['remote.json', 'other.webp', id + '.jpg', id + '-thumb.js', 'private/' + id + '.webp']) {
    assert.throws(() => parseManifest(manifest(dir + name)), /不支持的文件或路径/);
  }
});

test('路径表升级为当前格式，不能升级来历不明、版本过新或已损坏的清单', async t => {
  const old = { format: 'ink-blog', version: 0, files: { 'src/config/profile.json': info } };
  assert.deepEqual(parseManifest(old), manifest('src/config/profile.json'));
  assert.equal(old.version, 0);
  assert.throws(() => parseManifest(old.files), /Ink Blog/);
  assert.throws(() => parseManifest({ ...old, version: 99 }), /不支持/);
  assert.throws(() => parseManifest({ ...old, files: { '.ink/remote.json': info } }), /不支持/);
  assert.throws(() => parseManifest({ ...old, files: { 'src/content/pages/about.md': { ...info, size: -1 } } }), /不完整/);
  const { root } = await projectFixture(t, 'damaged');
  const broken = JSON.parse(await readFile(join(root, 'broken/manifest.json'), 'utf8'));
  assert.throws(() => parseManifest(broken), /摘要/);
  assert.throws(() => parseManifest(manifest()), /清单无效/);
});

test('迁移与备份共用路径白名单，拒绝隐藏、越界、保留名、脚本和重名', () => {
  const images = 'src/content/posts/note/images/';
  for (const path of [
    '/src/config/profile.json', 'C:/public/icon.png', 'public/a\\b.webp',
    'public/../avatar.jpg', 'public/.git/abc.svg', 'public/a//b.png',
    images + 'COM1.jpg', images + '临时./demo.png', images + 'file:stream.jpg',
    'src/config/site.ts', 'src/content/posts/Other/index.md', 'src/content/posts/note/post.js',
    'public/theme.js', '.ink/recovery/a/index.md', '.ink/history/a/v1/profile.json',
    '.ink/trash/a/remote.json', '.ink/ai.json', '.ink/remote.json',
  ]) {
    assert.equal(backupKind(path), null, path);
    assert.throws(() => parseManifest(manifest(path)), /不支持的文件或路径/);
  }
  for (const pair of [
    ['A.png', 'a.png'], ['é.png', 'e\u0301.png'], ['folder.png', 'folder.png/foo.webp'],
    ['folder.png/foo.webp', 'folder.png'],
  ]) assert.throws(() => parseManifest(manifest(...pair.map(name => images + name))), /同名|冲突/);
});

test('扫描不能跟随文章、相册或手动选取资源路径中的目录链接', async t => {
  const { root, write } = await projectFixture(t);
  const link = async path => symlink(join(root, 'outside'), join(root, path), process.platform === 'win32' ? 'junction' : 'dir');
  await write('outside/secret.png', '不应访问');
  await link('public/external');
  await assert.rejects(createManifest(root, { assets: ['public/external/secret.png'] }), /符号链接/);
  for (const path of ['src/content/posts/external', 'src/content/album']) {
    await link(path);
    await assert.rejects(createManifest(root), /符号链接/);
    await unlink(join(root, path));
  }
});

test('扫描遇到缺失原稿时不能将该目录默认为空站', async t => {
  const { root, write } = await projectFixture(t);
  await write('src/content/posts/incomplete/images/picture.png', '没有正文的文章目录');
  await assert.rejects(createManifest(root), /无法备份文章/);
});
