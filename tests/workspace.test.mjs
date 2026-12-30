import assert from 'node:assert/strict';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createWorkspace } from '../tools/studio/workspace.mjs';
import { projectFixture } from './fixtures/project.mjs';

async function project(t, seeded = true) {
  const { root } = await projectFixture(t);
  const posts = join(root, 'src/content/posts');
  if (!seeded) await rm(join(root, 'INK-NEW-PROJECT.json'));
  return { root, posts, workspace: createWorkspace(root) };
}

test('仅显式首装且无文章的站点进入向导，重复启动恢复进度，完成后不能重开旧草稿', async t => {
  const { workspace, root } = await project(t);
  const [start, again] = await Promise.all([workspace.inspect(), createWorkspace(root).inspect()]);
  assert.equal(start.kind, 'new');
  assert.equal(start.completed, false);
  assert.equal(start.step, 'welcome');
  assert.deepEqual(start, again);
  const draft = { fields: { author: '写作者', now: '' }, original: { author: '访客' } };
  await workspace.progress('profile', draft);
  await assert.rejects(workspace.progress('profile', { title: 'a'.repeat(34000) }), /进度无效/);
  const restarted = createWorkspace(root);
  assert.deepEqual(await restarted.inspect(), { ...start, draft, step: 'profile' });
  const completed = await restarted.complete();
  assert.equal(completed.kind, 'existing');
  assert.equal(completed.completed, true);
  assert.equal(completed.draft, undefined);
  assert.deepEqual(await workspace.progress('profile', draft), completed);
  assert.deepEqual(await createWorkspace(root).complete(), completed);
});

test('没有首装标记的空站、无效标记、有旧稿的安装目录都保护原数据', async t => {
  const empty = await project(t, false);
  assert.equal((await empty.workspace.inspect()).kind, 'existing');
  const invalid = await project(t);
  await writeFile(join(invalid.root, 'INK-NEW-PROJECT.json'), 'invalid');
  assert.equal((await invalid.workspace.inspect()).kind, 'existing');
  const { workspace, posts } = await project(t);
  await mkdir(join(posts, 'article'));
  const file = join(posts, 'article/index.md');
  await writeFile(file, '旧稿');
  assert.equal((await workspace.inspect()).kind, 'existing');
  assert.equal(await readFile(file, 'utf8'), '旧稿');
});

test('旧版 87 篇样本全数保留，列表顺序变化不影响编号', async t => {
  const { root, posts } = await projectFixture(t, 'legacy');
  const workspace = createWorkspace(root);
  assert.equal((await workspace.inspect()).kind, 'existing');
  const first = await workspace.identifyAll(posts);
  assert.equal(new Set(first.map(p => p.documentId)).size, 87);
  assert.deepEqual(await createWorkspace(root).identifyAll(posts.toReversed()), first.toReversed());
  assert.match(await readFile(join(root, 'src/content/posts/legacy-1/index.md'), 'utf8'), /旧项目正文/);
});

test('初始化记录写入中断后继续使用已确认版本，损坏记录不被覆盖', async t => {
  const { workspace, root } = await project(t);
  const initial = await workspace.inspect();
  const file = join(root, '.ink/workspace/initialization.json');
  await writeFile(file + '.pending', '{"step":"profile"');
  assert.deepEqual(await createWorkspace(root).inspect(), initial);
  await writeFile(file, '{"broken"');
  await assert.rejects(workspace.complete(), /已保留原文件/);
  assert.equal(await readFile(file, 'utf8'), '{"broken"');
});

test('稳定稿件编号独立于文章短名和原稿内容，不在同名新稿上复用', async t => {
  const { workspace, root, posts } = await project(t);
  const first = join(posts, 'first');
  await mkdir(first);
  await writeFile(join(first, 'index.md'), '原稿');
  const [left, right] = await Promise.all([
    workspace.identify({ slug: 'first' }), createWorkspace(root).identify({ slug: 'first' }),
  ]);
  assert.ok(left.documentId);
  assert.deepEqual(left, right);
  assert.equal(await readFile(join(first, 'index.md'), 'utf8'), '原稿');
  await rename(first, join(posts, 'renamed'));
  await mkdir(first);
  const [moved, fresh] = await createWorkspace(root).identifyAll([{ slug: 'renamed' }, { slug: 'first' }]);
  assert.equal(moved.documentId, left.documentId);
  assert.notEqual(fresh.documentId, left.documentId);
  await assert.rejects(workspace.identify({ slug: '../a' }), /短名/);
});

test('迁移日志记录经过白名单检查的清单，识别不同阶段中断，不自动提交或覆盖旧日志', async t => {
  const { workspace, root } = await project(t);
  const file = { path: 'src/config/profile.json', size: 10, sha256: 'a'.repeat(64) };
  const manifest = { format: 'ink-blog', version: 1, files: [file] };
  await assert.rejects(workspace.beginMigration({ ...manifest, files: [{ ...file, path: '.ink/remote.json' }] }));
  const { id } = await workspace.beginMigration(manifest);
  await assert.rejects(workspace.beginMigration(manifest), /尚未完成/);
  await assert.rejects(workspace.advanceMigration(id, 'completed'), /已变化/);
  assert.equal((await workspace.inspect()).migration.phase, 'prepared');
  for (const phase of ['verified', 'switching']) {
    await workspace.advanceMigration(id, phase);
    const restarted = await createWorkspace(root).inspect();
    assert.equal(restarted.kind, 'interrupted');
    assert.deepEqual(restarted.migration, { id, phase, count: 1 });
  }
  await workspace.advanceMigration(id, 'cancelled');
  assert.equal((await workspace.inspect()).kind, 'new');
  const second = await workspace.beginMigration(manifest);
  await assert.rejects(workspace.advanceMigration(id, 'verified'), /已变化/);
  for (const phase of ['verified', 'switching', 'completed']) await workspace.advanceMigration(second.id, phase);
  const recovered = createWorkspace(root);
  assert.equal((await recovered.inspect()).kind, 'existing');
  const record = await recovered.migration();
  assert.deepEqual(record.manifest, manifest);
  assert.deepEqual(record.log.map(item => item.phase), ['prepared', 'verified', 'switching', 'completed']);
});
