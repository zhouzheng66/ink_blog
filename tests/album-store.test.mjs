import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { lstat, readdir, readFile, rename, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { albumDirectory, albumFile, albumFiles, readAlbum } from '../src/lib/album.mjs';
import { albumHandlers, albumImage } from '../tools/studio/album.mjs';
import { storePhoto } from '../tools/studio/album-images.mjs';
import { projectFixture } from './fixtures/project.mjs';

function photo(width = 12, height = 8) {
  return sharp({ create: { width, height, channels: 3, background: '#3178cb' } });
}

async function setup(t) {
  const { root } = await projectFixture(t);
  const api = albumHandlers(root);
  const bytes = (await photo().png().toBuffer()).toString('base64');
  const upload = async () => api.albumUpload({ ...await api.albumInfo(), bytes });
  return { root, dir: albumDirectory(root), bytes, upload, ...api };
}

test('旧项目只读时不写文件，首张自动成为封面，按拍摄方向生成无元数据的两档 WebP', async t => {
  const { root, dir, albumInfo, albumUpload } = await setup(t);
  const empty = await albumInfo();
  assert.deepEqual(empty.photos, []);
  assert.equal(empty.cover, null);
  await assert.rejects(lstat(dir), { code: 'ENOENT' });
  const bytes = (await photo(3000, 600).withMetadata({ orientation: 6 }).jpeg().toBuffer()).toString('base64');
  const saved = await albumUpload({ revision: empty.revision, bytes });
  assert.notEqual(saved.revision, empty.revision);
  assert.deepEqual(saved.photos, [{ id: saved.cover, caption: '' }]);
  assert.deepEqual(await albumHandlers(root).albumInfo(), saved);
  assert.deepEqual(await readAlbum(root), { version: 1, photos: saved.photos, cover: saved.cover });
  for (const [thumb, size] of [[false, 2400], [true, 480]]) {
    const file = await albumImage(albumFile(saved.cover, thumb), root);
    const meta = await sharp(file).metadata();
    assert.equal(meta.format, 'webp');
    assert.equal(meta.exif, undefined);
    assert.deepEqual([meta.width, meta.height], [size / 5, size]);
  }
});

test('连续上传、重排、说明和封面可独立保存，移除时只清理选中的两份图片', async t => {
  const { root, dir, upload, albumSave, albumUpload, albumInfo } = await setup(t);
  const first = await upload();
  const bytes = (await photo().avif().toBuffer()).toString('base64');
  const pair = await albumUpload({ ...first, bytes });
  assert.equal(pair.cover, first.cover);
  const [a, b] = pair.photos;
  const edited = await albumSave({ ...pair, cover: b.id, photos: [{ ...b, caption: ' 周末 ' }, a] });
  assert.equal(edited.photos[0].caption, '周末');
  assert.deepEqual(await albumInfo(), edited);
  const one = await albumSave({ ...edited, cover: a.id, photos: [a] });
  assert.deepEqual((await readdir(dir)).sort(), ['index.json', ...albumFiles(one)].sort());
  const extra = albumFile(randomUUID());
  await writeFile(join(dir, extra), '未引用');
  for (const name of ['index.json', extra, albumFile(b.id), '../' + albumFile(a.id), albumFile(a.id).toUpperCase()])
    assert.equal(await albumImage(name, root), null);
  const empty = await albumSave({ ...one, cover: null, photos: [] });
  assert.deepEqual((await readdir(dir)).sort(), [extra, 'index.json'].sort());
  assert.deepEqual(await albumInfo(), empty);
});

test('错误输入、重复照片、非法封面和伪造的照片 ID 不改变原相册', async t => {
  const { dir, upload, albumInfo, albumSave, albumUpload } = await setup(t);
  const saved = await upload();
  const [a] = saved.photos;
  const other = randomUUID();
  for (const invalid of [
    { photos: [a, a] }, { photos: [] }, { cover: other }, { cover: null },
    { cover: other, photos: [{ id: other, caption: '' }] },
    { photos: [{ ...a, caption: '字'.repeat(81) }] }, { photos: [{ ...a, id: '../images/' }] },
  ]) await assert.rejects(albumSave({ ...saved, ...invalid }), /相册|照片/);
  for (const bytes of [null, '误传', (await photo().gif().toBuffer()).toString('base64')])
    await assert.rejects(albumUpload({ ...saved, bytes }), /JPEG/);
  await assert.rejects(albumUpload({ ...saved, bytes: 'A'.repeat(14 * 1024 * 1024) }), /10 MB/);
  assert.deepEqual(await albumInfo(), saved);
  assert.equal((await readdir(dir)).length, 3);
});

test('多窗口同时写入只接受一个版本，提交失败撤回新图，不能覆盖已有文件', async t => {
  const { root, bytes, dir, albumInfo, albumUpload } = await setup(t);
  const original = await albumInfo();
  const [a, b] = await Promise.allSettled([albumUpload, albumHandlers(root).albumUpload]
    .map(upload => upload({ ...original, bytes })));
  assert.equal(a.status, 'fulfilled');
  assert.match(b.reason.message, /相册已变化/);
  assert.deepEqual(await albumInfo(), a.value);
  const id = randomUUID();
  const add = () => storePhoto(dir, id, { full: '图', thumb: '小图' }, () => { throw Error('模拟失败'); });
  await assert.rejects(add(), /模拟失败/);
  assert.equal((await readdir(dir)).length, 3);
  const occupied = join(dir, albumFile(id, true));
  await writeFile(occupied, '保留');
  await assert.rejects(add(), { code: 'EEXIST' });
  assert.equal(await readFile(occupied, 'utf8'), '保留');
  assert.equal((await readdir(dir)).length, 4);
});

test('清单损坏或照片缺失时停止写入，保护已有内容', async t => {
  const { dir, upload, bytes, albumInfo, albumUpload } = await setup(t);
  const saved = await upload();
  await unlink(join(dir, albumFile(saved.cover, true)));
  await assert.rejects(albumInfo(), /图片缺失/);
  const file = join(dir, 'index.json');
  await writeFile(file, '{');
  await assert.rejects(albumUpload({ ...saved, bytes }), /无法读取相册/);
  assert.equal(await readFile(file, 'utf8'), '{');
});

test('相册目录、索引或图片改成符号链接后不再访问', { skip: process.platform === 'win32' }, async t => {
  const { dir, root, upload, albumInfo } = await setup(t);
  const { cover } = await upload();
  const name = albumFile(cover);
  for (const file of [join(dir, name), join(dir, 'index.json'), dir]) {
    await rename(file, file + '.bak');
    await symlink(file + '.bak', file);
    await assert.rejects(albumInfo(), /普通文件|符号链接/);
    if (file === join(dir, name)) assert.equal(await albumImage(name, root), null);
    await unlink(file);
    await rename(file + '.bak', file);
  }
});
